import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import {
  getAccountSubscriptionConfig,
  getUserAccountEntitlement,
  isSubscriptionActiveAt,
} from "@/lib/subscriptions/account-entitlements";
import type { ArticleSubscriptionRecord } from "@/types/database";

export interface AdminActionResult {
  ok: boolean;
  status: number;
  error?: string;
  subscriptionId?: string;
  startsAt?: string;
  endsAt?: string;
}

async function safeInsertSubscription(
  admin: ReturnType<typeof createAdminClient>,
  fullPayload: Record<string, unknown>,
  basePayload: Record<string, unknown>
) {
  let res = await admin.from("article_subscriptions").insert(fullPayload).select("id").single();
  if (
    res.error &&
    (res.error.code === "42703" ||
      (res.error.message ?? "").includes("grant_source") ||
      (res.error.message ?? "").includes("offline_payment"))
  ) {
    // Strip optional migration columns progressively if 0004/0006 haven't been applied yet
    const midPayload = { ...basePayload };
    if ("grant_source" in fullPayload && !(res.error.message ?? "").includes("grant_source")) {
      midPayload.grant_source = fullPayload.grant_source;
      midPayload.granted_by = fullPayload.granted_by;
      midPayload.grant_reason = fullPayload.grant_reason;
    }
    res = await admin.from("article_subscriptions").insert(midPayload).select("id").single();
    if (res.error && (res.error.code === "42703" || (res.error.message ?? "").includes("grant_source"))) {
      res = await admin.from("article_subscriptions").insert(basePayload).select("id").single();
    }
  }
  return res;
}

export async function adminActivateUserSubscription(params: {
  targetUserId: string;
  adminUserId: string;
  adminRole: string;
  activationMethod: "offline_payment" | "complimentary" | "manual_other";
  startDate?: string;
  validityDays: number;
  reason: string;
  paymentAmountRupees?: number;
  transactionRef?: string;
  paymentDate?: string;
  ipAddress?: string;
}): Promise<AdminActionResult> {
  const admin = createAdminClient();

  const { data: targetUser } = await admin
    .from("user_profiles")
    .select("*")
    .eq("id", params.targetUserId)
    .maybeSingle();

  if (!targetUser) {
    return { ok: false, status: 404, error: "Target user account not found." };
  }

  if (params.activationMethod === "offline_payment") {
    if (!params.paymentAmountRupees || params.paymentAmountRupees <= 0) {
      return {
        ok: false,
        status: 400,
        error: "Offline payment activation requires a positive verified payment amount.",
      };
    }
    if (!params.transactionRef || params.transactionRef.trim().length < 3) {
      return {
        ok: false,
        status: 400,
        error: "Offline payment activation requires a transaction reference / UTR.",
      };
    }
    if (!params.paymentDate || Number.isNaN(new Date(params.paymentDate).getTime())) {
      return {
        ok: false,
        status: 400,
        error: "Offline payment activation requires a valid payment date.",
      };
    }
  }

  const [cfg, entitlement] = await Promise.all([
    getAccountSubscriptionConfig(admin),
    getUserAccountEntitlement(params.targetUserId, { client: admin }),
  ]);

  if (entitlement.isPremiumActive) {
    return {
      ok: false,
      status: 409,
      error: "User already has an active Premium subscription. Use Extend or Revoke instead.",
    };
  }

  const startsDate =
    params.startDate && !Number.isNaN(new Date(params.startDate).getTime())
      ? new Date(params.startDate)
      : new Date();
  const endsDate = new Date(
    startsDate.getTime() + Math.max(1, params.validityDays) * 86400_000
  );
  const startsIso = startsDate.toISOString();
  const endsIso = endsDate.toISOString();

  const isBusiness = entitlement.accountType === "business";
  const planCode = isBusiness ? "business_premium_annual" : "individual_premium_annual";
  const methodLabel =
    params.activationMethod === "offline_payment"
      ? "Verified Offline Payment"
      : params.activationMethod === "complimentary"
      ? "Complimentary Admin Grant"
      : "Authorized Manual Approval";
  const planName = `${isBusiness ? "Business" : "Individual"} Premium (${methodLabel})`;

  const offlinePaise =
    params.activationMethod === "offline_payment" && params.paymentAmountRupees
      ? Math.round(params.paymentAmountRupees * 100)
      : null;

  const grantNote =
    params.activationMethod === "offline_payment"
      ? `Offline Payment ₹${params.paymentAmountRupees} · Ref: ${params.transactionRef} · Paid: ${params.paymentDate} · ${params.reason}`
      : `${methodLabel}: ${params.reason}`;

  const basePayload: Record<string, unknown> = {
    user_id: params.targetUserId,
    payment_id: null, // Never fabricate a Razorpay payment record
    plan_code: planCode,
    plan_name: planName,
    status: "active",
    storage_quota_bytes: cfg.max_premium_storage_bytes,
    max_images_per_article: cfg.max_images_per_article,
    max_image_size_bytes: cfg.max_image_size_bytes,
    starts_at: startsIso,
    ends_at: endsIso,
  };

  const fullPayload: Record<string, unknown> = {
    ...basePayload,
    grant_source: "manual_admin",
    granted_by: params.adminUserId,
    grant_reason: grantNote,
    ...(offlinePaise !== null ? { offline_payment_amount_paise: offlinePaise } : {}),
    ...(params.transactionRef ? { offline_payment_reference: params.transactionRef.trim() } : {}),
    ...(params.paymentDate && !Number.isNaN(new Date(params.paymentDate).getTime())
      ? { offline_payment_date: new Date(params.paymentDate).toISOString() }
      : {}),
  };

  const { data: createdSub, error: insertErr } = await safeInsertSubscription(
    admin,
    fullPayload,
    basePayload
  );

  if (insertErr || !createdSub) {
    console.error("[adminActivateUserSubscription] Insert failed:", insertErr);
    return { ok: false, status: 500, error: "Failed to activate Premium subscription." };
  }

  await logAuditEvent({
    actorId: params.adminUserId,
    actorRole: params.adminRole,
    action: "admin.subscription.activated",
    entityType: "article_subscription",
    entityId: createdSub.id,
    details: {
      targetUserId: params.targetUserId,
      accountType: entitlement.accountType,
      planCode,
      activationMethod: params.activationMethod,
      previousStatus: entitlement.subscriptionStatus,
      newStatus: "active",
      startsAt: startsIso,
      endsAt: endsIso,
      validityDays: params.validityDays,
      reason: params.reason,
      offlinePaymentAmountPaise: offlinePaise,
      offlinePaymentReference: params.transactionRef || null,
      razorpayPaymentFabricated: false,
    },
    ipAddress: params.ipAddress,
  });

  await dispatchNotification({
    userId: params.targetUserId,
    type: "subscription_manual_activated",
    title: `${isBusiness ? "Business" : "Individual"} Premium Activated`,
    message: `An administrator activated your ${isBusiness ? "Business" : "Individual"} Premium subscription (${methodLabel}) valid until ${endsDate.toLocaleDateString("en-IN")}.`,
    actionUrl: "/dashboard/billing",
    recipientEmail: (targetUser as { email?: string }).email,
  });

  return {
    ok: true,
    status: 200,
    subscriptionId: createdSub.id,
    startsAt: startsIso,
    endsAt: endsIso,
  };
}

