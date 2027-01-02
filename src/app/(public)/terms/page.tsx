import Link from "next/link";
import { AlertCircle, CheckCircle2, Scale, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buildPublicMetadata } from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing account registration, editorial approval, verification badges, INR subscriptions, Razorpay and manual payments on BizNexpedia.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Platform Agreement
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Terms &amp; Conditions
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Rules governing contributor accounts, profile and article publishing, Free and 365-day Premium INR plans, Razorpay and manual payments, and verification on BizNexpedia.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              1. Introduction, Eligibility &amp; Account Registration
            </h2>
            <p>
              By accessing or using BizNexpedia (
              <Link href="/" className="font-medium text-royal-600 hover:underline">
                https://biznexpedia.com
              </Link>
              ), you agree to be bound by these Terms &amp; Conditions and our published policies. You represent that you are at least 18 years of age (or legally authorized to act on behalf of the listed business, brand, organisation, or institution) and will maintain accurate registration details and account security.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              2. Accurate Information &amp; Acceptable Use
            </h2>
            <p>
              Contributors submitting profiles across Individuals (IND), Businesses (BIZ), Brands (BRD), Organisations (ORG), Institutions (INS), or Doctors (DOC), as well as articles, reviews, or comments, warrant that all submitted content is truthful, verifiable, non-defamatory, non-infringing, and compliant with applicable Indian law.
            </p>
            <p>
              Prohibited activities include impersonation, fabricating medical qualifications or registration numbers, submitting fraudulent payment UTR references, automated scraping, attempting to bypass Row-Level Security or access controls, and publishing unlawful, spam, or misleading promotional content. Violations may lead to immediate content removal, rejection, or account suspension.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              3. Free &amp; Annual Premium Services (365-Day Validity)
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Plans &amp; Currency:</strong> BizNexpedia offers Free (₹0) and Annual Premium plans in Indian Rupees (INR), valid for <strong>365 days</strong> from activation, as detailed on the{" "}
                <Link href="/pricing" className="font-medium text-royal-600 hover:underline">
                  Pricing page
                </Link>
                .
              </li>
              <li>
                <strong>Pricing &amp; Applicable Taxes:</strong> Authoritative plan pricing and any applicable GST/taxes are calculated server-side prior to order creation and shown transparently before payment confirmation.
              </li>
              <li>
                <strong>Subscription Expiration:</strong> Upon expiration after 365 days, paid accounts automatically revert to Free-tier feature visibility while preserving existing stored dashboard data and approved articles.
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              4. Payment Methods, Confirmation &amp; Reconciliation
            </h2>
            <p>
              Depending on enabled platform settings, users may pay via <strong>Razorpay Online Payment</strong> (UPI, cards, net banking, wallets as available) or <strong>Manual Payment</strong> (UPI / bank transfer verified by administrators).
            </p>
            <p>
              Online subscriptions activate only after cryptographic signature verification and Razorpay capture confirmation (via direct API check or signed webhook). Manual subscriptions activate only after an administrator verifies receipt of funds against bank/UPI records.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              5. Strict Separation: Payment vs. Editorial Approval &amp; Verification
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-navy-900">
                  <CheckCircle2 className="h-4 w-4 text-royal-600" />
                  Payment Confirmation &amp; Subscription Activation
                </p>
                <p className="mt-1 text-slate-600">
                  Confirms billing settlement and unlocks Premium contact-display slots, expanded gallery/article upload quotas, and submission tools.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-navy-900">
                  <ShieldCheck className="h-4 w-4 text-gold-600" />
                  Editorial Approval &amp; Verification Badges
                </p>
                <p className="mt-1 text-slate-600">
                  Profiles and articles require human editorial approval prior to publication. Verification badges require separate evidence-based review. <strong>Payment never guarantees editorial approval, publication, or a Verification Badge.</strong>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              6. Intellectual Property, Liability, Refunds &amp; Governing Law
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>User-Generated Content:</strong> Contributors retain ownership of their original text and media while granting BizNexpedia a non-exclusive license to host, format, review, and display approved public entries and articles on the platform.
              </li>
              <li>
                <strong>Refunds &amp; Cancellations:</strong> Governed by our{" "}
                <Link href="/refund-policy" className="font-medium text-royal-600 hover:underline">
                  Return &amp; Refund Policy
                </Link>{" "}
                and{" "}
                <Link href="/cancellation-policy" className="font-medium text-royal-600 hover:underline">
                  Cancellation Policy
                </Link>
                .
              </li>
              <li>
                <strong>Limitation of Liability:</strong> To the extent permitted by Indian law (and without excluding statutory liabilities or consumer protections that cannot be waived), BizNexpedia is provided on an &quot;as-is&quot; informational basis and is not liable for indirect or consequential commercial losses arising from third-party listings or external links.
              </li>
              <li>
                <strong>Governing Law &amp; Jurisdiction:</strong> These Terms are governed by the laws of <strong>India</strong>, subject to competent courts in India.
              </li>
              <li>
                <strong>Updates to Terms:</strong> Material updates will be published on this page with continued use constituting acceptance.
              </li>
            </ul>

            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              <Scale className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              <p>
                <strong>Customer Support &amp; Grievances:</strong> Contact{" "}
                <a href="mailto:hello@biznexpedia.com" className="font-semibold text-royal-600 hover:underline">
                  hello@biznexpedia.com
                </a>{" "}
                (Monday–Saturday, 10:00 AM–6:30 PM IST) or via{" "}
                <Link href="/contact" className="font-semibold text-royal-600 hover:underline">
                  Contact Us
                </Link>
                . Also review our{" "}
                <Link href="/privacy" className="font-semibold text-royal-600 hover:underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link href="/disclaimer" className="font-semibold text-royal-600 hover:underline">
                  Disclaimer
                </Link>
                .
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>BizNexpedia does not represent that payment gateway verification or merchant approvals grant regulatory endorsement.</span>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
