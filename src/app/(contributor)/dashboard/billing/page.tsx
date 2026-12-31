import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, Crown, Lock } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import {
  getUserAccountEntitlement,
  inferAccountTypeFromCategorySlug,
} from "@/lib/subscriptions/account-entitlements";
import {
  DEFAULT_MANUAL_PAYMENT_INSTRUCTIONS,
  getManualPaymentInstructions,
  listUserSubscriptionRequests,
} from "@/lib/subscriptions/manual-requests";
import {
  calculateTaxBreakdown,
  getEffectivePaymentGatewaySettings,
} from "@/lib/razorpay/gateway-settings";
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
import { PaymentReceiptButton } from "@/components/payments/payment-receipt-button";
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
  searchParams: Promise<{
    payment?: string;
    order_id?: string;
    reason?: string;
    type?: string;
    profileId?: string;
    plan?: string;
  }>;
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
    gateway,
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
    (async () => {
      try {
        return await getEffectivePaymentGatewaySettings(createAdminClient());
      } catch {
        return await getEffectivePaymentGatewaySettings(supabase);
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
  const razorpayReady = gateway.razorpayActive;
  const paymentMode = gateway.envMode;
  const selectedProfile = sp.profileId
    ? profiles.find((p) => p.id === sp.profileId) ?? null
    : null;
  const selectedAccountPlan: "individual" | "business" =
    sp.plan === "business"
      ? "business"
      : sp.plan === "individual"
      ? "individual"
      : selectedProfile
      ? inferAccountTypeFromCategorySlug(selectedProfile.category?.slug)
      : entitlement.accountType;
  const selectedPlanPricePaise =
    selectedAccountPlan === "business"
      ? entitlement.config.business_premium_amount_paise
      : entitlement.config.individual_premium_amount_paise;
  const selectedPlanLabel =
    selectedAccountPlan === "business"
      ? "Business Premium (Annual)"
      : "Individual Premium (Annual)";
  const upgradeTax = calculateTaxBreakdown(selectedPlanPricePaise, gateway.taxPercent);
  const customerPhone = [ctx.profile?.phone_country_code, ctx.profile?.phone_number]
    .filter((v) => Boolean(v && v.trim()))
    .join("");
  const activeAccountSub = articleSubscriptions.find(
    (s) => s.status === "active" || s.status === "expiring"
  );
  const supportEmail = process.env.SUPPORT_EMAIL || "hello@biznexpedia.com";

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

      {sp.payment === "processing" && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Payment Authorized &amp; Awaiting Bank Capture</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Your Razorpay transaction{sp.order_id ? ` (${sp.order_id})` : ""} has been authorized and is awaiting final capture confirmation. Your Premium plan activates automatically once capture completes.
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
          {selectedProfile && (
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-royal-200 bg-royal-50/40 p-3.5 sm:flex-row sm:items-center">
              <div className="text-xs">
                <p className="font-semibold text-navy-900">
                  Selected Profile for Upgrade: {selectedProfile.display_name}{" "}
                  <span className="font-mono text-slate-600">({selectedProfile.biznex_id})</span>
                </p>
                <p className="mt-0.5 text-slate-600">
                  Category: {selectedProfile.category?.singular_name || "Profile"} · Activating Premium unlocks public contact details, WhatsApp, website, Google Maps, gallery media &amp; article publishing for your account and profiles.
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/dashboard/profiles">Change Profile</Link>
              </Button>
            </div>
          )}

          {!entitlement.isPremiumActive && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(["individual", "business"] as const).map((tier) => {
                const isSelected = selectedAccountPlan === tier;
                const pricePaise =
                  tier === "business"
                    ? entitlement.config.business_premium_amount_paise
                    : entitlement.config.individual_premium_amount_paise;
                const href = `/dashboard/billing?plan=${tier}${
                  selectedProfile ? `&profileId=${encodeURIComponent(selectedProfile.id)}` : ""
                }`;
                return (
                  <Link
                    key={tier}
                    href={href}
                    className={`rounded-xl border p-3.5 transition ${
                      isSelected
                        ? "border-royal-600 bg-royal-50/50 ring-1 ring-royal-600"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold capitalize text-navy-900">
                        {tier} Premium
                      </span>
                      <Badge variant={isSelected ? "royal" : "neutral"}>
                        {formatInrFromPaise(pricePaise)} / {entitlement.validityDays}d
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {tier === "business"
                        ? "For companies, brands, organisations, institutions & commercial profiles."
                        : "For individuals, doctors, educators, creators & professionals."}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="font-semibold text-navy-900">
                {selectedAccountPlan === "business"
                  ? `Business Premium — ${formatInrFromPaise(entitlement.config.business_premium_amount_paise)} / ${entitlement.validityDays} days`
                  : `Individual Premium — ${formatInrFromPaise(entitlement.config.individual_premium_amount_paise)} / ${entitlement.validityDays} days`}
              </p>
              {entitlement.isPremiumActive && entitlement.expiresAt ? (
                <p className="text-xs text-emerald-700">
                  Active ({entitlement.grantSource === "manual_admin" ? "Manual Admin Grant" : "Razorpay Paid"})
                  {activeAccountSub?.starts_at
                    ? ` · Activated ${formatIstDateTime(activeAccountSub.starts_at)}`
                    : ""}
                  {" · "}Expires {formatIstDateTime(entitlement.expiresAt)}
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Free Tier (₹0) vs Premium: upgrade to unlock public phone, WhatsApp, Instagram, website, Google Maps, gallery photos, reviews &amp; article submission.
                </p>
              )}
            </div>

            {!entitlement.isPremiumActive && razorpayReady ? (
              <div className="w-full space-y-3 rounded-lg border border-royal-200 bg-royal-50/40 p-3.5 sm:max-w-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-navy-900">
                    Option A: Pay Online — Razorpay
                  </span>
                  <Badge variant="royal">Razorpay</Badge>
                </div>
                <div className="space-y-1 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span>Selected Plan</span>
                    <span className="font-medium capitalize text-navy-900">
                      {selectedAccountPlan} Premium ({entitlement.validityDays} days)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Base Price (INR)</span>
                    <span>{formatInrFromPaise(upgradeTax.baseAmountPaise, true)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Applicable Taxes ({upgradeTax.taxPercent}% GST)</span>
                    <span>
                      {upgradeTax.taxAmountPaise > 0
                        ? formatInrFromPaise(upgradeTax.taxAmountPaise, true)
                        : "₹0 (Included)"}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-royal-200/70 pt-1 font-semibold text-navy-900">
                    <span>Total Payable</span>
                    <span>{formatInrFromPaise(upgradeTax.totalAmountPaise, true)}</span>
                  </div>
                  <p className="pt-1 text-[11px] text-slate-500">
                    Customer: {ctx.profile?.full_name || "Member"} ({ctx.email})
                    {customerPhone ? ` · ${customerPhone}` : ""} · UPI, Cards,
                    NetBanking &amp; Wallets supported · Support:{" "}
                    <a href={`mailto:${supportEmail}`} className="text-royal-600 hover:underline">
                      {supportEmail}
                    </a>
                    .
                  </p>
                </div>
                <RazorpayCheckoutButton
                  mode="article_subscription"
                  accountType={selectedAccountPlan}
                  profileId={selectedProfile?.id}
                  profileName={selectedProfile?.display_name}
                  planLabel={selectedPlanLabel}
                  amountPaise={upgradeTax.totalAmountPaise}
                  userEmail={ctx.email}
                  userName={ctx.profile?.full_name ?? ""}
                  userPhone={customerPhone}
                  buttonLabel={`Pay Online with Razorpay (${formatInrFromPaise(upgradeTax.totalAmountPaise, true)})`}
                />
              </div>
            ) : !entitlement.isPremiumActive && gateway.manualEnabled ? (
              <Badge variant="royal">Manual Payment Mode — Submit Offline Transfer Below</Badge>
            ) : !entitlement.isPremiumActive ? (
              <Badge variant="neutral">Online Checkout Temporarily Unavailable</Badge>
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
      {(gateway.manualEnabled || manualRequests.length > 0) && (
        <ManualSubscriptionRequestCard
          defaultAccountType={selectedAccountPlan}
          individualPricePaise={entitlement.config.individual_premium_amount_paise}
          businessPricePaise={entitlement.config.business_premium_amount_paise}
          isPremiumActive={entitlement.isPremiumActive}
          existingRequests={manualRequests}
          paymentInstructions={paymentInstructions}
          supportEmail={supportEmail}
          paymentMode={paymentMode}
          manualEnabled={gateway.manualEnabled}
        />
      )}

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
                    <th className="pb-3 pr-4">Payment / Method</th>
                    <th className="pb-3 pr-4">Amount</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Date (IST)</th>
                    <th className="pb-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articlePayments.map((pay) => {
                    const row = pay as ArticlePaymentRecord & {
                      gateway_status?: string | null;
                      refund_id?: string | null;
                      refund_amount_paise?: number | null;
                      refund_reason?: string | null;
                    };
                    return (
                      <tr key={pay.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{pay.plan_code}</td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          {pay.razorpay_order_id || "—"}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          <div>{pay.razorpay_payment_id || "—"}</div>
                          {pay.payment_method && (
                            <div className="font-sans text-[11px] uppercase text-slate-500">
                              {pay.payment_method}
                            </div>
                          )}
                          {row.refund_id && (
                            <div className="text-[11px] text-red-700">Refund: {row.refund_id}</div>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-semibold">
                          <div>{formatInrFromPaise(pay.amount_paise, true)}</div>
                          {Number(row.refund_amount_paise || 0) > 0 && (
                            <div className="text-[11px] font-normal text-red-700">
                              Refunded {formatInrFromPaise(Number(row.refund_amount_paise), true)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <PaymentStatusBadge status={pay.status} gatewayStatus={row.gateway_status} />
                          {pay.failure_reason && pay.status === "failed" && (
                            <p className="mt-0.5 text-[11px] text-red-700">{pay.failure_reason}</p>
                          )}
                          {row.refund_reason && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{row.refund_reason}</p>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(pay.paid_at || pay.created_at, true)}
                        </td>
                        <td className="py-3 text-right">
                          {pay.status === "paid" || pay.status === "refunded" ? (
                            <PaymentReceiptButton
                              planCode={pay.plan_code}
                              orderId={pay.razorpay_order_id}
                              paymentId={pay.razorpay_payment_id}
                              paymentMethod={pay.payment_method}
                              amountPaise={Number(pay.amount_paise || 0)}
                              status={pay.status}
                              customerEmail={ctx.email}
                              customerName={ctx.profile?.full_name ?? ""}
                              paidAtIso={pay.paid_at || pay.created_at}
                              refundId={row.refund_id}
                              refundAmountPaise={Number(row.refund_amount_paise || 0)}
                            />
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {payments.map((pay) => {
                    const row = pay as PaymentRecord & {
                      gateway_status?: string | null;
                      refund_id?: string | null;
                      refund_amount_paise?: number | null;
                      refund_reason?: string | null;
                    };
                    return (
                      <tr key={pay.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{pay.plan_code}</td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          {pay.razorpay_order_id || "—"}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          <div>{pay.razorpay_payment_id || "—"}</div>
                          {pay.payment_method && (
                            <div className="font-sans text-[11px] uppercase text-slate-500">
                              {pay.payment_method}
                            </div>
                          )}
                          {row.refund_id && (
                            <div className="text-[11px] text-red-700">Refund: {row.refund_id}</div>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-semibold">
                          <div>{formatInrFromPaise(pay.amount_paise, true)}</div>
                          {Number(row.refund_amount_paise || 0) > 0 && (
                            <div className="text-[11px] font-normal text-red-700">
                              Refunded {formatInrFromPaise(Number(row.refund_amount_paise), true)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <PaymentStatusBadge status={pay.status} gatewayStatus={row.gateway_status} />
                          {pay.failure_reason && pay.status === "failed" && (
                            <p className="mt-0.5 text-[11px] text-red-700">{pay.failure_reason}</p>
                          )}
                          {row.refund_reason && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{row.refund_reason}</p>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {formatIstDateTime(pay.paid_at || pay.created_at, true)}
                        </td>
                        <td className="py-3 text-right">
                          {pay.status === "paid" || pay.status === "refunded" ? (
                            <PaymentReceiptButton
                              planCode={pay.plan_code}
                              orderId={pay.razorpay_order_id}
                              paymentId={pay.razorpay_payment_id}
                              paymentMethod={pay.payment_method}
                              amountPaise={Number(pay.amount_paise || 0)}
                              status={pay.status}
                              customerEmail={ctx.email}
                              customerName={ctx.profile?.full_name ?? ""}
                              paidAtIso={pay.paid_at || pay.created_at}
                              refundId={row.refund_id}
                              refundAmountPaise={Number(row.refund_amount_paise || 0)}
                            />
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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
