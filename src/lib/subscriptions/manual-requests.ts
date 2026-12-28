import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import {
  getAccountSubscriptionConfig,
  getUserAccountEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import type {
  AccountType,
  ManualPaymentInstructions,
  SubscriptionRequestRecord,
  SubscriptionRequestStatus,
} from "@/types/database";

const SETTINGS_FALLBACK_KEY = "manual_subscription_requests";
export const MANUAL_PAYMENT_INSTRUCTIONS_KEY = "manual_payment_instructions";

export const DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS: ManualPaymentInstructions = {
  enabled: false,
  beneficiary_name: "",
  upi_id: "",
  bank_name: "",
  account_number: "",
  ifsc_code: "",
  instructions_note: "",
  support_contact: "",
};

export function hasConfiguredManualPaymentDetails(
  cfg: Partial<ManualPaymentInstructions> | null | undefined
): boolean {
  if (!cfg || !cfg.enabled) return false;
  const hasUpi = Boolean(cfg.upi_id?.trim());
  const hasBank = Boolean(
    cfg.bank_name?.trim() && cfg.account_number?.trim() && cfg.ifsc_code?.trim()
  );
  const hasNote = Boolean(cfg.instructions_note?.trim());
  return hasUpi || hasBank || hasNote;
}

export async function getManualPaymentInstructions(
  client?: SupabaseClient
): Promise<ManualPaymentInstructions> {
  try {
    const admin = client ?? createAdminClient();
    const { data, error } = await admin
      .from("admin_settings")
      .select("setting_value")
      .eq("setting_key", MANUAL_PAYMENT_INSTRUCTIONS_KEY)
      .maybeSingle();

    if (error || !data?.setting_value || typeof data.setting_value !== "object") {
      return DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS;
    }

    const raw = data.setting_value as Partial<ManualPaymentInstructions>;
    return {
      enabled: Boolean(raw.enabled),
      beneficiary_name: String(raw.beneficiary_name ?? "").trim(),
      upi_id: String(raw.upi_id ?? "").trim(),
      bank_name: String(raw.bank_name ?? "").trim(),
      account_number: String(raw.account_number ?? "").trim(),
      ifsc_code: String(raw.ifsc_code ?? "").trim(),
      instructions_note: String(raw.instructions_note ?? "").trim(),
      support_contact: String(raw.support_contact ?? "").trim(),
    };
  } catch {
    return DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS;
  }
}

function isMissingRelationError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42P01" || (err.message ?? "").includes("subscription_requests");
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42703" || (err.message ?? "").includes("column");
}

async function readFallbackRequests(admin: SupabaseClient): Promise<SubscriptionRequestRecord[]> {
  const { data } = await admin
    .from("admin_settings")
    .select("setting_value")
    .eq("setting_key", SETTINGS_FALLBACK_KEY)
    .maybeSingle();

  const items = (data?.setting_value as { requests?: SubscriptionRequestRecord[] } | null)?.requests;
  return Array.isArray(items) ? items : [];
}

async function writeFallbackRequests(
  admin: SupabaseClient,
  requests: SubscriptionRequestRecord[],
  actorId: string
): Promise<void> {
  await admin
    .from("admin_settings")
    .upsert(
      {
        setting_key: SETTINGS_FALLBACK_KEY,
        setting_value: { requests },
        is_public: false,
        updated_by: actorId,
      },
      { onConflict: "setting_key" }
    );
}

export async function listUserSubscriptionRequests(
  userId: string,
  client?: SupabaseClient
): Promise<SubscriptionRequestRecord[]> {
  const admin = client ?? createAdminClient();
  const { data, error } = await admin
    .from("subscription_requests")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (!error) {
    return (data ?? []) as SubscriptionRequestRecord[];
  }
  if (!isMissingRelationError(error)) {
    throw new Error(error.message);
  }

  const all = await readFallbackRequests(admin);
  return all.filter((r) => r.user_id === userId);
}

