import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { subscriptionOrderSchema } from "@/lib/validation/schemas";
import {
  getAccountSubscriptionConfig,
  getUserAccountEntitlement,
  isSubscriptionActiveAt,
} from "@/lib/subscriptions/account-entitlements";
import { getRazorpayInstance, isRazorpayConfigured } from "@/lib/razorpay/client";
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

  const [cfg, entitlement] = await Promise.all([
    getAccountSubscriptionConfig(admin),
    getUserAccountEntitlement(ctx.userId, {
      client: admin,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
      fallbackAccountType: parsed.data.accountType,
    }),
  ]);

  const effectiveAccountType = parsed.data.accountType ?? entitlement.accountType;
  const isBusiness = effectiveAccountType === "business";
  const planCode = isBusiness ? "business_premium_annual" : "individual_premium_annual";
  const amountPaise = isBusiness
    ? cfg.business_premium_amount_paise
    : cfg.individual_premium_amount_paise;

  if (amountPaise <= 0) {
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
    },
  });

  const { data: paymentRow, error: payErr } = await admin
    .from("article_payments")
    .insert({
      user_id: ctx.userId,
      plan_code: planCode,
      amount_paise: amountPaise,
      currency: "INR",
      razorpay_order_id: order.id,
      status: "pending",
    })
    .select("*")
    .single();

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
    details: { orderId: order.id, planCode, amountPaise, accountType: effectiveAccountType },
    ipAddress: ip,
  });

  return NextResponse.json({
    orderId: order.id,
    amountPaise,
    currency: "INR",
    planCode,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    paymentId: paymentRow.id,
  });
}
