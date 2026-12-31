import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { paymentCreateOrderSchema } from "@/lib/validation/schemas";
import {
  getRazorpayInstance,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import {
  calculateTaxBreakdown,
  getEffectivePaymentGatewaySettings,
  safeGetRazorpayKeyId,
} from "@/lib/razorpay/gateway-settings";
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

  const gateway = await getEffectivePaymentGatewaySettings(admin);
  if (!gateway.razorpayActive) {
    return NextResponse.json(
      { error: "Razorpay online payment is currently disabled by administrator." },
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
  const basePaise = Number(catPlan?.amount_paise ?? category?.default_plan_amount_paise ?? 0);

  if (!isPaidRequired || basePaise <= 0) {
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

  const tax = calculateTaxBreakdown(basePaise, gateway.taxPercent);
  const amountPaise = tax.totalAmountPaise;
  const planCode = `${category?.slug ?? "standard"}_annual`;
  const planLabel = catPlan?.label ?? `${category?.singular_name} Annual Listing`;
  const keyId = safeGetRazorpayKeyId();
  if (!keyId) {
    return NextResponse.json(
      { error: "Razorpay public Key ID is missing on the server." },
      { status: 503 }
    );
  }

  // Reuse recent open pending order (within 15 min) for same profile, plan & amount to prevent duplicate orders
  try {
    const cutoffIso = new Date(Date.now() - 15 * 60_000).toISOString();
    const q = admin.from("payments").select("*");
    if (typeof (q as unknown as { gte?: unknown }).gte === "function") {
      const { data: openOrders } = await admin
        .from("payments")
        .select("*")
        .eq("profile_id", profile.id)
        .eq("user_id", ctx.userId)
        .eq("plan_code", planCode)
        .eq("amount_paise", amountPaise)
        .eq("status", "pending")
        .gte("created_at", cutoffIso)
        .order("created_at", { ascending: false })
        .limit(1);

      const reusable = (openOrders ?? [])[0] as
        | { id: string; razorpay_order_id?: string | null; receipt?: string | null }
        | undefined;
      if (reusable?.razorpay_order_id) {
        return NextResponse.json({
          orderId: reusable.razorpay_order_id,
          baseAmountPaise: tax.baseAmountPaise,
          taxAmountPaise: tax.taxAmountPaise,
          taxPercent: tax.taxPercent,
          amountPaise,
          currency: "INR",
          keyId,
          planLabel,
          paymentId: reusable.id,
          receipt: reusable.receipt || undefined,
          reusedOrder: true,
        });
      }
    }
  } catch {
    // Minimal mocks without extended filter methods fall through to fresh order creation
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

  const baseInsert = {
    profile_id: profile.id,
    user_id: ctx.userId,
    plan_code: planCode,
    amount_paise: amountPaise,
    currency: "INR",
    razorpay_order_id: order.id,
    status: "pending",
  };

  let { data: paymentRow, error: payErr } = await admin
    .from("payments")
    .insert({ ...baseInsert, receipt, gateway_status: "created" })
    .select("*")
    .single();

  if (payErr && (payErr.code === "42703" || (payErr.message ?? "").includes("column"))) {
    const retry = await admin.from("payments").insert(baseInsert).select("*").single();
    paymentRow = retry.data;
    payErr = retry.error;
  }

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
    details: { orderId: order.id, amountPaise, baseAmountPaise: tax.baseAmountPaise, taxPercent: tax.taxPercent, profileId: profile.id },
    ipAddress: ip,
  });

  return NextResponse.json({
    orderId: order.id,
    baseAmountPaise: tax.baseAmountPaise,
    taxAmountPaise: tax.taxAmountPaise,
    taxPercent: tax.taxPercent,
    amountPaise,
    currency: "INR",
    keyId,
    planLabel,
    paymentId: paymentRow.id,
    receipt,
  });
}