export async function listAllSubscriptionRequestsForAdmin(
  client?: SupabaseClient
): Promise<SubscriptionRequestRecord[]> {
  const admin = client ?? createAdminClient();
  const { data, error } = await admin
    .from("subscription_requests")
    .select("*, user:user_profiles!subscription_requests_user_id_fkey(email, full_name)")
    .order("created_at", { ascending: false })
    .limit(100);

  if (!error) {
    return (data ?? []).map((row) => {
      const u = Array.isArray((row as { user?: unknown }).user)
        ? (row as { user: Array<{ email?: string; full_name?: string }> }).user[0]
        : (row as { user?: { email?: string; full_name?: string } | null }).user;
      return {
        ...(row as SubscriptionRequestRecord),
        user_email: u?.email ?? (row as SubscriptionRequestRecord).user_email,
        user_name: u?.full_name ?? (row as SubscriptionRequestRecord).user_name,
      };
    });
  }
  if (!isMissingRelationError(error)) {
    throw new Error(error.message);
  }

  const all = await readFallbackRequests(admin);
  return [...all].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function createManualSubscriptionRequest(params: {
  userId: string;
  userEmail: string;
  userName: string;
  accountType: AccountType;
  paymentMethod?: string;
  transactionReference?: string;
  paymentAmountPaise?: number | null;
  paymentDate?: string | null;
  proofStoragePath?: string;
  note: string;
  ipAddress?: string;
}): Promise<{ request?: SubscriptionRequestRecord; conflict?: string }> {
  const admin = createAdminClient();
  const planCode =
    params.accountType === "business" ? "business_premium_annual" : "individual_premium_annual";
  const nowIso = new Date().toISOString();
  const cleanRef = (params.transactionReference ?? "").trim();

  const existing = await listUserSubscriptionRequests(params.userId, admin);
  const openConflict = existing.find(
    (r) => r.status === "pending" || r.status === "under_review"
  );
  if (openConflict) {
    return {
      conflict: "You already have an open manual subscription request currently under review.",
    };
  }
  const correctionRequest = existing.find((r) => r.status === "more_info_required");

  // Prevent duplicate transaction reference / UTR submissions across users & history
  if (cleanRef.length > 0) {
    try {
      const reqQuery = admin.from("subscription_requests").select("id, transaction_reference, status");
      if (typeof (reqQuery as unknown as { ilike?: unknown }).ilike === "function") {
        const { data: dupReqs } = await (
          reqQuery as unknown as {
            ilike: (col: string, val: string) => {
              in: (
                col: string,
                vals: string[]
              ) => { limit: (n: number) => Promise<{ data?: Array<{ id: string }> | null }> };
            };
          }
        )
          .ilike("transaction_reference", cleanRef)
          .in("status", ["pending", "under_review", "approved"])
          .limit(5);

        const conflicting = (dupReqs ?? []).filter(
          (row) => !correctionRequest || row.id !== correctionRequest.id
        );
        if (conflicting.length > 0) {
          return {
            conflict:
              "This transaction reference / UTR has already been submitted. Verify the reference or contact support.",
          };
        }
      }

      const subQuery = admin.from("article_subscriptions").select("id, offline_payment_reference");
      if (typeof (subQuery as unknown as { ilike?: unknown }).ilike === "function") {
        const { data: dupSubs } = await (
          subQuery as unknown as {
            ilike: (col: string, val: string) => {
              limit: (n: number) => Promise<{ data?: Array<{ id: string }> | null }>;
            };
          }
        )
          .ilike("offline_payment_reference", cleanRef)
          .limit(1);

        if ((dupSubs ?? []).length > 0) {
          return {
            conflict:
              "This transaction reference / UTR is already associated with an activated subscription.",
          };
        }
      }
    } catch {
      // Fall through cleanly if mock doesn't expose ilike; DB unique index also guards inserts
    }
  }

  const fullInsert = {
    user_id: params.userId,
    requested_account_type: params.accountType,
    requested_plan_code: planCode,
    status: "pending",
    payment_method: params.paymentMethod ?? "Assisted / Offline Payment",
    transaction_reference: cleanRef,
    payment_amount_paise: params.paymentAmountPaise ?? null,
    payment_date: params.paymentDate ?? null,
    proof_storage_path: params.proofStoragePath ?? "",
    user_note: params.note,
  };

  let data: Record<string, unknown> | null = null;
  let error: { code?: string; message?: string } | null = null;

  if (correctionRequest) {
    const resubmitUpdate = {
      requested_account_type: params.accountType,
      requested_plan_code: planCode,
      status: "pending",
      payment_method: params.paymentMethod ?? "Assisted / Offline Payment",
      transaction_reference: cleanRef,
      payment_amount_paise: params.paymentAmountPaise ?? null,
      payment_date: params.paymentDate ?? null,
      proof_storage_path: params.proofStoragePath || correctionRequest.proof_storage_path || "",
      user_note: params.note,
      updated_at: nowIso,
    };
    const upd = await admin
      .from("subscription_requests")
      .update(resubmitUpdate)
      .eq("id", correctionRequest.id)
      .eq("user_id", params.userId)
      .eq("status", "more_info_required")
      .select("*")
      .maybeSingle();
    data = (upd.data as Record<string, unknown> | null) ?? null;
    error = upd.error;
    if (error?.code === "23505") {
      return {
        conflict:
          "This transaction reference / UTR has already been submitted. Verify the reference or contact support.",
      };
    }
  } else {
    const inserted = await admin
      .from("subscription_requests")
      .insert(fullInsert)
      .select("*")
      .single();
    data = (inserted.data as Record<string, unknown> | null) ?? null;
    error = inserted.error;
  }

  if (error?.code === "23505") {
    return {
      conflict:
        "This transaction reference / UTR has already been submitted. Verify the reference or contact support.",
    };
  }

  if (error && !isMissingRelationError(error) && isMissingColumnError(error)) {
    // Compatibility fallback when optional columns haven't been migrated yet
    const composedNote = [
      params.paymentMethod ? `Method: ${params.paymentMethod}` : null,
      cleanRef ? `Ref: ${cleanRef}` : null,
      params.paymentDate ? `Date: ${params.paymentDate}` : null,
      params.paymentAmountPaise ? `Amount: ₹${Math.round(params.paymentAmountPaise / 100)}` : null,
      params.note || null,
    ]
      .filter(Boolean)
      .join(" · ");

    const retry = await admin
      .from("subscription_requests")
      .insert({
        user_id: params.userId,
        requested_account_type: params.accountType,
        requested_plan_code: planCode,
        status: "pending",
        payment_method: params.paymentMethod ?? "Assisted / Offline Payment",
        transaction_reference: cleanRef,
        payment_amount_paise: params.paymentAmountPaise ?? null,
        proof_storage_path: params.proofStoragePath ?? "",
        user_note: composedNote,
      })
      .select("*")
      .single();

    if (retry.error && isMissingColumnError(retry.error)) {
      const legacyRetry = await admin
        .from("subscription_requests")
        .insert({
          user_id: params.userId,
          requested_account_type: params.accountType,
          requested_plan_code: planCode,
          status: "pending",
          user_note: composedNote,
        })
        .select("*")
        .single();
      data = legacyRetry.data;
      error = legacyRetry.error;
    } else {
      data = retry.data;
      error = retry.error;
    }
  }

  let created: SubscriptionRequestRecord;
  if (!error && data) {
    created = {
      ...(data as unknown as SubscriptionRequestRecord),
      user_email: params.userEmail,
      user_name: params.userName,
    };
  } else if (isMissingRelationError(error)) {
    created = {
      id: crypto.randomUUID(),
      user_id: params.userId,
      user_email: params.userEmail,
      user_name: params.userName,
      requested_account_type: params.accountType,
      requested_plan_code: planCode,
      status: "pending",
      payment_method: params.paymentMethod ?? "Assisted / Offline Payment",
      transaction_reference: cleanRef,
      payment_amount_paise: params.paymentAmountPaise ?? null,
      payment_date: params.paymentDate ?? null,
      proof_storage_path: params.proofStoragePath ?? "",
      user_note: params.note,
      admin_note: "",
      internal_notes: "",
      reviewed_by: null,
      reviewed_at: null,
      granted_subscription_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    const current = await readFallbackRequests(admin);
    await writeFallbackRequests(admin, [created, ...current], params.userId);
  } else {
    throw new Error(error?.message || "Failed to submit subscription request");
  }

  await logAuditEvent({
    actorId: params.userId,
    actorRole: "contributor",
    action: "subscription.manual_request.created",
    entityType: "subscription_request",
    entityId: created.id,
    details: {
      accountType: params.accountType,
      planCode,
      paymentMethod: params.paymentMethod ?? null,
      transactionReference: params.transactionReference || null,
      hasProof: Boolean(params.proofStoragePath),
    },
    ipAddress: params.ipAddress,
  });

  return { request: created };
}

export async function reviewManualSubscriptionRequest(params: {
  requestId: string;
  adminUserId: string;
  adminRole: string;
  decision: Exclude<SubscriptionRequestStatus, "pending">;
  reason: string;
  internalNotes?: string;
  ipAddress?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  request?: SubscriptionRequestRecord;
  subscriptionId?: string | null;
}> {
  const admin = createAdminClient();
  const cfg = await getAccountSubscriptionConfig(admin);
  const now = new Date();
  const nowIso = now.toISOString();
  const endsIso = new Date(
    now.getTime() + Math.max(1, cfg.validity_days) * 86400_000
  ).toISOString();

  const { data: tableRow, error: fetchErr } = await admin
    .from("subscription_requests")
    .select("*, user:user_profiles!subscription_requests_user_id_fkey(email, full_name)")
    .eq("id", params.requestId)
    .maybeSingle();

  const useTable = !fetchErr || !isMissingRelationError(fetchErr);
  let targetReq: SubscriptionRequestRecord | undefined;

  if (useTable) {
    if (fetchErr) return { ok: false, status: 500, error: "Failed to load subscription request." };
    if (!tableRow) return { ok: false, status: 404, error: "Subscription request not found." };
    const u = Array.isArray((tableRow as { user?: unknown }).user)
      ? (tableRow as { user: Array<{ email?: string; full_name?: string }> }).user[0]
      : (tableRow as { user?: { email?: string; full_name?: string } | null }).user;
    targetReq = {
      ...(tableRow as SubscriptionRequestRecord),
      user_email: u?.email,
      user_name: u?.full_name,
    };
  } else {
    const all = await readFallbackRequests(admin);
    targetReq = all.find((r) => r.id === params.requestId);
    if (!targetReq) {
      return { ok: false, status: 404, error: "Subscription request not found." };
    }
  }

  if (
    targetReq.status !== "pending" &&
    targetReq.status !== "under_review" &&
    targetReq.status !== "more_info_required"
  ) {
    return {
      ok: false,
      status: 409,
      error: `Request has already been ${targetReq.status}.`,
    };
  }

  if (params.decision === "approved" && targetReq.user_id === params.adminUserId) {
    return {
      ok: false,
      status: 403,
      error: "Administrators cannot approve their own manual subscription request.",
    };
  }

  let grantedSubscriptionId: string | null = null;

  if (params.decision === "approved") {
    // Prevent duplicate active subscription grants
    const currentEntitlement = await getUserAccountEntitlement(targetReq.user_id, {
      client: admin,
    });
    if (currentEntitlement.isPremiumActive) {
      return {
        ok: false,
        status: 409,
        error: "User already has an active Premium subscription. Reject request or extend existing subscription.",
      };
    }

    const isBusiness = targetReq.requested_account_type === "business";
    const planCode = isBusiness ? "business_premium_annual" : "individual_premium_annual";
    const planName = isBusiness
      ? "Business Premium (Manual Admin Approval)"
      : "Individual Premium (Manual Admin Approval)";

    // Never fabricate a Razorpay payment row! payment_id remains strictly NULL.
    const baseInsertPayload: Record<string, unknown> = {
      user_id: targetReq.user_id,
      payment_id: null,
      plan_code: planCode,
      plan_name: planName,
      status: "active",
      storage_quota_bytes: cfg.max_premium_storage_bytes,
      max_images_per_article: cfg.max_images_per_article,
      max_image_size_bytes: cfg.max_image_size_bytes,
      starts_at: nowIso,
      ends_at: endsIso,
    };

    const fullInsertPayload: Record<string, unknown> = {
      ...baseInsertPayload,
      grant_source: "manual_admin",
      granted_by: params.adminUserId,
      grant_reason: params.reason,
      ...(targetReq.payment_amount_paise ? { offline_payment_amount_paise: targetReq.payment_amount_paise } : {}),
      ...(targetReq.transaction_reference ? { offline_payment_reference: targetReq.transaction_reference } : {}),
      ...(targetReq.payment_date ? { offline_payment_date: new Date(`${targetReq.payment_date}T00:00:00.000Z`).toISOString() } : {}),
    };

    let subRes = await admin
      .from("article_subscriptions")
      .insert(fullInsertPayload)
      .select("id")
      .single();

    if (subRes.error && isMissingColumnError(subRes.error)) {
      const midPayload = {
        ...baseInsertPayload,
        grant_source: "manual_admin",
        granted_by: params.adminUserId,
        grant_reason: params.reason,
      };
      subRes = await admin.from("article_subscriptions").insert(midPayload).select("id").single();
      if (subRes.error && isMissingColumnError(subRes.error)) {
        subRes = await admin
          .from("article_subscriptions")
          .insert(baseInsertPayload)
          .select("id")
          .single();
      }
    }

    if (subRes.error || !subRes.data) {
      return {
        ok: false,
        status: 500,
        error: "Failed to grant manual Premium subscription.",
      };
    }

    grantedSubscriptionId = subRes.data.id;
  }

  let updatedReq: SubscriptionRequestRecord;
  if (useTable) {
    let updRes = await admin
      .from("subscription_requests")
      .update({
        status: params.decision,
        admin_note: params.reason,
        ...(params.internalNotes ? { internal_notes: params.internalNotes } : {}),
        reviewed_by: params.adminUserId,
        reviewed_at: nowIso,
        granted_subscription_id: grantedSubscriptionId,
      })
      .eq("id", params.requestId)
      .eq("status", targetReq.status)
      .select("*")
      .maybeSingle();

    if (updRes.error && isMissingColumnError(updRes.error)) {
      updRes = await admin
        .from("subscription_requests")
        .update({
          status: params.decision,
          admin_note: params.reason,
          reviewed_by: params.adminUserId,
          reviewed_at: nowIso,
          granted_subscription_id: grantedSubscriptionId,
        })
        .eq("id", params.requestId)
        .eq("status", targetReq.status)
        .select("*")
        .maybeSingle();
    }

    if (updRes.error || !updRes.data) {
      return { ok: false, status: 409, error: "Request status changed concurrently." };
    }
    updatedReq = updRes.data as SubscriptionRequestRecord;
  } else {
    const all = await readFallbackRequests(admin);
    updatedReq = {
      ...targetReq,
      status: params.decision,
      admin_note: params.reason,
      internal_notes: params.internalNotes ?? targetReq.internal_notes ?? "",
      reviewed_by: params.adminUserId,
      reviewed_at: nowIso,
      granted_subscription_id: grantedSubscriptionId,
      updated_at: nowIso,
    };
    const nextList = all.map((r) => (r.id === params.requestId ? updatedReq : r));
    await writeFallbackRequests(admin, nextList, params.adminUserId);
  }

  await logAuditEvent({
    actorId: params.adminUserId,
    actorRole: params.adminRole,
    action:
      params.decision === "approved"
        ? "admin.subscription_request.approved"
        : params.decision === "more_info_required"
        ? "admin.subscription_request.more_info_required"
        : params.decision === "under_review"
        ? "admin.subscription_request.under_review"
        : "admin.subscription_request.rejected",
    entityType: "subscription_request",
    entityId: params.requestId,
    details: {
      targetUserId: targetReq.user_id,
      requestedPlanCode: targetReq.requested_plan_code,
      previousStatus: targetReq.status,
      newStatus: params.decision,
      reason: params.reason,
      internalNotes: params.internalNotes || null,
      grantedSubscriptionId,
      startsAt: params.decision === "approved" ? nowIso : null,
      endsAt: params.decision === "approved" ? endsIso : null,
      grantSource: params.decision === "approved" ? "manual_admin" : null,
      razorpayPaymentFabricated: false,
    },
    ipAddress: params.ipAddress,
  });

  if (params.decision !== "under_review") {
    await dispatchNotification({
      userId: targetReq.user_id,
      type:
        params.decision === "approved"
          ? "subscription_manual_approved"
          : params.decision === "more_info_required"
          ? "subscription_manual_more_info"
          : "subscription_manual_rejected",
      title:
        params.decision === "approved"
          ? "Premium Subscription Activated"
          : params.decision === "more_info_required"
          ? "Additional Payment Details Requested"
          : "Subscription Request Declined",
      message:
        params.decision === "approved"
          ? `An administrator approved your ${targetReq.requested_account_type} Premium request (${params.reason}). Active for ${cfg.validity_days} days.`
          : params.decision === "more_info_required"
          ? `Administrator requested clarification for your ${targetReq.requested_account_type} Premium request: ${params.reason}. Please update your details on the Billing page.`
          : `Your manual subscription request could not be approved (${params.reason}).`,
      actionUrl: "/dashboard/billing",
      recipientEmail: targetReq.user_email,
    });
  }

  return {
    ok: true,
    request: updatedReq,
    subscriptionId: grantedSubscriptionId,
  };
}
