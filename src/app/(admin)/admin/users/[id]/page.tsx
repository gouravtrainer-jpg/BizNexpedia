import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminUser } from "@/lib/auth/rbac";
import {
  computeEntitlementFromState,
  getAccountSubscriptionConfig,
} from "@/lib/subscriptions/account-entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { AdminUserSubscriptionControls } from "@/components/admin/admin-user-subscription-controls";
import { ManualSubscriptionRequestActions } from "@/components/admin/manual-subscription-request-actions";
import { OpenProofButton } from "@/components/admin/open-proof-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type {
  ArticleSubscriptionRecord,
  SubscriptionRecord,
  SubscriptionRequestRecord,
} from "@/types/database";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminUser();
  const { id } = await params;

  if (!UUID_RE.test(id)) {
    notFound();
  }

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [
    userRes,
    rolesRes,
    artSubsRes,
    legacySubsRes,
    artPaymentsRes,
    legacyPaymentsRes,
    requestsRes,
    profilesRes,
    articlesRes,
    auditRes,
    config,
  ] = await Promise.all([
    db.from("user_profiles").select("*").eq("id", id).maybeSingle(),
    db.from("user_roles").select("role").eq("user_id", id),
    db
      .from("article_subscriptions")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("subscriptions")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("article_payments")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("payments")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("subscription_requests")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    db
      .from("profiles")
      .select("id, display_name, slug, category_id, editorial_status, created_at")
      .eq("owner_user_id", id)
      .order("created_at", { ascending: false })
      .limit(25),
    db
      .from("articles")
      .select("id, title, slug, editorial_status, updated_at")
      .eq("author_id", id)
      .order("updated_at", { ascending: false })
      .limit(25),
    db
      .from("audit_logs")
      .select("id, actor_role, action, entity_type, entity_id, details_json, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    getAccountSubscriptionConfig(db),
  ]);

  if (userRes.error || !userRes.data) {
    notFound();
  }

  const user = userRes.data;
  const acctType: "individual" | "business" =
    (user as { account_type?: string }).account_type === "business" ? "business" : "individual";
  const roles = (rolesRes.data ?? []).map((r) => (r as { role: string }).role);
  const artSubs = (artSubsRes.data ?? []) as Array<
    ArticleSubscriptionRecord & {
      grant_source?: string | null;
      grant_reason?: string | null;
      offline_payment_amount_paise?: number | null;
      offline_payment_reference?: string | null;
      offline_payment_date?: string | null;
      revoked_reason?: string | null;
      revoked_at?: string | null;
    }
  >;
  const legacySubs = (legacySubsRes.data ?? []) as SubscriptionRecord[];
  const artPayments = (artPaymentsRes.data ?? []) as Array<{
    id: string;
    amount_paise: number;
    status: string;
    razorpay_order_id?: string | null;
    razorpay_payment_id?: string | null;
    plan_code?: string | null;
    created_at: string;
    paid_at?: string | null;
  }>;
  const legacyPayments = (legacyPaymentsRes.data ?? []) as Array<{
    id: string;
    amount_paise: number;
    status: string;
    razorpay_order_id?: string | null;
    razorpay_payment_id?: string | null;
    plan_name?: string | null;
    created_at: string;
    paid_at?: string | null;
  }>;
  const requests = (requestsRes.error ? [] : requestsRes.data ?? []) as SubscriptionRequestRecord[];
  const profiles = (profilesRes.data ?? []) as Array<{
    id: string;
    display_name: string;
    slug: string;
    editorial_status: string;
    created_at: string;
  }>;
  const articles = (articlesRes.data ?? []) as Array<{
    id: string;
    title: string;
    slug: string;
    editorial_status: string;
    updated_at: string;
  }>;

  const userAuditLogs = (auditRes.data ?? []).filter((entry) => {
    const details = (entry.details_json ?? {}) as Record<string, unknown>;
    return (
      entry.entity_id === id ||
      details.targetUserId === id ||
      details.target_user_id === id ||
      details.userId === id ||
      details.user_id === id ||
      artSubs.some((s) => s.id === entry.entity_id) ||
      requests.some((r) => r.id === entry.entity_id)
    );
  });

  const ent = computeEntitlementFromState({
    userId: user.id,
    accountType: acctType,
    articleSubscriptions: artSubs.map((s) => ({
      ...s,
      grant_source: s.grant_source ?? undefined,
      grant_reason: s.grant_reason ?? undefined,
    })),
    legacySubscriptions: legacySubs,
    config,
  });

  const nowMs = Date.now();
  const daysRemaining = ent.expiresAt
    ? Math.max(0, Math.ceil((new Date(ent.expiresAt).getTime() - nowMs) / (1000 * 60 * 60 * 24)))
    : 0;

  const defaultAmountRupees =
    acctType === "business"
      ? Math.round(config.business_premium_amount_paise / 100)
      : Math.round(config.individual_premium_amount_paise / 100);

  const verifiedPaymentTotalPaise = [...artPayments, ...legacyPayments]
    .filter((p) => p.status === "captured")
    .reduce((acc, p) => acc + Number(p.amount_paise || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/users" className="text-xs font-medium text-royal-700 hover:underline">
            &larr; Back to Users Directory
          </Link>
          <h1 className="mt-1 font-serif text-2xl font-bold text-navy-900">
            Member Account &amp; Subscription Console
          </h1>
        </div>
        <Link href="/admin/subscriptions">
          <Button variant="outline" size="sm">
            All Subscription Requests
          </Button>
        </Link>
      </div>

      {/* Member Overview Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <MemberAvatar
                src={(user as { avatar_url?: string | null }).avatar_url ?? null}
                name={user.full_name}
                email={user.email}
                accountType={acctType}
                isPremiumActive={ent.isPremiumActive}
                size="lg"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-navy-900">
                    {user.full_name || "Unnamed User"}
                  </h2>
                  <Badge variant="outline" className="capitalize">
                    {acctType}
                  </Badge>
                  <Badge
                    variant={
                      ent.isPremiumActive
                        ? "royal"
                        : ent.subscriptionStatus === "cancelled"
                        ? "danger"
                        : ent.isExpired
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {ent.subscriptionStatus === "cancelled"
                      ? "Revoked"
                      : ent.isExpired
                      ? "Expired Premium"
                      : ent.planLabel}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-slate-600">{user.email}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>
                    Phone:{" "}
                    {user.phone_number
                      ? `${user.phone_country_code ?? "+91"} ${user.phone_number}`
                      : "—"}
                  </span>
                  <span>User ID: {user.id}</span>
                  <span>Joined: {formatIstDateTime(user.created_at, true)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(roles.length ? roles : ["contributor"]).map((r) => (
                    <Badge key={r} variant={r === "contributor" ? "neutral" : "royal"}>
                      {r}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Status</p>
                <p className="mt-1 font-semibold capitalize text-navy-900">
                  {ent.subscriptionStatus}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Days Left</p>
                <p className="mt-1 font-semibold text-navy-900">
                  {ent.isPremiumActive ? `${daysRemaining} d` : "0 d"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Expiry (IST)</p>
                <p className="mt-1 text-xs font-semibold text-navy-900">
                  {ent.expiresAt ? formatIstDateTime(ent.expiresAt) : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Paid Total</p>
                <p className="mt-1 font-semibold text-emerald-700">
                  {formatInrFromPaise(verifiedPaymentTotalPaise)}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Subscription Management Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Manage Member Subscription</CardTitle>
        </CardHeader>
        <CardContent>
          <AdminUserSubscriptionControls
            userId={user.id}
            accountType={acctType}
            isPremiumActive={ent.isPremiumActive}
            hasAnySubscription={artSubs.length > 0 || legacySubs.length > 0}
            defaultAmountRupees={defaultAmountRupees}
            defaultValidityDays={config.validity_days}
          />
        </CardContent>
      </Card>

      {/* Manual Subscription Requests */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Customer Subscription Requests ({requests.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <p className="text-sm text-slate-500">No subscription requests submitted by this user.</p>
          ) : (
            <div className="space-y-4">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-lg border border-slate-200 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="capitalize">
                        {req.requested_account_type}
                      </Badge>
                      <Badge
                        variant={
                          req.status === "approved"
                            ? "success"
                            : req.status === "rejected"
                            ? "danger"
                            : req.status === "under_review"
                            ? "royal"
                            : "warning"
                        }
                      >
                        {req.status}
                      </Badge>
                      {req.payment_method && (
                        <Badge variant="neutral">{req.payment_method}</Badge>
                      )}
                      {typeof req.payment_amount_paise === "number" && (
                        <span className="text-xs font-semibold text-navy-900">
                          {formatInrFromPaise(req.payment_amount_paise)}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatIstDateTime(req.created_at, true)}
                    </span>
                  </div>
                  {req.transaction_reference && (
                    <p className="text-xs text-slate-600">
                      UTR / Reference: <code className="font-mono">{req.transaction_reference}</code>
                    </p>
                  )}
                  {req.user_note && (
                    <p className="text-sm text-slate-700">&ldquo;{req.user_note}&rdquo;</p>
                  )}
                  {req.admin_note && (
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold">Decision note:</span> {req.admin_note}
                    </p>
                  )}
                  {req.internal_notes && (
                    <p className="text-xs text-amber-800">
                      <span className="font-semibold">Internal notes:</span> {req.internal_notes}
                    </p>
                  )}
                  {req.proof_storage_path && (
                    <div>
                      <OpenProofButton path={req.proof_storage_path} />
                    </div>
                  )}
                  {(req.status === "pending" || req.status === "under_review") && (
                    <div className="pt-2">
                      <ManualSubscriptionRequestActions
                        requestId={req.id}
                        currentStatus={req.status}
                        existingInternalNotes={req.internal_notes ?? ""}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Subscription History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Subscription Grant &amp; Lifecycle History ({artSubs.length + legacySubs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {artSubs.length === 0 && legacySubs.length === 0 ? (
            <p className="text-sm text-slate-500">No subscription records yet (Free user).</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th className="pb-2 pr-4">Plan</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2 pr-4">Source / Ref</th>
                    <th className="pb-2 pr-4">Starts (IST)</th>
                    <th className="pb-2 pr-4">Ends (IST)</th>
                    <th className="pb-2">Reason / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {artSubs.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-2.5 pr-4 font-medium text-navy-900">
                        {sub.plan_name || sub.plan_code}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          variant={
                            sub.status === "active" || sub.status === "expiring"
                              ? "success"
                              : sub.status === "cancelled"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {sub.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        <div>{sub.grant_source || (sub.payment_id ? "razorpay" : "admin")}</div>
                        {sub.offline_payment_reference && (
                          <div className="font-mono text-[11px] text-slate-500">
                            Ref: {sub.offline_payment_reference}
                            {typeof sub.offline_payment_amount_paise === "number"
                              ? ` (${formatInrFromPaise(sub.offline_payment_amount_paise)})`
                              : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-500">
                        {formatIstDateTime(sub.starts_at, true)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-500">
                        {formatIstDateTime(sub.ends_at, true)}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {sub.revoked_reason
                          ? `Revoked: ${sub.revoked_reason}`
                          : sub.grant_reason || "—"}
                      </td>
                    </tr>
                  ))}
                  {legacySubs.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-2.5 pr-4 font-medium text-navy-900">
                        {sub.plan_name} (Legacy Profile Plan)
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="outline">{sub.status}</Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">legacy_subscription</td>
                      <td className="py-2.5 pr-4 text-slate-500">
                        {formatIstDateTime(sub.starts_at, true)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-500">
                        {formatIstDateTime(sub.ends_at, true)}
                      </td>
                      <td className="py-2.5 text-slate-500">Profile ID: {sub.profile_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payment Ledger & User Content */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Payment Transactions ({artPayments.length + legacyPayments.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {artPayments.length === 0 && legacyPayments.length === 0 ? (
              <p className="text-sm text-slate-500">No gateway payment transactions recorded.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {[...artPayments, ...legacyPayments].map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between rounded-md border border-slate-100 p-2.5"
                  >
                    <div>
                      <p className="font-semibold text-navy-900">
                        {formatInrFromPaise(pay.amount_paise)}{" "}
                        <span className="font-normal text-slate-500">
                          ({pay.razorpay_payment_id || pay.razorpay_order_id || pay.id.slice(0, 8)})
                        </span>
                      </p>
                      <p className="text-slate-500">
                        {formatIstDateTime(pay.paid_at ?? pay.created_at, true)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        pay.status === "captured"
                          ? "success"
                          : pay.status === "failed"
                          ? "danger"
                          : "warning"
                      }
                    >
                      {pay.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Owned Profiles ({profiles.length}) &amp; Articles ({articles.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <p className="mb-1.5 font-semibold uppercase text-slate-500">Profiles</p>
              {profiles.length === 0 ? (
                <p className="text-slate-500">No encyclopedia profiles created.</p>
              ) : (
                <div className="space-y-1.5">
                  {profiles.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5"
                    >
                      <Link
                        href={`/admin/profiles/${p.id}`}
                        className="font-medium text-royal-700 hover:underline"
                      >
                        {p.display_name}
                      </Link>
                      <Badge variant="outline">{p.editorial_status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 font-semibold uppercase text-slate-500">Articles</p>
              {articles.length === 0 ? (
                <p className="text-slate-500">No articles authored.</p>
              ) : (
                <div className="space-y-1.5">
                  {articles.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5"
                    >
                      <Link
                        href={`/admin/articles/${a.id}`}
                        className="font-medium text-royal-700 hover:underline"
                      >
                        {a.title}
                      </Link>
                      <Badge variant="outline">{a.editorial_status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Audit Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Subscription &amp; Account Audit Trail ({userAuditLogs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {userAuditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries matched this user yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {userAuditLogs.slice(0, 25).map((log) => {
                const details = (log.details_json ?? {}) as Record<string, unknown>;
                const reason =
                  typeof details.reason === "string" ? details.reason : null;
                return (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 p-2.5"
                  >
                    <div>
                      <span className="font-mono font-semibold text-navy-900">{log.action}</span>
                      <span className="ml-2 text-slate-500">
                        by {log.actor_role || "system"} ({log.entity_type})
                      </span>
                      {reason && (
                        <p className="mt-1 text-[11px] text-slate-600">{reason}</p>
                      )}
                    </div>
                    <span className="text-slate-500">{formatIstDateTime(log.created_at, true)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
