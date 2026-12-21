import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { paymentCreateOrderSchema } from "@/lib/validation/schemas";
import { getRazorpayInstance, isRazorpayConfigured } from "@/lib/razorpay/client";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "Razorpay credentials are not configured yet." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`payments:order:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many payment attempts" }, { status: 429 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = paymentCreateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profileId" }, { status: 400 });
  }

  const { profileId } = parsed.data;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Payment service is currently unavailable." },
      { status: 503 }
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("*, category:categories(*)")
    .eq("id", profileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || profile.owner_user_id !== ctx.userId) {
    return NextResponse.json({ error: "Profile not found or forbidden" }, { status: 403 });
  }

  const category = Array.isArray(profile.category) ? profile.category[0] : profile.category;

  // Resolve authoritative server-side pricing from admin_settings (fallback to category defaults)
  const { data: pricingRow } = await admin
    .from("admin_settings")
    .select("setting_value")
    .eq("setting_key", "pricing_config")
    .maybeSingle();

  const plans = (pricingRow?.setting_value as {
    plans?: Record<string, { paid_required?: boolean; amount_paise?: number; validity_days?: number; label?: string }>;
  } | null)?.plans;

  const catPlan = category?.slug ? plans?.[category.slug] : undefined;
  const isPaidRequired = catPlan?.paid_required ?? Boolean(category?.is_paid_required);
  const amountPaise = Number(catPlan?.amount_paise ?? category?.default_plan_amount_paise ?? 0);

  if (!isPaidRequired || amountPaise <= 0) {
    return NextResponse.json(
      { error: "This profile category is exempt and does not require payment." },
      { status: 400 }
    );
  }

  if (profile.payment_status === "paid" && profile.subscription_status === "active") {
    return NextResponse.json(
      { error: "This profile already has an active paid subscription." },
      { status: 409 }
    );
  }

  const razorpay = getRazorpayInstance();
  const receipt = `bnp_${profile.biznex_id}_${Date.now()}`.slice(0, 40);

  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt,
    notes: {
      profile_id: profile.id,
      biznex_id: profile.biznex_id,
      user_id: ctx.userId,
      category: category?.slug ?? "unknown",
    },
  });

  const { data: paymentRow, error: payErr } = await admin
    .from("payments")
    .insert({
      profile_id: profile.id,
      user_id: ctx.userId,
      plan_code: `${category?.slug ?? "standard"}_annual`,
      amount_paise: amountPaise,
      currency: "INR",
      razorpay_order_id: order.id,
      status: "pending",
    })
    .select("*")
    .single();

  if (payErr || !paymentRow) {
    return NextResponse.json({ error: "Failed to persist payment order" }, { status: 500 });
  }

  if (profile.payment_status !== "paid") {
    await admin
      .from("profiles")
      .update({ payment_status: "pending" })
      .eq("id", profile.id)
      .neq("payment_status", "paid");
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "payment.order_created",
    entityType: "payment",
    entityId: paymentRow.id,
    details: { orderId: order.id, amountPaise, profileId: profile.id },
    ipAddress: ip,
  });

  return NextResponse.json({
    orderId: order.id,
    amountPaise,
    currency: "INR",
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    planLabel: catPlan?.label ?? `${category?.singular_name} Annual Listing`,
    paymentId: paymentRow.id,
  });
}
