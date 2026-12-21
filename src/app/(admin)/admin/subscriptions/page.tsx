import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/rbac";
import { listAllSubscriptionRequestsForAdmin } from "@/lib/subscriptions/manual-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubscriptionStatusBadge } from "@/components/shared/status-badges";
import { ReactivateSubButton } from "@/components/admin/reactivate-sub-button";
import { ManualSubscriptionRequestActions } from "@/components/admin/manual-subscription-request-actions";
import { OpenProofButton } from "@/components/admin/open-proof-button";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminSubscriptionsPage() {
  const ctx = await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [{ data: subs }, { data: accountSubs }, manualRequests] = await Promise.all([
    admin
      .from("subscriptions")
      .select("*, profile:profiles(display_name, biznex_id, publication_status)")
      .order("ends_at", { ascending: true })
      .limit(100),
    admin
      .from("article_subscriptions")
      .select("*, user:user_profiles!article_subscriptions_user_id_fkey(email, full_name)")
      .order("ends_at", { ascending: false })
      .limit(100),
    listAllSubscriptionRequestsForAdmin(admin).catch(() => []),
  ]);

  const openRequests = manualRequests.filter(
    (r) => r.status === "pending" || r.status === "under_review"
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Subscriptions, Manual Requests &amp; Expiry
          </h1>
          <p className="text-sm text-slate-600">
            Review customer upgrade requests, inspect payment proof documents, monitor active or revoked subscriptions, and jump to any user&apos;s subscription console.
          </p>
        </div>
        <Link href="/admin/users">
          <Button variant="outline" size="sm">
            Manage Users &rarr;
          </Button>
        </Link>
      </div>

      {/* Pending, Under Review & Historical Manual Requests */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Manual Subscription Requests ({openRequests.length} open / {manualRequests.length} total)
          </CardTitle>
          <CardDescription>
            Approving grants Premium access cleanly with{" "}
            <code className="font-mono">payment_id = null</code> unless verified via Razorpay, and logs every review in <code className="font-mono">audit_logs</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {manualRequests.length === 0 ? (
            <p className="text-sm text-slate-500">No manual subscription requests submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Customer</th>
                    <th className="pb-3 pr-4">Account / Plan</th>
                    <th className="pb-3 pr-4">Payment &amp; Proof</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Requested (IST)</th>
                    <th className="pb-3 text-right">Admin Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {manualRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="py-3 pr-4 align-top">
                        <Link
                          href={`/admin/users/${req.user_id}`}
                          className="font-medium text-navy-900 hover:text-royal-700 hover:underline"
                        >
                          {req.user_name || "Customer"}
                        </Link>
                        <p className="text-xs text-slate-500">{req.user_email || req.user_id}</p>
                        <Link
                          href={`/admin/users/${req.user_id}`}
                          className="mt-1 inline-block text-[11px] font-medium text-royal-700 hover:underline"
                        >
                          Manage User &rarr;
                        </Link>
                      </td>
                      <td className="py-3 pr-4 align-top text-xs">
                        <span className="capitalize font-medium text-navy-900">
                          {req.requested_account_type} Premium
                        </span>
                        <p className="font-mono text-[11px] text-slate-500">{req.requested_plan_code}</p>
                        {req.user_note && (
                          <p className="mt-1 max-w-xs text-slate-600">&ldquo;{req.user_note}&rdquo;</p>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top text-xs space-y-1">
                        <p className="font-medium text-slate-700">
                          {req.payment_method || "Assisted / Offline Payment"}
                        </p>
                        {typeof req.payment_amount_paise === "number" && (
                          <p className="font-semibold text-emerald-700">
                            {formatInrFromPaise(req.payment_amount_paise)}
                          </p>
                        )}
                        {req.transaction_reference && (
                          <p className="font-mono text-[11px] text-slate-500">
                            Ref: {req.transaction_reference}
                          </p>
                        )}
                        {req.proof_storage_path && (
                          <div className="pt-1">
                            <OpenProofButton path={req.proof_storage_path} label="Open Proof" />
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top">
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
                        {req.admin_note && (
                          <p className="mt-1 text-[11px] text-slate-500">{req.admin_note}</p>
                        )}
                        {req.internal_notes && (
                          <p className="mt-1 text-[11px] text-amber-800">
                            Internal: {req.internal_notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top text-xs text-slate-500">
                        {formatIstDateTime(req.created_at, true)}
                      </td>
                      <td className="py-3 align-top text-right">
                        {(req.status === "pending" || req.status === "under_review") && ctx.isAdmin ? (
                          <ManualSubscriptionRequestActions
                            requestId={req.id}
                            currentStatus={req.status}
                            existingInternalNotes={req.internal_notes ?? ""}
                          />
                        ) : (
                          <span className="text-xs text-slate-400">
                            {req.reviewed_at ? `Reviewed ${formatIstDateTime(req.reviewed_at)}` : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Account Premium Subscriptions (Individual & Business) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Account Subscriptions ({(accountSubs ?? []).length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {(accountSubs ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No account Premium subscriptions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Account Holder</th>
                    <th className="pb-3 pr-4">Plan</th>
                    <th className="pb-3 pr-4">Source / Notes</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Starts (IST)</th>
                    <th className="pb-3 pr-4">Expires (IST)</th>
                    <th className="pb-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(accountSubs ?? []).map((sub) => {
                    const user = Array.isArray(sub.user) ? sub.user[0] : sub.user;
                    const ext = sub as {
                      grant_source?: string;
                      grant_reason?: string;
                      offline_payment_reference?: string | null;
                      offline_payment_amount_paise?: number | null;
                      revoked_reason?: string | null;
                    };
                    const isManual =
                      ext.grant_source === "manual_admin" || !sub.payment_id;
                    const hasOfflineRef = Boolean(ext.offline_payment_reference);
                    return (
                      <tr key={sub.id}>
                        <td className="py-3 pr-4">
                          <Link
                            href={`/admin/users/${sub.user_id}`}
                            className="font-medium text-navy-900 hover:text-royal-700 hover:underline"
                          >
                            {(user as { full_name?: string } | null)?.full_name || "Subscriber"}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {(user as { email?: string } | null)?.email || sub.user_id}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <p className="font-medium text-navy-900">{sub.plan_name}</p>
                          <p className="font-mono text-[11px] text-slate-500">{sub.plan_code}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={isManual ? "gold" : "royal"}>
                            {!isManual
                              ? "Razorpay Paid"
                              : hasOfflineRef
                              ? "Offline Payment"
                              : "Manual Admin Grant"}
                          </Badge>
                          {ext.offline_payment_reference && (
                            <p className="mt-1 font-mono text-[11px] text-slate-600">
                              Ref: {ext.offline_payment_reference}
                              {typeof ext.offline_payment_amount_paise === "number"
                                ? ` (${formatInrFromPaise(ext.offline_payment_amount_paise)})`
                                : ""}
                            </p>
                          )}
                          {(ext.revoked_reason || ext.grant_reason) && (
                            <p className="mt-1 text-[11px] text-slate-500">
                              {ext.revoked_reason
                                ? `Revoked: ${ext.revoked_reason}`
                                : ext.grant_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <SubscriptionStatusBadge status={sub.status} />
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(sub.starts_at)}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(sub.ends_at)}
                        </td>
                        <td className="py-3 text-right">
                          <Link href={`/admin/users/${sub.user_id}`}>
                            <Button variant="outline" size="sm">
                              Manage &rarr;
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Legacy / Directory Profile Subscriptions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Directory Profile Subscriptions ({(subs ?? []).length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Profile</th>
                  <th className="pb-3 pr-4">Plan</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Starts (IST)</th>
                  <th className="pb-3 pr-4">Ends (IST)</th>
                  <th className="pb-3 text-right">Admin Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(subs ?? []).map((sub) => {
                  const prof = Array.isArray(sub.profile) ? sub.profile[0] : sub.profile;
                  return (
                    <tr key={sub.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-navy-900">
                          {(prof as { display_name?: string } | null)?.display_name}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {(prof as { biznex_id?: string } | null)?.biznex_id}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs">{sub.plan_name}</td>
                      <td className="py-3 pr-4">
                        <SubscriptionStatusBadge status={sub.status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500">
                        {formatIstDateTime(sub.starts_at)}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500">
                        {formatIstDateTime(sub.ends_at)}
                      </td>
                      <td className="py-3 text-right">
                        {ctx.isAdmin && sub.status !== "active" && (
                          <ReactivateSubButton subscriptionId={sub.id} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
