"use client";

import Link from "next/link";
import { useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  HardDrive,
  Loader2,
  PenSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/india/constants";
import type { AuthorMediaEntitlement } from "@/lib/articles/entitlements";
import type { AuthorApplicationRecord } from "@/types/database";

export function AuthorApplicationCard({
  userEmail,
  defaultName,
  entitlement,
  latestApplication,
}: {
  userEmail: string;
  defaultName: string;
  entitlement: AuthorMediaEntitlement;
  latestApplication: AuthorApplicationRecord | null;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(latestApplication?.full_name || defaultName || "");
  const [areasOfExpertise, setAreasOfExpertise] = useState(
    latestApplication?.areas_of_expertise || ""
  );
  const [writingInterests, setWritingInterests] = useState(
    latestApplication?.writing_interests || ""
  );
  const [shortBio, setShortBio] = useState(latestApplication?.short_bio || "");
  const [portfolioText, setPortfolioText] = useState(
    (latestApplication?.portfolio_links ?? []).join("\n")
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  if (entitlement.canAuthorArticles) {
    return null;
  }

  const canApplyOrResubmit =
    !latestApplication ||
    latestApplication.status === "more_info_required" ||
    latestApplication.status === "rejected";

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setOkMsg(null);
    setBusy(true);

    try {
      const portfolioLinks = portfolioText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/articles/authors/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          areasOfExpertise,
          writingInterests,
          shortBio,
          portfolioLinks,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "Failed to submit author application.");
        return;
      }
      setOkMsg("Author application submitted! Our editorial desk will review it shortly.");
      router.refresh();
    } catch {
      setErr("Network error submitting author application.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 font-serif text-xl text-navy-900">
              <PenSquare className="h-5 w-5 text-royal-600" />
              Apply for BizNexpedia Author Privileges
            </CardTitle>
            <CardDescription>
              Author approval is evaluated editorially and remains independent from paid subscriptions. Free accounts can always comment, rate, and review articles.
            </CardDescription>
          </div>
          {latestApplication && (
            <Badge
              variant={
                latestApplication.status === "rejected"
                  ? "danger"
                  : latestApplication.status === "more_info_required"
                  ? "warning"
                  : "royal"
              }
            >
              {latestApplication.status.replace(/_/g, " ")}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {entitlement.authorStatus === "suspended" && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            Your author privileges are currently suspended. Contact platform administration for restoration review.
          </div>
        )}

        {latestApplication?.status === "more_info_required" && latestApplication.more_info_request && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Additional Information Requested:</strong> {latestApplication.more_info_request}
          </div>
        )}

        {latestApplication?.status === "rejected" && latestApplication.reviewer_notes && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <strong>Editorial Decision:</strong> {latestApplication.reviewer_notes}
          </div>
        )}

        {latestApplication?.status === "pending" && (
          <div className="rounded-lg border border-royal-200 bg-royal-50 p-4 text-sm text-navy-900">
            Your author application for <strong>{userEmail}</strong> is pending editorial review.
          </div>
        )}

        {err && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{err}</p>}
        {okMsg && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {okMsg}
          </p>
        )}

        {canApplyOrResubmit && entitlement.authorStatus !== "suspended" && (
          <form onSubmit={submitApplication} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Full Name *</Label>
                <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Areas of Expertise *</Label>
                <Input
                  required
                  placeholder="e.g., FinTech Regulation, Clean Energy, MSME Policy"
                  value={areasOfExpertise}
                  onChange={(e) => setAreasOfExpertise(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Writing Interests *</Label>
              <Input
                required
                placeholder="Topics and case studies you plan to publish on BizNexpedia"
                value={writingInterests}
                onChange={(e) => setWritingInterests(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Short Author Introduction & Credentials *</Label>
              <Textarea
                required
                rows={3}
                placeholder="Summarize your background, industry experience, or research credentials (min 20 chars)..."
                value={shortBio}
                onChange={(e) => setShortBio(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Portfolio / Writing Sample URLs (one per line, optional)</Label>
              <Textarea
                rows={2}
                placeholder="https://example.in/my-published-research"
                value={portfolioText}
                onChange={(e) => setPortfolioText(e.target.value)}
              />
            </div>

            <Button type="submit" variant="royal" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {latestApplication?.status === "more_info_required"
                ? "Update & Resubmit Application"
                : "Submit Author Application"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export function AuthorSubscriptionAndQuotaCard({
  userEmail,
  entitlement,
  razorpayEnabled = false,
}: {
  userEmail: string;
  entitlement: AuthorMediaEntitlement;
  razorpayEnabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const usedMb = (entitlement.storageUsedBytes / (1024 * 1024)).toFixed(2);
  const quotaMb = Math.round(entitlement.storageQuotaBytes / (1024 * 1024));
  const usedPct = Math.min(
    100,
    Math.round((entitlement.storageUsedBytes / Math.max(1, entitlement.storageQuotaBytes)) * 100)
  );
  const maxImgMb = Math.round(entitlement.maxImageSizeBytes / (1024 * 1024));

  async function handleCheckout() {
    setError(null);
    setSuccess(null);
    setBusy(true);

    try {
      const orderRes = await fetch("/api/articles/subscriptions/create-order", {
        method: "POST",
      });
      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        setError(orderData.error || "Unable to initiate Author Media checkout.");
        return;
      }

      if (!window.Razorpay) {
        setError("Razorpay checkout failed to load. Please refresh and retry.");
        return;
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || "INR",
        name: "BizNexpedia",
        description: "Author Media & Photo Annual Plan",
        order_id: orderData.orderId,
        prefill: { email: userEmail },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/articles/subscriptions/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(response),
          });
          if (!verifyRes.ok) {
            const vErr = await verifyRes.json().catch(() => ({}));
            setError(vErr.error || "Payment verification failed.");
            return;
          }
          setSuccess("Author Media subscription activated! Photo uploads are now enabled.");
          router.refresh();
        },
        theme: { color: "#1D4ED8" },
      });
      rzp.on?.("payment.failed", (payload) => {
        setError(
          payload?.error?.description ||
            payload?.error?.reason ||
            "Payment failed or was declined."
        );
      });
      rzp.open();
    } catch {
      setError("Failed to start payment checkout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {razorpayEnabled && (
        <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      )}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base text-navy-900">
                <HardDrive className="h-4 w-4 text-royal-600" />
                Author Media Subscription & Storage Allocation
              </CardTitle>
              <CardDescription>
                Up to {entitlement.maxImagesPerArticle} images per article · {maxImgMb} MB max per image · {quotaMb} MB author storage
              </CardDescription>
            </div>
            {entitlement.hasActivePaidSubscription ? (
              <Badge variant={entitlement.inGracePeriod ? "warning" : "success"}>
                {entitlement.inGracePeriod ? "Grace Period" : "Active Media Plan"}
              </Badge>
            ) : entitlement.isEditorialStaff ? (
              <Badge variant="royal">Editorial Staff</Badge>
            ) : (
              <Badge variant="neutral">No Active Media Plan</Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && <p className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
          {success && (
            <p className="flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4" /> {success}
            </p>
          )}

          {/* Storage Usage Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Author Media Storage Used</span>
              <span className="font-semibold text-navy-900">
                {usedMb} MB / {quotaMb} MB ({usedPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all ${
                  usedPct >= 90 ? "bg-red-500" : "bg-royal-600"
                }`}
                style={{ width: `${usedPct}%` }}
              />
            </div>
          </div>

          {entitlement.activeSubscription && (
            <p className="text-xs text-slate-600">
              {entitlement.inGracePeriod ? (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Plan expired — grace period active until{" "}
                  {entitlement.graceEndsAt
                    ? formatIstDateTime(entitlement.graceEndsAt)
                    : "soon"}
                  . Previously published images remain safe; renew to avoid upload interruption.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  Valid until {formatIstDateTime(entitlement.activeSubscription.ends_at)}.
                </span>
              )}
            </p>
          )}

          {!entitlement.isEditorialStaff &&
            entitlement.config.author_plan_enabled &&
            (!entitlement.hasActivePaidSubscription || entitlement.inGracePeriod) && (
              <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                <div className="text-xs text-slate-600">
                  <p className="font-semibold text-navy-900">
                    Author Media & Photo Annual Plan —{" "}
                    {formatInrFromPaise(entitlement.config.author_plan_amount_paise)} /{" "}
                    {entitlement.config.author_plan_validity_days} days
                  </p>
                  <p className="mt-0.5">
                    Enables cover & inline photo uploads for approved authors. Purchasing never automatically grants author publishing permission.
                  </p>
                </div>
                {razorpayEnabled ? (
                  <Button
                    type="button"
                    variant="gold"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleCheckout()}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                    {entitlement.inGracePeriod ? "Renew Media Plan" : "Subscribe with Razorpay"}
                  </Button>
                ) : (
                  <Button asChild type="button" variant="royal" size="sm">
                    <Link href="/dashboard/billing#manual-payment">
                      Upgrade via Billing / Manual Request
                    </Link>
                  </Button>
                )}
              </div>
            )}
        </CardContent>
      </Card>
    </>
  );
}
