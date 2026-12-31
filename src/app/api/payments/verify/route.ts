import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { paymentVerifySchema } from "@/lib/validation/schemas";
import {
  getRazorpayInstance,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay/client";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (process.env.PAYMENT_MODE?.trim().toLowerCase() === "manual") {
    return NextResponse.json(
      { error: "Online Razorpay checkout is disabled while manual payment mode is active." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`payments:verify:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many verification attempts. Please wait." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = paymentVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment verification payload" }, { status: 400 });
  }

  const { profileId, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    parsed.data;

  const isValid = verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
  });

  if (!isValid) {
    return NextResponse.json(
      { error: "Payment signature verification failed." },
      { status: 400 }
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Payment service is currently unavailable." },
      { status: 503 }
    );
  }

  const gateway = await getEffectivePaymentGatewaySettings(admin);
  if (!gateway.razorpayActive) {
    return NextResponse.json(
      { error: "Razorpay online payment is currently disabled by administrator." },
      { status: 503 }
    );
  }

  const { data: paymentRow } = await admin
    .from("payments")
    .select("*")
    .eq("razorpay_order_id", razorpay_order_id)
    .eq("profile_id", profileId)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!paymentRow) {
    return NextResponse.json({ error: "Matching payment order not found" }, { status: 404 });
  }

  // Reject replay against refunded payment or return idempotently if already verified/paid
  if (paymentRow.status === "refunded") {
    return NextResponse.json(
      { error: "Cannot verify a refunded payment." },
      { status: 409 }
    );
  }

  if (paymentRow.status === "paid") {
    if (!paymentRow.razorpay_signature_verified) {
      try {
        await admin
          .from("payments")
          .update({
            razorpay_signature_verified: true,
            razorpay_payment_id: paymentRow.razorpay_payment_id || razorpay_payment_id,
          })
          .eq("id", paymentRow.id);
      } catch {
        // Non-fatal idempotent signature flag sync
      }
    }
    return NextResponse.json({ ok: true, alreadyProcessed: true });
  }

  // Verify order, amount, currency & capture status directly via Razorpay API when SDK fetch is available
  let fetchedMethod: string | undefined;
  type RazorpayFetcher = {
    payments?: {
      fetch?: (id: string) => Promise<{
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
      }>;
    };
  };
  let razorpay: RazorpayFetcher | null = null;
  try {
    razorpay = getRazorpayInstance() as unknown as RazorpayFetcher;
  } catch {
    razorpay = null;
  }

  try {
    if (typeof razorpay?.payments?.fetch === "function") {
      const livePayment = await razorpay.payments.fetch(razorpay_payment_id);
      if (livePayment.order_id && livePayment.order_id !== razorpay_order_id) {
        return NextResponse.json(
          { error: "Payment order mismatch detected during gateway verification." },
          { status: 400 }
        );
      }
      if (
        typeof livePayment.amount === "number" &&
        livePayment.amount !== Number(paymentRow.amount_paise)
      ) {
        return NextResponse.json(
          { error: "Captured amount mismatch against server order." },
          { status: 400 }
        );
      }
      if (
        livePayment.currency &&
        livePayment.currency.toUpperCase() !== String(paymentRow.currency || "INR").toUpperCase()
      ) {
        return NextResponse.json(
          { error: "Currency mismatch against server order." },
          { status: 400 }
        );
      }
      fetchedMethod = livePayment.method;
      if (livePayment.status === "authorized") {
        try {
          await admin
            .from("payments")
            .update({
              razorpay_payment_id,
              razorpay_signature_verified: true,
              payment_method: fetchedMethod ?? null,
              gateway_status: "authorized",
            })
            .eq("id", paymentRow.id);
        } catch {
          // Optional gateway_status ignored cleanly if unmigrated
        }
        return NextResponse.json(
          {
            ok: false,
            pendingCapture: true,
            message:
              "Payment is authorized and awaiting capture confirmation via Razorpay webhook.",
          },
          { status: 202 }
        );
      }
      if (livePayment.status && livePayment.status !== "captured") {
        return NextResponse.json(
          { error: `Payment status is ${livePayment.status} and cannot be activated.` },
          { status: 400 }
        );
      }
    }
  } catch (sdkErr) {
    // Only fail if Razorpay API actively rejected; missing credentials/mock fall through safely
    if (sdkErr instanceof Error && !sdkErr.message.includes("not configured")) {
      return NextResponse.json(
        { error: "Unable to confirm payment status with Razorpay gateway." },
        { status: 502 }
      );
    }
  }

  const now = new Date();
  const { data: profile } = await admin
    .from("profiles")
    .select("*, category:categories(*)")
    .eq("id", profileId)
    .single();

  const category = Array.isArray(profile?.category) ? profile.category[0] : profile?.category;
  const validityDays = Number(category?.validity_days ?? 365);
  const endsAt = new Date(now.getTime() + validityDays * 86400_000);

  const baseUpdate = {
    razorpay_payment_id,
    razorpay_signature_verified: true,
    status: "paid",
    paid_at: now.toISOString(),
    ...(fetchedMethod ? { payment_method: fetchedMethod } : {}),
  };

  let { data: claimedPayment, error: payUpdateErr } = await admin
    .from("payments")
    .update({ ...baseUpdate, gateway_status: "captured", reconciled_at: now.toISOString() })
    .eq("id", paymentRow.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle();

  if (payUpdateErr && (payUpdateErr.code === "42703" || (payUpdateErr.message ?? "").includes("column"))) {
    const retry = await admin
      .from("payments")
      .update(baseUpdate)
      .eq("id", paymentRow.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();
    claimedPayment = retry.data;
    payUpdateErr = retry.error;
  }

  if (payUpdateErr) {
    return NextResponse.json({ error: "Failed to record payment verification" }, { status: 500 });
  }

  if (!claimedPayment) {
    return NextResponse.json({ ok: true, alreadyProcessed: true });
  }

  const { error: subInsertErr } = await admin.from("subscriptions").insert({
    profile_id: profileId,
    user_id: ctx.userId,
    payment_id: paymentRow.id,
    plan_name: `${category?.singular_name ?? "Standard"} Annual Plan`,
    status: "active",
    starts_at: now.toISOString(),
    ends_at: endsAt.toISOString(),
  });

  // Ignore 23505 unique violation if Razorpay webhook already created subscription concurrently
  if (subInsertErr && subInsertErr.code !== "23505") {
    return NextResponse.json({ error: "Failed to activate subscription" }, { status: 500 });
  }

  // Update ONLY payment_status & subscription_status (NEVER editorial or verification status)
  const { error: profUpdateErr } = await admin
    .from("profiles")
    .update({
      payment_status: "paid",
      subscription_status: "active",
    })
    .eq("id", profileId);

  if (profUpdateErr) {
    return NextResponse.json({ error: "Failed to update profile billing status" }, { status: 500 });
  }

  await dispatchNotification({
    userId: ctx.userId,
    profileId,
    type: "payment_succeeded",
    title: "Payment Confirmed",
    message: `Payment received for "${profile?.display_name}". Your subscription is active until ${endsAt.toLocaleDateString("en-IN")}. Editorial approval and verification remain independent.`,
    actionUrl: "/dashboard/billing",
    recipientEmail: ctx.email,
  });

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "payment.verified",
    entityType: "payment",
    entityId: paymentRow.id,
    details: { razorpay_order_id, razorpay_payment_id, profileId },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true, subscriptionEndsAt: endsAt.toISOString() });
}
