import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay/client";
import {
  claimWebhookEvent,
  processClaimedWebhookEvent,
  type RazorpayWebhookPayload,
} from "@/lib/razorpay/webhook-processor";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const headerEventId = request.headers.get("x-razorpay-event-id");

  const valid = verifyRazorpayWebhookSignature({ rawBody, signature });
  if (!valid) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }

  let payload: RazorpayWebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventType = payload.event ?? "unknown";
  const paymentEntity = payload.payload?.payment?.entity;
  const orderEntity = payload.payload?.order?.entity;
  const refundEntity = payload.payload?.refund?.entity;
  const entityId = paymentEntity?.id ?? refundEntity?.id ?? orderEntity?.id;
  const eventId = headerEventId || (entityId ? `${eventType}_${entityId}` : "");

  if (!eventId) {
    return NextResponse.json({ error: "Missing webhook event identifier" }, { status: 400 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.warn("[Razorpay Webhook] Service client unavailable.");
    return NextResponse.json({ error: "Payment service unavailable." }, { status: 503 });
  }

  let claimOutcome;
  try {
    claimOutcome = await claimWebhookEvent(admin, {
      eventId,
      eventType,
      payload,
    });
  } catch (err) {
    console.error("[Razorpay Webhook] Claim failed:", {
      eventId,
      eventType,
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to persist webhook event" }, { status: 500 });
  }

  if (claimOutcome === "already_processed") {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  if (claimOutcome === "in_progress") {
    return NextResponse.json(
      { ok: false, inProgress: true, error: "Webhook event is currently being processed" },
      { status: 409 }
    );
  }

  try {
    await processClaimedWebhookEvent(admin, { eventId, eventType, payload });
    return NextResponse.json({
      ok: true,
      retried: claimOutcome === "reclaimed",
    });
  } catch {
    // Error details have been logged server-side and recorded in payment_webhook_events.
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
