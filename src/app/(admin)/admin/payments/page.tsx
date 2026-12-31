import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/rbac";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import { listAllSubscriptionRequestsForAdmin } from "@/lib/subscriptions/manual-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AdminPaymentsLedger, type AdminLedgerPaymentRow } from "@/components/admin/admin-payments-ledger";
import { ManualSubscriptionRequestActions } from "@/components/admin/manual-subscription-request-actions";
import { OpenProofButton } from "@/components/admin/open-proof-button";
import { WebhookReconcileButton } from "@/components/admin/webhook-reconcile-button";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type { PaymentStatus } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [
    { data: payments },
    { data: accountPayments },
    { data: webhookEvents },
    { data: activeAccSubs },
    { data: activeProfSubs },
    manualRequests,
    gateway,
  ] = await Promise.all([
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
    admin
      .from("article_subscriptions")
      .select("id")
      .in("status", ["active", "expiring"]),
    admin
      .from("subscriptions")
      .select("id")
      .in("status", ["active", "expiring"]),
    listAllSubscriptionRequestsForAdmin(admin).catch(() => []),
    getEffectivePaymentGatewaySettings(admin),
  ]);

  const openManualRequests = manualRequests.filter(
    (r) => r.status === "pending" || r.status === "under_review" || r.status === "more_info_required"
  );
  const list = payments ?? [];
  const accountPayList = accountPayments ?? [];
  const allOnline = [...list, ...accountPayList];
  const webhooks = webhookEvents ?? [];
  const failedWebhooks = webhooks.filter((w) => w.processing_status === "failed");
  const paidRows = allOnline.filter((p) => p.status === "paid");
  const pendingOnlineCount = allOnline.filter(
    (p) => p.status === "created" || p.status === "pending"
  ).length;
  const failedOnlineCount = allOnline.filter((p) => p.status === "failed").length;
  const refundedOnlineCount = allOnline.filter((p) => p.status === "refunded").length;
  const paidSum = paidRows.reduce((sum, p) => sum + Number(p.amount_paise || 0), 0);
  const activePaidSubsCount = (activeAccSubs?.length ?? 0) + (activeProfSubs?.length ?? 0);

  const ledgerRows: AdminLedgerPaymentRow[] = [
    ...accountPayList.map((ap) => {
      const user = Array.isArray(ap.user) ? ap.user[0] : ap.user;
      const row = ap as typeof ap & {
        gateway_status?: string | null;
        failure_reason?: string | null;
        refund_id?: string | null;
        refund_amount_paise?: number | null;
        refund_reason?: string | null;
      };
      return {
        id: ap.id,
        scope: "account" as const,
        customerName: (user as { full_name?: string } | null)?.full_name || "Customer",
        customerEmail: (user as { email?: string } | null)?.email || ap.user_id,
        subjectLabel: "Account Subscription",
        subjectSubLabel: null,
        planCode: ap.plan_code,
        razorpayOrderId: ap.razorpay_order_id ?? null,
        razorpayPaymentId: ap.razorpay_payment_id ?? null,
        paymentMethod: ap.payment_method ?? null,
        signatureVerified: Boolean(ap.razorpay_signature_verified),
        amountPaise: Number(ap.amount_paise || 0),
        status: ap.status as PaymentStatus,
        gatewayStatus: row.gateway_status ?? null,
        failureReason: row.failure_reason ?? null,
        refundId: row.refund_id ?? null,
        refundAmountPaise: Number(row.refund_amount_paise || 0),
        refundReason: row.refund_reason ?? null,
        timestampIso: ap.paid_at || ap.created_at,
      };
    }),
    ...list.map((pay) => {
      const prof = Array.isArray(pay.profile) ? pay.profile[0] : pay.profile;
      const usr = Array.isArray(pay.user) ? pay.user[0] : pay.user;
      const row = pay as typeof pay & {
        gateway_status?: string | null;
        failure_reason?: string | null;
        refund_id?: string | null;
        refund_amount_paise?: number | null;
        refund_reason?: string | null;
      };
      return {
        id: pay.id,
        scope: "profile" as const,
        customerName: (usr as { full_name?: string } | null)?.full_name || "Customer",
        customerEmail: (usr as { email?: string } | null)?.email || pay.user_id,
        subjectLabel: (prof as { display_name?: string } | null)?.display_name || "Directory Profile",
        subjectSubLabel: (prof as { biznex_id?: string } | null)?.biznex_id ?? null,
        planCode: pay.plan_code,
        razorpayOrderId: pay.razorpay_order_id ?? null,
        razorpayPaymentId: pay.razorpay_payment_id ?? null,
        paymentMethod: pay.payment_method ?? null,
        signatureVerified: Boolean(pay.razorpay_signature_verified),
        amountPaise: Number(pay.amount_paise || 0),
        status: pay.status as PaymentStatus,
        gatewayStatus: row.gateway_status ?? null,
        failureReason: row.failure_reason ?? null,
        refundId: row.refund_id ?? null,
        refundAmountPaise: Number(row.refund_amount_paise || 0),
        refundReason: row.refund_reason ?? null,
        timestampIso: pay.paid_at || pay.created_at,
      };
    }),
  ].sort((a, b) => new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime());

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Payments &amp; Dual Gateway Console
          </h1>
          <p className="text-sm text-slate-600">
            Server <code className="font-mono">PAYMENT_MODE</code>:{" "}
            <strong className="uppercase text-navy-900">{gateway.envMode}</strong> · Manual:{" "}
            <strong className="text-navy-900">{gateway.manualEnabled ? "Enabled" : "Disabled"}</strong>{" "}
            · Razorpay:{" "}
            <strong className="text-navy-900">
              {gateway.razorpayActive ? `Active (${gateway.keyMode})` : "Inactive"}
            </strong>{" "}
            · Webhook: <strong>{gateway.webhookConfigured ? "Configured" : "Pending"}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/settings">Gateway Settings</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/subscriptions">Subscriptions &rarr;</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Collected Revenue</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{formatInrFromPaise(paidSum, true)}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Verified captured revenue</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Successful Online</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{paidRows.length}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{pendingOnlineCount} pending gateway check</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pending Manual Requests</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{openManualRequests.length}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Awaiting review / info</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Failed Payments</p>
          <p className="mt-1 text-xl font-bold text-red-700">{failedOnlineCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Never auto-granted access</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Refunds</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{refundedOnlineCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Processed Razorpay refunds</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Active Paid Subscriptions</p>
          <p className="mt-1 text-xl font-bold text-royal-700">{activePaidSubsCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Live &amp; expiring accounts</p>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Manual Payment &amp; Subscription Queue ({openManualRequests.length})
            </CardTitle>
            <CardDescription>
              Verify UTR / transaction reference against actual bank or UPI statements before approving. Screenshots never auto-activate Premium.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {openManualRequests.length === 0 ? (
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
                  {openManualRequests.map((req) => (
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
                        <Badge
                          variant={
                            req.status === "under_review"
                              ? "royal"
                              : req.status === "more_info_required"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {req.status === "under_review"
                            ? "Under Review"
                            : req.status === "more_info_required"
                            ? "More Info Required"
                            : "Pending"}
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
            Online Razorpay Transactions Search, Filters &amp; Export ({ledgerRows.length})
          </CardTitle>
          <CardDescription>
            Search by customer, email, or Razorpay order/payment/refund ID; filter status; verify gateway orders; issue refunds; or export CSV reports.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminPaymentsLedger rows={ledgerRows} hasCredentials={gateway.hasCredentials} />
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
