import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/rbac";
import { getConfiguredPaymentMode } from "@/lib/razorpay/client";
import { listAllSubscriptionRequestsForAdmin } from "@/lib/subscriptions/manual-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ManualSubscriptionRequestActions } from "@/components/admin/manual-subscription-request-actions";
import { OpenProofButton } from "@/components/admin/open-proof-button";
import { PaymentStatusBadge } from "@/components/shared/status-badges";
import { WebhookReconcileButton } from "@/components/admin/webhook-reconcile-button";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [{ data: payments }, { data: accountPayments }, { data: webhookEvents }, manualRequests] =
    await Promise.all([
      admin
        .from("payments")
        .select(
          "*, profile:profiles(display_name, biznex_id), user:user_profiles(email, full_name)"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("article_payments")
        .select("*, user:user_profiles!article_payments_user_id_fkey(email, full_name)")
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("payment_webhook_events")
        .select(
          "id, razorpay_event_id, event_type, processing_status, attempt_count, processing_error, last_attempted_at, processed_at"
        )
        .order("last_attempted_at", { ascending: false })
        .limit(30),
      listAllSubscriptionRequestsForAdmin(admin).catch(() => []),
    ]);

  const paymentMode = getConfiguredPaymentMode();
  const pendingManualRequests = manualRequests.filter(
    (r) => r.status === "pending" || r.status === "under_review"
  );
  const list = payments ?? [];
  const accountPayList = accountPayments ?? [];
  const webhooks = webhookEvents ?? [];
  const failedWebhooks = webhooks.filter((w) => w.processing_status === "failed");
  const paidSum = [...list, ...accountPayList]
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + Number(p.amount_paise || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Payments &amp; Manual Verification Queue
          </h1>
          <p className="text-sm text-slate-600">
            Active mode:{" "}
            <strong className="uppercase text-navy-900">{paymentMode}</strong> · Review manual bank/UPI subscription requests alongside server-verified Razorpay transactions.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-right">
          <p className="text-xs text-slate-500">Captured Online Revenue</p>
          <p className="text-lg font-bold text-navy-900">{formatInrFromPaise(paidSum, true)}</p>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Pending Manual Payment &amp; Subscription Requests ({pendingManualRequests.length})
            </CardTitle>
            <CardDescription>
              Verify UTR / transaction reference against actual bank or UPI statements before approving. Screenshots never auto-activate Premium.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/subscriptions">Full Subscription History &rarr;</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {pendingManualRequests.length === 0 ? (
            <p className="text-sm text-slate-500">No pending manual payment requests.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Customer</th>
                    <th className="pb-3 pr-4">Plan &amp; Amount</th>
                    <th className="pb-3 pr-4">Payment / UTR / Proof</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 text-right">Verify &amp; Decide</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingManualRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="py-3 pr-4 align-top">
                        <Link
                          href={`/admin/users/${req.user_id}`}
                          className="font-medium text-navy-900 hover:underline"
                        >
                          {req.user_name || "Customer"}
                        </Link>
                        <p className="text-xs text-slate-500">{req.user_email || req.user_id}</p>
                        <p className="text-[11px] text-slate-400">
                          {formatIstDateTime(req.created_at)}
                        </p>
                      </td>
                      <td className="py-3 pr-4 align-top text-xs">
                        <p className="font-semibold capitalize text-navy-900">
                          {req.requested_account_type} Premium
                        </p>
                        {req.payment_amount_paise ? (
                          <p className="text-slate-700">
                            {formatInrFromPaise(req.payment_amount_paise)}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 align-top text-xs text-slate-700">
                        <p>{req.payment_method || "Offline / UPI"}</p>
                        {req.transaction_reference && (
                          <p className="font-mono text-navy-900">
                            UTR: {req.transaction_reference}
                          </p>
                        )}
                        {req.payment_date && <p>Paid Date: {req.payment_date}</p>}
                        {req.user_note && <p className="text-slate-500">{req.user_note}</p>}
                        {req.proof_storage_path && (
                          <div className="mt-1.5">
                            <OpenProofButton path={req.proof_storage_path} />
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <Badge variant={req.status === "under_review" ? "royal" : "warning"}>
                          {req.status === "under_review" ? "Under Review" : "Pending"}
                        </Badge>
                      </td>
                      <td className="py-3 text-right align-top">
                        <ManualSubscriptionRequestActions
                          requestId={req.id}
                          currentStatus={req.status}
                          existingInternalNotes={req.internal_notes || ""}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Account Subscription Payments ({accountPayList.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {accountPayList.length === 0 ? (
            <p className="text-sm text-slate-500">No account subscription Razorpay transactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Subscriber</th>
                    <th className="pb-3 pr-4">Plan</th>
                    <th className="pb-3 pr-4">Razorpay Order</th>
                    <th className="pb-3 pr-4">Amount</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3">Date (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {accountPayList.map((ap) => {
                    const user = Array.isArray(ap.user) ? ap.user[0] : ap.user;
                    return (
                      <tr key={ap.id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-navy-900">
                            {(user as { full_name?: string } | null)?.full_name || "Customer"}
                          </p>
                          <p className="text-xs text-slate-500">
                            {(user as { email?: string } | null)?.email || ap.user_id}
                          </p>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs">{ap.plan_code}</td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          {ap.razorpay_order_id || "—"}
                        </td>
                        <td className="py-3 pr-4 font-semibold">
                          {formatInrFromPaise(ap.amount_paise, true)}
                        </td>
                        <td className="py-3 pr-4">
                          <PaymentStatusBadge status={ap.status} />
                        </td>
                        <td className="py-3 text-xs text-slate-500">
                          {formatIstDateTime(ap.paid_at || ap.created_at, true)}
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{list.length} Directory Transaction(s)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Profile</th>
                  <th className="pb-3 pr-4">Payer</th>
                  <th className="pb-3 pr-4">Order / Payment ID</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Verified Sig</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Timestamp (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((pay) => {
                  const prof = Array.isArray(pay.profile) ? pay.profile[0] : pay.profile;
                  const usr = Array.isArray(pay.user) ? pay.user[0] : pay.user;
                  return (
                    <tr key={pay.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-navy-900">
                          {(prof as { display_name?: string } | null)?.display_name}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {(prof as { biznex_id?: string } | null)?.biznex_id}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {(usr as { email?: string } | null)?.email}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        <div>{pay.razorpay_order_id || "—"}</div>
                        <div className="text-slate-400">{pay.razorpay_payment_id || "—"}</div>
                      </td>
                      <td className="py-3 pr-4 font-semibold">
                        {formatInrFromPaise(pay.amount_paise, true)}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {pay.razorpay_signature_verified ? "Verified" : "Pending"}
                      </td>
                      <td className="py-3 pr-4">
                        <PaymentStatusBadge status={pay.status} />
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {formatIstDateTime(pay.paid_at || pay.created_at, true)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">
              Webhook Events & Failed Reconciliation ({webhooks.length})
            </CardTitle>
            <p className="text-xs text-slate-500">
              {failedWebhooks.length} failed event(s) awaiting retry or reconciliation.
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-3 pr-4">Event ID</th>
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3 pr-4">State</th>
                  <th className="pb-3 pr-4">Attempts</th>
                  <th className="pb-3 pr-4">Last Attempt (IST)</th>
                  <th className="pb-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webhooks.map((wh) => (
                  <tr key={wh.id}>
                    <td className="py-3 pr-4 font-mono text-xs text-navy-900">
                      {wh.razorpay_event_id}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700">{wh.event_type}</td>
                    <td className="py-3 pr-4">
                      <Badge
                        variant={
                          wh.processing_status === "processed"
                            ? "success"
                            : wh.processing_status === "failed"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {wh.processing_status}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">{wh.attempt_count ?? 1}</td>
                    <td className="py-3 pr-4 text-xs text-slate-500">
                      {formatIstDateTime(wh.last_attempted_at || wh.processed_at || new Date().toISOString(), true)}
                    </td>
                    <td className="py-3 text-right">
                      {wh.processing_status === "failed" ? (
                        <WebhookReconcileButton eventId={wh.razorpay_event_id} />
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
