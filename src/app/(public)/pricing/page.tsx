import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { getPlatformPricingOverview } from "@/lib/data/pricing";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatInrFromPaise } from "@/lib/india/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = buildPublicMetadata({
  title: "Pricing & Plans (INR)",
  description:
    "Simple Free (₹0) and Annual Premium plans in INR for Individual (₹399/year) and Business (₹599/year) accounts with 365-day validity on BizNexpedia.",
  path: "/pricing",
});

export default async function PricingPage() {
  const [{ accountConfig }, ctx, gateway] = await Promise.all([
    getPlatformPricingOverview(),
    getCurrentUserContext(),
    (async () => {
      try {
        return await getEffectivePaymentGatewaySettings(createAdminClient());
      } catch {
        return await getEffectivePaymentGatewaySettings();
      }
    })(),
  ]);

  function ctaHref(target: string) {
    return ctx ? target : `/auth/register?redirect=${encodeURIComponent(target)}`;
  }

  const individualPrice = formatInrFromPaise(accountConfig.individual_premium_amount_paise);
  const businessPrice = formatInrFromPaise(accountConfig.business_premium_amount_paise);
  const validity = accountConfig.validity_days;

  const pricingJsonLd = buildWebPageJsonLd({
    title: "Pricing & Plans (INR)",
    description:
      "Simple Free (₹0) and Annual Premium plans in INR for Individual and Business accounts with 365-day validity on BizNexpedia.",
    path: "/pricing",
    type: "WebPage",
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Pricing", path: "/pricing" },
  ]);

  return (
    <div className="bg-slate-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(pricingJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <section className="bg-navy-900 py-14 text-white sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Simple Annual INR Plans · {validity}-Day Validity
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Services, Plans &amp; Publishing Access
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Start free with a structured knowledge profile. Upgrade only when you want public contact details, WhatsApp, Instagram, Google Maps, website links, and expanded media uploads.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            <Badge variant="outline" className="border-slate-600 text-slate-200">
              {gateway.taxPercent > 0
                ? `Plus ${gateway.taxPercent}% GST at online checkout`
                : "Tax-inclusive pricing (0% extra GST)"}
            </Badge>
            {gateway.razorpayActive && (
              <Badge variant="outline" className="border-emerald-500/50 text-emerald-200">
                Pay Online: Razorpay (UPI, Cards, NetBanking, Wallets)
              </Badge>
            )}
            {gateway.manualEnabled && (
              <Badge variant="outline" className="border-gold-400/50 text-gold-200">
                Pay Manually: Verified UPI / Bank Transfer
              </Badge>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
        {/* Clean Two-Account Plan Matrix */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Individual Plans */}
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="royal">Individual Accounts</Badge>
                <span className="text-xs font-medium text-slate-500">
                  {validity}-day Premium validity
                </span>
              </div>
              <CardTitle className="mt-2 font-serif text-2xl text-navy-900">
                Individual: Free vs Premium
              </CardTitle>
              <CardDescription>
                For founders, executives, researchers, educators, artists, and domain specialists.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Individual Free
                  </p>
                  <p className="mt-1 text-3xl font-bold text-navy-900">₹0</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Registration, login &amp; basic profile
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Profile photo upload only
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Create &amp; save article drafts
                    </li>
                    <li className="flex items-start gap-2 text-slate-500">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      Cannot submit or publish articles
                    </li>
                    <li className="flex items-start gap-2 text-slate-500">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      Cannot receive public reviews
                    </li>
                    <li className="flex items-start gap-2 text-slate-500">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      Phone, WhatsApp, Instagram, Maps &amp; website hidden
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border-2 border-royal-500 bg-royal-50/40 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-royal-700">
                    Individual Premium
                  </p>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-navy-900">{individualPrice}</span>
                    <span className="text-xs text-slate-500">/ year</span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-slate-800">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-600" />
                      All Individual Free features
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-600" />
                      Additional gallery &amp; article image uploads
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-600" />
                      Submit articles for editorial approval
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-600" />
                      Receive public star ratings &amp; written reviews
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-600" />
                      Display phone, WhatsApp, Instagram, social links, Google Maps &amp; website
                    </li>
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button asChild variant="royal" className="flex-1">
                  <Link href={ctaHref("/dashboard/billing")}>
                    Get Started / Upgrade Individual
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Business Plans */}
          <Card className="border-royal-200 bg-white shadow-sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="gold">Business &amp; Organisation Accounts</Badge>
                <span className="text-xs font-medium text-slate-500">
                  {validity}-day Premium validity
                </span>
              </div>
              <CardTitle className="mt-2 font-serif text-2xl text-navy-900">
                Business: Free vs Premium
              </CardTitle>
              <CardDescription>
                For companies, brands, MSMEs, startups, NGOs, and educational institutions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Business Free
                  </p>
                  <p className="mt-1 text-3xl font-bold text-navy-900">₹0</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Create &amp; manage business profile + logo upload
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Create &amp; submit articles for editorial review
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      Receive public ratings &amp; written reviews
                    </li>
                    <li className="flex items-start gap-2 text-slate-500">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      Phone, WhatsApp, Instagram, Maps &amp; website hidden
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border-2 border-navy-800 bg-navy-50/40 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy-800">
                    Business Premium
                  </p>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-navy-900">{businessPrice}</span>
                    <span className="text-xs text-slate-500">/ year</span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-slate-800">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                      All Business Free features
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                      Display phone &amp; WhatsApp
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                      Display Instagram &amp; social channels
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                      Display Google Maps location &amp; website
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-navy-800" />
                      Additional business &amp; article media uploads
                    </li>
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button asChild variant="default" className="flex-1">
                  <Link href={ctaHref("/dashboard/billing")}>
                    Get Started / Upgrade Business
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Governance Notice */}
        <Card className="border-slate-200 bg-white">
          <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-royal-600" />
              <div>
                <h2 className="font-serif text-lg font-semibold text-navy-900">
                  Editorial Independence &amp; Expiry Policy
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Subscriptions activate only after confirmed Razorpay capture or verified manual admin confirmation and remain valid for {validity} days (no auto-recurring debit). Subscriptions never buy or guarantee editorial approval or verification badges. When Premium expires, stored contact data and approved articles remain preserved while visibility reverts to Free. Questions?{" "}
                  <a href="mailto:hello@biznexpedia.com" className="font-medium text-royal-600 hover:underline">
                    hello@biznexpedia.com
                  </a>{" "}
                  (Mon–Sat, 10:00 AM–6:30 PM IST).
                </p>
                <div className="mt-3 flex flex-wrap gap-3 text-xs">
                  <Link href="/refund-policy" className="font-medium text-royal-600 hover:underline">
                    Refund Policy
                  </Link>
                  <Link href="/cancellation-policy" className="font-medium text-royal-600 hover:underline">
                    Cancellation Policy
                  </Link>
                  <Link href="/terms" className="font-medium text-royal-600 hover:underline">
                    Terms &amp; Conditions
                  </Link>
                  <Link href="/privacy" className="font-medium text-royal-600 hover:underline">
                    Privacy Policy
                  </Link>
                  <Link href="/disclaimer" className="font-medium text-royal-600 hover:underline">
                    Disclaimer
                  </Link>
                </div>
              </div>
            </div>
            <Button asChild variant="outline" className="shrink-0">
              <Link href="/contact">Contact Support</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