export async function adminExtendUserSubscription(params: {
  targetUserId: string;
  adminUserId: string;
  adminRole: string;
  extensionDays: number;
  reason: string;
  ipAddress?: string;
}): Promise<AdminActionResult> {
  const admin = createAdminClient();

  const [{ data: targetUser }, { data: subs }] = await Promise.all([
    admin.from("user_profiles").select("id, email").eq("id", params.targetUserId).maybeSingle(),
    admin
      .from("article_subscriptions")
      .select("*")
      .eq("user_id", params.targetUserId)
      .order("ends_at", { ascending: false })
      .limit(10),
  ]);

  if (!targetUser) {
    return { ok: false, status: 404, error: "Target user account not found." };
  }

  const list = (subs ?? []) as ArticleSubscriptionRecord[];
  const now = new Date();
  const activeSub =
    list.find((s) => isSubscriptionActiveAt(s, now)) ??
    list.find((s) => s.status !== "cancelled");

  if (!activeSub) {
    return {
      ok: false,
      status: 404,
      error: "No existing subscription found to extend. Use Activate Premium instead.",
    };
  }

  const existingEnd = new Date(activeSub.ends_at);
  const anchor = existingEnd.getTime() > now.getTime() ? existingEnd : now;
  const newEndIso = new Date(anchor.getTime() + params.extensionDays * 86400_000).toISOString();

  const { error: updErr } = await admin
    .from("article_subscriptions")
    .update({
      status: "active",
      ends_at: newEndIso,
      expired_processed_at: null,
      cancelled_at: null,
    })
    .eq("id", activeSub.id);

  if (updErr) {
    console.error("[adminExtendUserSubscription] Update failed:", updErr);
    return { ok: false, status: 500, error: "Failed to extend subscription." };
  }

  await logAuditEvent({
    actorId: params.adminUserId,
    actorRole: params.adminRole,
    action: "admin.subscription.extended",
    entityType: "article_subscription",
    entityId: activeSub.id,
    details: {
      targetUserId: params.targetUserId,
      previousStatus: activeSub.status,
      newStatus: "active",
      previousEndsAt: activeSub.ends_at,
      newEndsAt: newEndIso,
      extensionDays: params.extensionDays,
      reason: params.reason,
    },
    ipAddress: params.ipAddress,
  });

  await dispatchNotification({
    userId: params.targetUserId,
    type: "subscription_extended",
    title: "Premium Subscription Extended",
    message: `An administrator extended your Premium access by ${params.extensionDays} days. New expiry: ${new Date(newEndIso).toLocaleDateString("en-IN")}.`,
    actionUrl: "/dashboard/billing",
    recipientEmail: (targetUser as { email?: string }).email,
  });

  return {
    ok: true,
    status: 200,
    subscriptionId: activeSub.id,
    startsAt: activeSub.starts_at,
    endsAt: newEndIso,
  };
}

