import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import {
  claimWebhookEvent,
  processClaimedWebhookEvent,
  type RazorpayWebhookPayload,
} from "@/lib/razorpay/webhook-processor";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const reconcileSchema = z.object({
  eventId: z.string().trim().min(2).max(200),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsed = reconcileSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook event identifier" }, { status: 400 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }
  const { data: row, error: fetchErr } = await admin
    .from("payment_webhook_events")
    .select("razorpay_event_id, event_type, payload_json, signature_valid, processing_status")
    .eq("razorpay_event_id", parsed.data.eventId)
    .maybeSingle();

  if (fetchErr) {
    console.error("[POST /api/admin/payments/reconcile] Fetch failed:", fetchErr.message);
    return NextResponse.json({ error: "Failed to lookup webhook event" }, { status: 500 });
  }

  if (!row) {
    return NextResponse.json({ error: "Webhook event not found" }, { status: 404 });
  }

  if (!row.signature_valid) {
    return NextResponse.json(
      { error: "Cannot reconcile an unverified webhook payload" },
      { status: 400 }
    );
  }

  const payload = (row.payload_json ?? {}) as RazorpayWebhookPayload;
  const outcome = await claimWebhookEvent(admin, {
    eventId: row.razorpay_event_id,
    eventType: row.event_type,
    payload,
    staleAfterSeconds: 60,
  });

  if (outcome === "already_processed") {
    return NextResponse.json({ ok: true, alreadyProcessed: true });
  }
  if (outcome === "in_progress") {
    return NextResponse.json(
      { error: "Webhook event is currently being processed. Retry shortly." },
      { status: 409 }
    );
  }

  try {
    await processClaimedWebhookEvent(admin, {
      eventId: row.razorpay_event_id,
      eventType: row.event_type,
      payload,
    });
  } catch {
    return NextResponse.json(
      { error: "Reconciliation retry failed. Inspect server logs for diagnostic details." },
      { status: 500 }
    );
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "admin.payment.webhook_reconciled",
    entityType: "payment_webhook_events",
    entityId: row.razorpay_event_id,
    details: { eventType: row.event_type },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true, reconciled: true });
}
