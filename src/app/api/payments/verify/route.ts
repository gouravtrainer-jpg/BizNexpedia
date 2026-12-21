import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { paymentVerifySchema } from "@/lib/validation/schemas";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay/client";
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

  if (paymentRow.status === "paid" && paymentRow.razorpay_signature_verified) {
    return NextResponse.json({ ok: true, alreadyProcessed: true });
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

  const { data: claimedPayment, error: payUpdateErr } = await admin
    .from("payments")
    .update({
      razorpay_payment_id,
      razorpay_signature_verified: true,
      status: "paid",
      paid_at: now.toISOString(),
    })
    .eq("id", paymentRow.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle();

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
