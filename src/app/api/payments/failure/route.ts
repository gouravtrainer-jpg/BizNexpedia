import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { paymentFailureSchema } from "@/lib/validation/schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

/**
 * Records a Razorpay checkout failure for the authenticated owner's pending order.
 * NEVER grants subscriptions or activates paid tiers.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`payments:failure:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many failure reports" }, { status: 429 });
  }

  const parsed = paymentFailureSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment failure payload" }, { status: 400 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Payment service unavailable" }, { status: 503 });
  }

  const { scope, orderId, paymentId, reason } = parsed.data;
  const tableName = scope === "profile" ? "payments" : "article_payments";

  const { data: row } = await admin
    .from(tableName)
    .select("id, user_id, status")
    .eq("razorpay_order_id", orderId)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!row) {
    return NextResponse.json({ error: "Matching order not found" }, { status: 404 });
  }

  if (row.status !== "pending") {
    return NextResponse.json({ ok: true, alreadyRecorded: true, status: row.status });
  }

  const nowIso = new Date().toISOString();
  const basePatch = {
    status: "failed",
    failure_reason: reason,
    ...(paymentId ? { razorpay_payment_id: paymentId } : {}),
    updated_at: nowIso,
  };

  let { data: updated, error: updErr } = await admin
    .from(tableName)
    .update({ ...basePatch, gateway_status: "failed" })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (updErr && (updErr.code === "42703" || (updErr.message ?? "").includes("column"))) {
    const retry = await admin
      .from(tableName)
      .update(basePatch)
      .eq("id", row.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    updated = retry.data;
    updErr = retry.error;
  }

  if (updErr) {
    return NextResponse.json({ error: "Failed to record payment failure" }, { status: 500 });
  }

  if (updated) {
    await dispatchNotification({
      userId: ctx.userId,
      type: "payment_failed",
      title: "Payment Failed",
      message: `Your Razorpay payment attempt for order ${orderId} was not completed (${reason}). No amount was charged to your subscription.`,
      actionUrl: "/dashboard/billing",
      recipientEmail: ctx.email,
    }).catch(() => null);

    await logAuditEvent({
      actorId: ctx.userId,
      actorRole: "contributor",
      action: "payment.checkout_failed",
      entityType: tableName,
      entityId: row.id,
      details: { orderId, paymentId: paymentId || null, reason },
      ipAddress: ip,
    });
  }

  return NextResponse.json({ ok: true, status: "failed" });
}
