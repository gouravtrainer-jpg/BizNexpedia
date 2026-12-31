import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { subscriptionOrderSchema } from "@/lib/validation/schemas";
import {
  getAccountSubscriptionConfig,
  getUserAccountEntitlement,
  inferAccountTypeFromCategorySlug,
  isSubscriptionActiveAt,
} from "@/lib/subscriptions/account-entitlements";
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
import type { ArticleSubscriptionRecord } from "@/types/database";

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

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:sub:order:${ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many payment attempts." }, { status: 429 });
  }

  let body: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText) body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = subscriptionOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subscription plan selection." }, { status: 400 });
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

  const [gateway, cfg, entitlement] = await Promise.all([
    getEffectivePaymentGatewaySettings(admin),
    getAccountSubscriptionConfig(admin),
    getUserAccountEntitlement(ctx.userId, {
      client: admin,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
      fallbackAccountType: parsed.data.accountType,
    }),
  ]);

  if (!gateway.razorpayActive) {
    return NextResponse.json(
      { error: "Razorpay online payment is currently disabled by administrator." },
      { status: 503 }
    );
  }

  let targetProfile: {
    id: string;
    biznex_id: string;
    display_name: string;
    categorySlug: string | null;
  } | null = null;

  if (parsed.data.profileId) {
    const { data: profRow } = await admin
      .from("profiles")
      .select("id, owner_user_id, biznex_id, display_name, category:categories(slug)")
      .eq("id", parsed.data.profileId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!profRow || profRow.owner_user_id !== ctx.userId) {
      return NextResponse.json(
        { error: "Selected profile was not found or belongs to another account." },
        { status: 403 }
      );
    }

    const catObj = Array.isArray(profRow.category)
      ? profRow.category[0]
      : profRow.category;
    targetProfile = {
      id: profRow.id,
      biznex_id: profRow.biznex_id,
      display_name: profRow.display_name,
      categorySlug: (catObj as { slug?: string } | null)?.slug ?? null,
    };
  }

  const effectiveAccountType =
    parsed.data.accountType ??
    (targetProfile
      ? inferAccountTypeFromCategorySlug(targetProfile.categorySlug)
      : entitlement.accountType);
  const isBusiness = effectiveAccountType === "business";
  const planCode = isBusiness ? "business_premium_annual" : "individual_premium_annual";
  const planLabel = isBusiness ? "Business Premium (Annual)" : "Individual Premium (Annual)";
  const basePaise = isBusiness
    ? cfg.business_premium_amount_paise
    : cfg.individual_premium_amount_paise;

  if (basePaise <= 0) {
    return NextResponse.json(
      { error: "Selected Premium plan is currently configured at ₹0." },
      { status: 400 }
    );
  }

  const { data: existingSubs } = await admin
    .from("article_subscriptions")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("ends_at", { ascending: false })
    .limit(5);

  const now = new Date();
  const activeExisting = ((existingSubs ?? []) as ArticleSubscriptionRecord[]).find(
    (s) => s.status === "active" && isSubscriptionActiveAt(s, now)
  );

  if (activeExisting) {
    return NextResponse.json(
      { error: "You already have an active Premium subscription." },
      { status: 409 }
    );
  }

  const tax = calculateTaxBreakdown(basePaise, gateway.taxPercent);
  const amountPaise = tax.totalAmountPaise;
  const keyId = safeGetRazorpayKeyId();
  if (!keyId) {
    return NextResponse.json(
      { error: "Razorpay public Key ID is missing on the server." },
      { status: 503 }
    );
  }

  // Reuse recent open pending order (within 15 min) for same user, plan & amount to prevent duplicates
  try {
    const cutoffIso = new Date(Date.now() - 15 * 60_000).toISOString();
    const probe = admin.from("article_payments").select("*");
    if (typeof (probe as unknown as { gte?: unknown }).gte === "function") {
      const { data: openOrders } = await admin
        .from("article_payments")
        .select("*")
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
          planCode,
          planLabel,
          keyId,
          paymentId: reusable.id,
          receipt: reusable.receipt || undefined,
          reusedOrder: true,
        });
      }
    }
  } catch {
    // Minimal test mocks ignore chained select cleanly
  }

  const razorpay = getRazorpayInstance();
  const receipt = `bnp_${isBusiness ? "biz" : "ind"}_${ctx.userId.slice(0, 8)}_${Date.now()}`.slice(
    0,
    40
  );

  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt,
    notes: {
      payment_scope: "article_subscription",
      account_type: effectiveAccountType,
      user_id: ctx.userId,
      plan_code: planCode,
      ...(targetProfile
        ? { profile_id: targetProfile.id, biznex_id: targetProfile.biznex_id }
        : {}),
    },
  });

  const baseInsert = {
    user_id: ctx.userId,
    plan_code: planCode,
    amount_paise: amountPaise,
    currency: "INR",
    razorpay_order_id: order.id,
    status: "pending",
  };

  let { data: paymentRow, error: payErr } = await admin
    .from("article_payments")
    .insert({ ...baseInsert, receipt, gateway_status: "created" })
    .select("*")
    .single();

  if (payErr && (payErr.code === "42703" || (payErr.message ?? "").includes("column"))) {
    const retry = await admin.from("article_payments").insert(baseInsert).select("*").single();
    paymentRow = retry.data;
    payErr = retry.error;
  }

  if (payErr || !paymentRow) {
    console.error("[POST /api/articles/subscriptions/create-order] Insert failed:", payErr);
    return NextResponse.json({ error: "Failed to persist payment order." }, { status: 500 });
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "account.subscription.order_created",
    entityType: "article_payment",
    entityId: paymentRow.id,
    details: {
      orderId: order.id,
      planCode,
      amountPaise,
      baseAmountPaise: tax.baseAmountPaise,
      taxPercent: tax.taxPercent,
      accountType: effectiveAccountType,
    },
    ipAddress: ip,
  });

  return NextResponse.json({
    orderId: order.id,
    baseAmountPaise: tax.baseAmountPaise,
    taxAmountPaise: tax.taxAmountPaise,
    taxPercent: tax.taxPercent,
    amountPaise,
    currency: "INR",
    planCode,
    planLabel,
    validityDays: cfg.validity_days,
    profileId: targetProfile?.id ?? null,
    profileName: targetProfile?.display_name ?? null,
    keyId,
    paymentId: paymentRow.id,
    receipt,
  });
}