export async function adminRevokeUserSubscription(params: {
  targetUserId: string;
  adminUserId: string;
  adminRole: string;
  reason: string;
  ipAddress?: string;
}): Promise<AdminActionResult> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const [{ data: targetUser }, { data: artSubs }, { data: legacySubs }] = await Promise.all([
    admin.from("user_profiles").select("id, email").eq("id", params.targetUserId).maybeSingle(),
    admin
      .from("article_subscriptions")
      .select("*")
      .eq("user_id", params.targetUserId)
      .in("status", ["active", "expiring"]),
    admin
      .from("subscriptions")
      .select("id, profile_id, status")
      .eq("user_id", params.targetUserId)
      .in("status", ["active", "expiring"]),
  ]);

  if (!targetUser) {
    return { ok: false, status: 404, error: "Target user account not found." };
  }

  const activeArt = (artSubs ?? []) as ArticleSubscriptionRecord[];
  const activeLegacy = (legacySubs ?? []) as Array<{ id: string; profile_id: string; status: string }>;

  if (activeArt.length === 0 && activeLegacy.length === 0) {
    return { ok: false, status: 409, error: "User has no active Premium subscription to revoke." };
  }

  if (activeArt.length > 0) {
    let revRes = await admin
      .from("article_subscriptions")
      .update({
        status: "cancelled",
        cancelled_at: nowIso,
        revoked_by: params.adminUserId,
        revoked_reason: params.reason,
      })
      .eq("user_id", params.targetUserId)
      .in("status", ["active", "expiring"]);

    if (
      revRes.error &&
      (revRes.error.code === "42703" || (revRes.error.message ?? "").includes("revoked_by"))
    ) {
      revRes = await admin
        .from("article_subscriptions")
        .update({
          status: "cancelled",
          cancelled_at: nowIso,
        })
        .eq("user_id", params.targetUserId)
        .in("status", ["active", "expiring"]);
    }

    if (revRes.error) {
      return { ok: false, status: 500, error: "Failed to revoke account subscription." };
    }
  }

  if (activeLegacy.length > 0) {
    await admin
      .from("subscriptions")
      .update({ status: "cancelled", cancelled_at: nowIso })
      .eq("user_id", params.targetUserId)
      .in("status", ["active", "expiring"]);

    const profileIds = activeLegacy.map((s) => s.profile_id).filter(Boolean);
    if (profileIds.length > 0) {
      await admin
        .from("profiles")
        .update({ subscription_status: "cancelled" })
        .in("id", profileIds);
    }
  }

  await logAuditEvent({
    actorId: params.adminUserId,
    actorRole: params.adminRole,
    action: "admin.subscription.revoked",
    entityType: "user_subscription",
    entityId: params.targetUserId,
    details: {
      targetUserId: params.targetUserId,
      revokedAccountSubscriptionIds: activeArt.map((s) => s.id),
      revokedProfileSubscriptionIds: activeLegacy.map((s) => s.id),
      previousStatus: "active",
      newStatus: "cancelled",
      reason: params.reason,
    },
    ipAddress: params.ipAddress,
  });

  await dispatchNotification({
    userId: params.targetUserId,
    type: "subscription_revoked",
    title: "Premium Subscription Revoked",
    message: `An administrator revoked Premium access (${params.reason}). Your account has reverted to Free features while preserving all saved profiles, contacts, and published articles.`,
    actionUrl: "/dashboard/billing",
    recipientEmail: (targetUser as { email?: string }).email,
  });

  return {
    ok: true,
    status: 200,
    subscriptionId: activeArt[0]?.id ?? activeLegacy[0]?.id,
  };
}
