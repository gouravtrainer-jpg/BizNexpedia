import Link from "next/link";
import { CalendarOff, CheckCircle2, Info, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buildPublicMetadata } from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Cancellation Policy",
  description:
    "BizNexpedia Cancellation Policy for 365-day annual subscription plans, account expiration behavior, and support contact process.",
  path: "/cancellation-policy",
});

export default function CancellationPolicyPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Subscriptions &amp; Renewals
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Cancellation Policy
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            How BizNexpedia annual 365-day subscriptions work, how to request cancellation of an active plan, and what happens when a subscription expires.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              1. Fixed 365-Day Annual Plans (No Automatic Recurring Billing)
            </h2>
            <p>
              BizNexpedia Premium subscriptions (Individual Premium and Business Premium) are billed as <strong>fixed 365-day annual terms</strong> in Indian Rupees (INR). BizNexpedia does not charge automatic recurring renewals without your explicit checkout or manual renewal submission. When your 365-day term reaches its expiration timestamp, your plan does not auto-debit your card or UPI account.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              2. How to Request Subscription Cancellation
            </h2>
            <p>
              Because subscriptions do not auto-renew, you can simply choose not to renew at the end of your 365-day period. If you wish to cancel an active paid subscription prior to its scheduled expiration date, or withdraw a pending manual subscription request before admin approval, please contact our support team:
            </p>
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              <div className="space-y-1">
                <p>
                  Email{" "}
                  <a href="mailto:hello@biznexpedia.com" className="font-semibold text-royal-600 hover:underline">
                    hello@biznexpedia.com
                  </a>{" "}
                  (Support hours: Monday–Saturday, 10:00 AM–6:30 PM IST) or submit a request on our{" "}
                  <Link href="/contact" className="font-semibold text-royal-600 hover:underline">
                    Contact Us
                  </Link>{" "}
                  page.
                </p>
                <p className="text-slate-600">
                  Include your Registered Email, Full Name, BizNexpedia ID (if any), and Transaction / Order Reference.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              3. Cancellation Does Not Automatically Mean a Refund
            </h2>
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Cancelling an active subscription disables Premium account entitlements for the current cycle or prevents renewal actions, but <strong>cancellation alone does not automatically trigger a monetary refund</strong>. If you believe you are eligible for a refund (for example, duplicate billing or unactivated service), please review and submit a separate request under our{" "}
                <Link href="/refund-policy" className="font-semibold underline">
                  Return &amp; Refund Policy
                </Link>
                .
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              4. What Happens When a Subscription Expires or Is Cancelled
            </h2>
            <ul className="space-y-2.5">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Existing Content Preserved:</strong> Your registered account, approved public directory profile, stored contact metadata in your dashboard, and previously published articles remain preserved.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                <span>
                  <strong>Automatic Reversion to Free Tier:</strong> Public display of Premium-only contact fields (phone, WhatsApp, Instagram, Google Maps location, external website links) and Premium-tier gallery/article upload privileges become inactive until you renew.
                </span>
              </li>
            </ul>

            <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs">
              <Link href="/refund-policy" className="font-medium text-royal-600 hover:underline">
                Return &amp; Refund Policy &rarr;
              </Link>
              <Link href="/terms" className="font-medium text-royal-600 hover:underline">
                Terms &amp; Conditions &rarr;
              </Link>
              <Link href="/dashboard/billing" className="font-medium text-royal-600 hover:underline">
                Manage Subscription &amp; Billing &rarr;
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
