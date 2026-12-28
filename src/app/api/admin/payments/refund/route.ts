import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { adminPaymentRefundSchema } from "@/lib/validation/schemas";
import { getRazorpayInstance, hasRazorpayCredentials } from "@/lib/razorpay/client";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:refund:${auth.ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many refund requests. Please wait." }, { status: 429 });
  }

  if (!hasRazorpayCredentials()) {
    return NextResponse.json(
      { error: "Razorpay API credentials are not configured on the server." },
      { status: 503 }
    );
  }

  const parsed = adminPaymentRefundSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid refund payload." },
      { status: 400 }
    );
  }

  const { scope, paymentId, amountPaise, reason } = parsed.data;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const tableName = scope === "profile" ? "payments" : "article_payments";
  const { data: row, error: fetchErr } = await admin
    .from(tableName)
    .select("*")
    .eq("id", paymentId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: "Failed to lookup payment record." }, { status: 500 });
  }
  if (!row) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }

  const payment = row as {
    id: string;
    user_id: string;
    profile_id?: string;
    status: string;
    amount_paise: number;
    razorpay_payment_id: string | null;
    refund_amount_paise?: number | null;
    refund_id?: string | null;
  };

  if (payment.status !== "paid") {
    return NextResponse.json(
      { error: `Only paid transactions can be refunded (current status: ${payment.status}).` },
      { status: 409 }
    );
  }

  if (!payment.razorpay_payment_id) {
    return NextResponse.json(
      { error: "Missing Razorpay payment ID; cannot initiate gateway refund." },
      { status: 400 }
    );
  }

  const alreadyRefunded = Number(payment.refund_amount_paise ?? 0);
  const maxRemaining = Math.max(0, Number(payment.amount_paise) - alreadyRefunded);
  const requestedAmount = amountPaise ?? maxRemaining;

  if (requestedAmount <= 0 || requestedAmount > maxRemaining) {
    return NextResponse.json(
      { error: "Refund amount exceeds the remaining refundable balance." },
      { status: 400 }
    );
  }

  let gatewayRefund: { id?: string; amount?: number; status?: string };
  try {
    const razorpay = getRazorpayInstance() as unknown as {
      payments?: {
        refund?: (
          rzpPaymentId: string,
          opts: { amount: number; notes: Record<string, string> }
        ) => Promise<{ id?: string; amount?: number; status?: string }>;
      };
    };
    if (typeof razorpay.payments?.refund !== "function") {
      return NextResponse.json(
        { error: "Razorpay refund SDK interface is unavailable." },
        { status: 503 }
      );
    }
    gatewayRefund = await razorpay.payments.refund(payment.razorpay_payment_id, {
      amount: requestedAmount,
      notes: {
        reason,
        admin_user_id: auth.ctx.userId,
        scope,
        internal_payment_id: payment.id,
      },
    });
  } catch (err) {
    console.error("[POST /api/admin/payments/refund] Gateway error:", {
      paymentId: payment.id,
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: "Razorpay rejected or failed the refund request." },
      { status: 502 }
    );
  }

  if (!gatewayRefund?.id) {
    return NextResponse.json(
      { error: "Invalid refund confirmation received from Razorpay." },
      { status: 502 }
    );
  }

  const totalRefunded = alreadyRefunded + Number(gatewayRefund.amount ?? requestedAmount);
  const isRefundSettledNow = gatewayRefund.status === "processed" || !gatewayRefund.status;
  const nowIso = new Date().toISOString();

  if (isRefundSettledNow) {
    const { error: rpcErr } = await admin.rpc("process_razorpay_payment_refunded", {
      p_payment_id: payment.razorpay_payment_id,
      p_refund_id: gatewayRefund.id,
      p_refund_amount_paise: totalRefunded,
    });
    if (rpcErr) {
      return NextResponse.json(
        { error: "Gateway refund succeeded, but settlement update failed." },
        { status: 500 }
      );
    }
  }

  try {
    await admin
      .from(tableName)
      .update({
        refund_id: gatewayRefund.id,
        refund_amount_paise: totalRefunded,
        refund_reason: reason,
        refunded_by: auth.ctx.userId,
        refunded_at: isRefundSettledNow ? nowIso : null,
        gateway_status: isRefundSettledNow ? "refunded" : "refund_initiated",
        updated_at: nowIso,
      })
      .eq("id", payment.id);
  } catch {
    // Optional tracking columns safely skipped if unmigrated
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "admin.payment.refund_initiated",
    entityType: tableName,
    entityId: payment.id,
    details: {
      refundId: gatewayRefund.id,
      requestedAmountPaise: requestedAmount,
      totalRefundedPaise: totalRefunded,
      gatewayStatus: gatewayRefund.status ?? "processed",
      reason,
    },
    ipAddress: ip,
  });

  try {
    await dispatchNotification({
      userId: payment.user_id,
      profileId: payment.profile_id ?? null,
      type: "payment_refunded",
      title: isRefundSettledNow ? "Refund Processed" : "Refund Initiated",
      message: `A refund (${gatewayRefund.id}) has been initiated for your payment (${reason}).`,
      actionUrl: "/dashboard/billing",
    });
  } catch {
    // non-fatal
  }

  return NextResponse.json({
    ok: true,
    refundId: gatewayRefund.id,
    refundAmountPaise: totalRefunded,
    gatewayStatus: gatewayRefund.status ?? "processed",
  });
}
