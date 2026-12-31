import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getAccountSubscriptionConfig } from "@/lib/subscriptions/account-entitlements";
import {
  getRazorpayInstance,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay/client";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const articleVerifySchema = z.object({
  razorpay_order_id: z.string().min(6),
  razorpay_payment_id: z.string().min(6),
  razorpay_signature: z.string().min(10),
  profileId: z.string().uuid().optional(),
});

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
  const rl = await checkRateLimit(`article:sub:verify:${ctx.userId}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many verification attempts." }, { status: 429 });
  }

  const parsed = articleVerifySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment verification payload." }, { status: 400 });
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, profileId } = parsed.data;
  const isValid = verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
  });

  if (!isValid) {
    return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });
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
    .from("article_payments")
    .select("*")
    .eq("razorpay_order_id", razorpay_order_id)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!paymentRow) {
    return NextResponse.json({ error: "Matching article payment order not found." }, { status: 404 });
  }

  if (paymentRow.status === "refunded") {
    return NextResponse.json({ error: "Cannot verify a refunded payment." }, { status: 409 });
  }

  if (paymentRow.status === "paid") {
    if (!paymentRow.razorpay_signature_verified) {
      try {
        await admin
          .from("article_payments")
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
            .from("article_payments")
            .update({
              razorpay_payment_id,
              razorpay_signature_verified: true,
              payment_method: fetchedMethod ?? null,
              gateway_status: "authorized",
            })
            .eq("id", paymentRow.id);
        } catch {
          // Optional column
        }
        return NextResponse.json(
          {
            ok: false,
            pendingCapture: true,
            message:
              "Payment is authorized and awaiting bank capture confirmation via Razorpay webhook.",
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
    if (sdkErr instanceof Error && !sdkErr.message.includes("not configured")) {
      return NextResponse.json(
        { error: "Unable to confirm payment status with Razorpay gateway." },
        { status: 502 }
      );
    }
  }

  const cfg = await getAccountSubscriptionConfig(admin);
  const now = new Date();
  const endsAt = new Date(now.getTime() + Math.max(1, cfg.validity_days) * 86400_000);

  const baseUpdate = {
    razorpay_payment_id,
    razorpay_signature_verified: true,
    status: "paid",
    paid_at: now.toISOString(),
    ...(fetchedMethod ? { payment_method: fetchedMethod } : {}),
  };

  let { data: claimed, error: claimErr } = await admin
    .from("article_payments")
    .update({ ...baseUpdate, gateway_status: "captured", reconciled_at: now.toISOString() })
    .eq("id", paymentRow.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle();

  if (claimErr && (claimErr.code === "42703" || (claimErr.message ?? "").includes("column"))) {
    const retry = await admin
      .from("article_payments")
      .update(baseUpdate)
      .eq("id", paymentRow.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();
    claimed = retry.data;
    claimErr = retry.error;
  }

  if (claimErr) {
    return NextResponse.json({ error: "Failed to record payment verification." }, { status: 500 });
  }

  if (!claimed) {
    return NextResponse.json({ ok: true, alreadyProcessed: true });
  }

  const planName =
    paymentRow.plan_code === "business_premium_annual"
      ? "Business Premium (Annual)"
      : paymentRow.plan_code === "individual_premium_annual"
      ? "Individual Premium (Annual)"
      : "Author Media & Photo Annual Plan";

  // Activate Account Subscription ONLY (NEVER grants editorial approval automatically!)
  let subInsert = await admin.from("article_subscriptions").insert({
    user_id: ctx.userId,
    payment_id: paymentRow.id,
    plan_code: paymentRow.plan_code,
    plan_name: planName,
    status: "active",
    storage_quota_bytes: cfg.max_premium_storage_bytes,
    max_images_per_article: cfg.max_images_per_article,
    max_image_size_bytes: cfg.max_image_size_bytes,
    starts_at: now.toISOString(),
    ends_at: endsAt.toISOString(),
    grant_source: "razorpay",
  });

  if (
    subInsert.error &&
    (subInsert.error.code === "42703" || (subInsert.error.message ?? "").includes("grant_source"))
  ) {
    subInsert = await admin.from("article_subscriptions").insert({
      user_id: ctx.userId,
      payment_id: paymentRow.id,
      plan_code: paymentRow.plan_code,
      plan_name: planName,
      status: "active",
      storage_quota_bytes: cfg.max_premium_storage_bytes,
      max_images_per_article: cfg.max_images_per_article,
      max_image_size_bytes: cfg.max_image_size_bytes,
      starts_at: now.toISOString(),
      ends_at: endsAt.toISOString(),
    });
  }

  const subErr = subInsert.error;
  if (subErr && subErr.code !== "23505") {
    return NextResponse.json({ error: "Failed to activate subscription." }, { status: 500 });
  }

  let upgradedProfileName: string | null = null;
  let upgradedProfileBiznexId: string | null = null;
  if (profileId) {
    try {
      const { data: ownedProfile } = await admin
        .from("profiles")
        .select("id, owner_user_id, display_name, biznex_id")
        .eq("id", profileId)
        .is("deleted_at", null)
        .maybeSingle();

      if (ownedProfile && ownedProfile.owner_user_id === ctx.userId) {
        upgradedProfileName = ownedProfile.display_name;
        upgradedProfileBiznexId = ownedProfile.biznex_id;
      }
    } catch {
      // Non-fatal in minimal test mocks
    }
  }

  await dispatchNotification({
    userId: ctx.userId,
    profileId: upgradedProfileName ? profileId : null,
    type: "article_subscription_activated",
    title: `${planName} Activated`,
    message: upgradedProfileName
      ? `Your ${planName} is active until ${endsAt.toLocaleDateString("en-IN")} (${upgradedProfileName} · ${upgradedProfileBiznexId}). Editorial review remains independent.`
      : `Your ${planName} is active until ${endsAt.toLocaleDateString("en-IN")}. Editorial review remains independent.`,
    actionUrl: "/dashboard/billing",
    recipientEmail: ctx.email,
  });

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "article.payment.verified",
    entityType: "article_payment",
    entityId: paymentRow.id,
    details: {
      razorpay_order_id,
      razorpay_payment_id,
      ...(upgradedProfileName ? { profileId, biznexId: upgradedProfileBiznexId } : {}),
    },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true, subscriptionEndsAt: endsAt.toISOString() });
}
