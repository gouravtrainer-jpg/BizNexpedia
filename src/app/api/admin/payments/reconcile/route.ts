import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { getRazorpayInstance, hasRazorpayCredentials } from "@/lib/razorpay/client";
import {
  claimWebhookEvent,
  processClaimedWebhookEvent,
  type RazorpayWebhookPayload,
} from "@/lib/razorpay/webhook-processor";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const reconcileWebhookSchema = z.object({
  eventId: z.string().trim().min(2).max(200),
});

const reconcileOrderSchema = z.object({
  scope: z.enum(["profile", "account"]),
  paymentId: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rawBody = await request.json().catch(() => ({}));

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  // Path A: Direct Razorpay order status verification when webhook was delayed or missed
  const orderParsed = reconcileOrderSchema.safeParse(rawBody);
  if (orderParsed.success) {
    if (!hasRazorpayCredentials()) {
      return NextResponse.json(
        { error: "Razorpay API credentials are required to verify gateway order status." },
        { status: 503 }
      );
    }

    const { scope, paymentId } = orderParsed.data;
    const tableName = scope === "profile" ? "payments" : "article_payments";
    const { data: payRow, error: payErr } = await admin
      .from(tableName)
      .select("*")
      .eq("id", paymentId)
      .maybeSingle();

    if (payErr) {
      return NextResponse.json({ error: "Failed to lookup payment record." }, { status: 500 });
    }
    if (!payRow) {
      return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
    }

    const typedRow = payRow as {
      id: string;
      user_id: string;
      profile_id?: string;
      amount_paise: number;
      currency: string;
      status: string;
      razorpay_order_id: string | null;
    };

    if (typedRow.status === "paid" || typedRow.status === "refunded") {
      return NextResponse.json({ ok: true, alreadySettled: true, status: typedRow.status });
    }

    if (!typedRow.razorpay_order_id) {
      return NextResponse.json(
        { error: "Payment row has no Razorpay order ID to query." },
        { status: 400 }
      );
    }

    let orderPayments: Array<{
      id?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
      status?: string;
      method?: string;
      error_description?: string;
    }> = [];

    try {
      const razorpay = getRazorpayInstance() as unknown as {
        orders?: {
          fetchPayments?: (orderId: string) => Promise<{
            items?: typeof orderPayments;
          }>;
        };
      };
      if (typeof razorpay.orders?.fetchPayments !== "function") {
        return NextResponse.json(
          { error: "Razorpay orders reconciliation interface is unavailable." },
          { status: 503 }
        );
      }
      const res = await razorpay.orders.fetchPayments(typedRow.razorpay_order_id);
      orderPayments = Array.isArray(res?.items) ? res.items : [];
    } catch {
      return NextResponse.json(
        { error: "Failed to query Razorpay order payments." },
        { status: 502 }
      );
    }

    const captured = orderPayments.find(
      (p) =>
        p.status === "captured" &&
        Number(p.amount) === Number(typedRow.amount_paise) &&
        String(p.currency || "").toUpperCase() === String(typedRow.currency || "INR").toUpperCase()
    );

    if (captured?.id) {
      const { error: settleErr } = await admin.rpc("process_razorpay_payment_captured", {
        p_order_id: typedRow.razorpay_order_id,
        p_payment_id: captured.id,
        p_method: captured.method ?? null,
        p_amount_paise: captured.amount ?? typedRow.amount_paise,
        p_currency: captured.currency ?? "INR",
      });
      if (settleErr) {
        return NextResponse.json(
          { error: "Verified captured payment, but database settlement failed." },
          { status: 500 }
        );
      }

      try {
        await dispatchNotification({
          userId: typedRow.user_id,
          profileId: typedRow.profile_id ?? null,
          type: "payment_succeeded",
          title: "Payment Reconciled & Confirmed",
          message: `Your Razorpay payment (${captured.id}) has been verified and activated.`,
          actionUrl: "/dashboard/billing",
        });
      } catch {
        // non-fatal
      }

      await logAuditEvent({
        actorId: auth.ctx.userId,
        actorRole: auth.ctx.roles[0] ?? "admin",
        action: "admin.payment.order_reconciled_paid",
        entityType: tableName,
        entityId: typedRow.id,
        details: { orderId: typedRow.razorpay_order_id, paymentId: captured.id },
        ipAddress: getClientIp(request),
      });

      return NextResponse.json({
        ok: true,
        reconciled: true,
        outcome: "captured",
        razorpayPaymentId: captured.id,
      });
    }

    const authorized = orderPayments.find((p) => p.status === "authorized");
    if (authorized) {
      try {
        await admin
          .from(tableName)
          .update({
            razorpay_payment_id: authorized.id ?? null,
            gateway_status: "authorized",
            reconciled_at: new Date().toISOString(),
          })
          .eq("id", typedRow.id);
      } catch {
        // optional columns
      }
      return NextResponse.json({
        ok: true,
        reconciled: false,
        outcome: "authorized_pending_capture",
        message: "Gateway shows payment authorized but not captured yet. Subscription stays inactive.",
      });
    }

    const latestFailed = orderPayments.find((p) => p.status === "failed");
    if (latestFailed && typedRow.status === "pending") {
      await admin.rpc("process_razorpay_payment_failed", {
        p_order_id: typedRow.razorpay_order_id,
        p_failure_reason: latestFailed.error_description || "Payment failed at gateway",
      });
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.payment.order_reconciled_unpaid",
      entityType: tableName,
      entityId: typedRow.id,
      details: { orderId: typedRow.razorpay_order_id, paymentCount: orderPayments.length },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      ok: true,
      reconciled: Boolean(latestFailed),
      outcome: latestFailed ? "failed" : "no_captured_payment",
      message: latestFailed
        ? "Gateway confirmed payment failed."
        : "No captured payment found for this Razorpay order.",
    });
  }

  // Path B: Retry failed stored webhook event
  const parsed = reconcileWebhookSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook event identifier" }, { status: 400 });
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
