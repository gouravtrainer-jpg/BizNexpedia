import Link from "next/link";
import { AlertTriangle, CheckCircle2, Crown, Lock } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import {
  DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS,
  getManualPaymentInstructions,
  listUserSubscriptionRequests,
} from "@/lib/subscriptions/manual-requests";
import { getConfiguredPaymentMode, isRazorpayConfigured } from "@/lib/razorpay/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PaymentStatusBadge,
  SubscriptionStatusBadge,
} from "@/components/shared/status-badges";
import { RazorpayCheckoutButton } from "@/components/payments/razorpay-checkout-button";
import { ManualSubscriptionRequestCard } from "@/components/payments/manual-subscription-request-card";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type {
  ArticlePaymentRecord,
  ArticleSubscriptionRecord,
  PaymentRecord,
  ProfileWithCategory,
  SubscriptionRecord,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string; order_id?: string; reason?: string; type?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const [
    { data: profilesData },
    { data: paymentsData },
    { data: subsData },
    { data: articlePaymentsData },
    { data: articleSubsData },
    entitlement,
    manualRequests,
    paymentInstructions,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("*, category:categories(*)")
      .eq("owner_user_id", ctx.userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("subscriptions")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("ends_at", { ascending: false }),
    supabase
      .from("article_payments")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("article_subscriptions")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("ends_at", { ascending: false }),
    getUserAccountEntitlement(ctx.userId, {
      client: supabase,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
    }),
    (async () => {
      try {
        return await listUserSubscriptionRequests(ctx.userId, createAdminClient());
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        return await getManualPaymentInstructions(createAdminClient());
      } catch {
        return DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS;
      }
    })(),
  ]);

  const profiles = ((profilesData ?? []) as unknown as ProfileWithCategory[]).map((p) => ({
    ...p,
    category: Array.isArray(p.category) ? p.category[0] : p.category,
  }));
  const payments = (paymentsData as PaymentRecord[]) ?? [];
  const subscriptions = (subsData as SubscriptionRecord[]) ?? [];
  const articlePayments = (articlePaymentsData as ArticlePaymentRecord[]) ?? [];
  const articleSubscriptions = (articleSubsData as ArticleSubscriptionRecord[]) ?? [];
  const razorpayReady = isRazorpayConfigured();
  const paymentMode = getConfiguredPaymentMode();
  const supportEmail = process.env.SUPPORT_EMAIL || process.env.EMAIL_FROM || "support@biznexpedia.com";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Subscription, Plan &amp; Billing (INR)
        </h1>
        <p className="text-sm text-slate-600">
          Manage your {entitlement.accountType === "business" ? "Business" : "Individual"} Free or Annual Premium subscription via Razorpay or manual admin review. Editorial review and verification remain strictly independent of payment.
        </p>
      </div>

      {sp.payment === "success" && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="font-semibold">Payment Verified &amp; Premium Subscription Active</p>
            <p className="mt-0.5 text-xs text-emerald-800">
              Your Razorpay transaction{sp.order_id ? ` (${sp.order_id})` : ""} has been verified server-side and recorded in your history below.
            </p>
          </div>
        </div>
      )}

      {sp.payment === "failed" && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">Payment Could Not Be Completed</p>
            <p className="mt-0.5 text-xs text-red-800">
              {sp.reason || "The payment was cancelled or declined. You can retry safely or submit a manual request below."}
            </p>
          </div>
        </div>
      )}

      {/* Current Account Plan & Upgrade Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Crown className="h-4 w-4 text-gold-600" />
                Current Plan: {entitlement.planLabel}
              </CardTitle>
              <CardDescription>
                Account type:{" "}
                <span className="font-medium capitalize text-navy-900">
                  {entitlement.accountType}
                </span>{" "}
                · Change account type anytime in{" "}
                <Link href="/dashboard/settings" className="text-royal-600 hover:underline">
                  Account Settings
                </Link>
              </CardDescription>
            </div>
            <Badge variant={entitlement.isPremiumActive ? "success" : "neutral"}>
              {entitlement.isPremiumActive
                ? "Premium Active"
                : entitlement.isExpired
                ? "Expired (Reverted to Free)"
                : "Free Tier"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="font-semibold text-navy-900">
                {entitlement.accountType === "business"
                  ? `Business Premium — ${formatInrFromPaise(entitlement.config.business_premium_amount_paise)} / ${entitlement.validityDays} days`
                  : `Individual Premium — ${formatInrFromPaise(entitlement.config.individual_premium_amount_paise)} / ${entitlement.validityDays} days`}
              </p>
              {entitlement.isPremiumActive && entitlement.expiresAt ? (
                <p className="text-xs text-emerald-700">
                  Active ({entitlement.grantSource === "manual_admin" ? "Manual Admin Grant" : "Razorpay Paid"}) · Expires{" "}
                  {formatIstDateTime(entitlement.expiresAt)}
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Upgrade to unlock public phone, WhatsApp, Instagram, website, Google Maps, and additional media uploads.
                </p>
              )}
            </div>

            {!entitlement.isPremiumActive && razorpayReady ? (
              <RazorpayCheckoutButton
                mode="article_subscription"
                accountType={entitlement.accountType}
                amountPaise={entitlement.upgradePricePaise}
                userEmail={ctx.email}
                userName={ctx.profile?.full_name ?? ""}
                buttonLabel={`Upgrade to ${
                  entitlement.accountType === "business" ? "Business" : "Individual"
                } Premium (${formatInrFromPaise(entitlement.upgradePricePaise)}/yr)`}
              />
            ) : !entitlement.isPremiumActive ? (
              <Badge variant="royal">Manual Payment Mode — Submit Offline Transfer Below</Badge>
            ) : null}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {entitlement.featureList.map((feat) => (
              <div
                key={feat.label}
                className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                {feat.enabled ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <span className={feat.enabled ? "text-navy-900" : "text-slate-500"}>
                  {feat.label}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Manual Subscription Request Card */}
      <ManualSubscriptionRequestCard
        defaultAccountType={entitlement.accountType}
        individualPricePaise={entitlement.config.individual_premium_amount_paise}
        businessPricePaise={entitlement.config.business_premium_amount_paise}
        isPremiumActive={entitlement.isPremiumActive}
        existingRequests={manualRequests}
        paymentInstructions={paymentInstructions}
        supportEmail={supportEmail}
        paymentMode={paymentMode}
      />

      {/* Profile Status Rows (for any legacy paid categories if enabled in Admin) */}
      {profiles.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Profile Listing Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {profiles.map((p) => {
              const needsPayment =
                Boolean(p.category?.is_paid_required) &&
                Number(p.category?.default_plan_amount_paise ?? 0) > 0 &&
                (p.payment_status !== "paid" ||
                  p.subscription_status === "expired" ||
                  p.subscription_status === "expiring");
              const amountPaise = Number(p.category?.default_plan_amount_paise ?? 0);

              return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-semibold text-navy-900">
                      {p.display_name}{" "}
                      <span className="font-mono text-xs text-slate-500">({p.biznex_id})</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {p.category?.singular_name} · Contact visibility governed by{" "}
                      {entitlement.planLabel}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <PaymentStatusBadge status={p.payment_status} />
                      <SubscriptionStatusBadge status={p.subscription_status} />
                    </div>
                  </div>

                  {needsPayment && amountPaise > 0 && razorpayReady ? (
                    <RazorpayCheckoutButton
                      profileId={p.id}
                      profileName={p.display_name}
                      amountPaise={amountPaise}
                      userEmail={ctx.email}
                      userName={ctx.profile?.full_name ?? ""}
                    />
                  ) : needsPayment && amountPaise > 0 ? (
                    <Badge variant="neutral">Use Manual Payment Form Above</Badge>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Account Subscriptions & Razorpay Receipts */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Subscription &amp; Payment History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {articleSubscriptions.length === 0 && subscriptions.length === 0 ? (
            <p className="text-sm text-slate-500">No Premium subscriptions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Plan</th>
                    <th className="pb-3 pr-4">Source</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Starts (IST)</th>
                    <th className="pb-3">Valid Until (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articleSubscriptions.map((sub) => {
                    const isManual =
                      (sub as { grant_source?: string }).grant_source === "manual_admin" ||
                      !sub.payment_id;
                    return (
                      <tr key={sub.id}>
                        <td className="py-3 pr-4 font-medium text-navy-900">{sub.plan_name}</td>
                        <td className="py-3 pr-4">
                          <Badge variant={isManual ? "gold" : "royal"}>
                            {isManual ? "Manual Admin" : "Razorpay Paid"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4">
                          <SubscriptionStatusBadge status={sub.status} />
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          {formatIstDateTime(sub.starts_at)}
                        </td>
                        <td className="py-3 text-xs text-slate-600">
                          {formatIstDateTime(sub.ends_at)}
                        </td>
                      </tr>
                    );
                  })}
                  {subscriptions.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-3 pr-4 font-medium text-navy-900">{sub.plan_name}</td>
                      <td className="py-3 pr-4">
                        <Badge variant="royal">Razorpay / Profile</Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <SubscriptionStatusBadge status={sub.status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {formatIstDateTime(sub.starts_at)}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {formatIstDateTime(sub.ends_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(articlePayments.length > 0 || payments.length > 0) && (
            <div className="overflow-x-auto border-t border-slate-100 pt-4">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="pb-3 pr-4">Plan</th>
                    <th className="pb-3 pr-4">Order ID</th>
                    <th className="pb-3 pr-4">Payment ID</th>
                    <th className="pb-3 pr-4">Amount</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3">Date (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articlePayments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.plan_code}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.razorpay_order_id || "—"}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.razorpay_payment_id || "—"}</td>
                      <td className="py-3 pr-4 font-semibold">
                        {formatInrFromPaise(pay.amount_paise, true)}
                      </td>
                      <td className="py-3 pr-4">
                        <PaymentStatusBadge status={pay.status} />
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {formatIstDateTime(pay.paid_at || pay.created_at, true)}
                      </td>
                    </tr>
                  ))}
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.plan_code}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.razorpay_order_id || "—"}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{pay.razorpay_payment_id || "—"}</td>
                      <td className="py-3 pr-4 font-semibold">
                        {formatInrFromPaise(pay.amount_paise, true)}
                      </td>
                      <td className="py-3 pr-4">
                        <PaymentStatusBadge status={pay.status} />
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {formatIstDateTime(pay.paid_at || pay.created_at, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pt-1">
            <Button asChild variant="outline" size="sm">
              <Link href="/pricing">Compare All Plan Features</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
