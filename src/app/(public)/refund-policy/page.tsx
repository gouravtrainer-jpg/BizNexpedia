import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, RefreshCcw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buildPublicMetadata } from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Return & Refund Policy",
  description:
    "BizNexpedia Return and Refund Policy for annual INR digital profile listings, premium visibility plans, and editorial services.",
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Billing &amp; Customer Rights
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Return &amp; Refund Policy
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Transparent rules for digital subscription purchases, failed or duplicate transactions, refund review procedures, and statutory consumer protections on BizNexpedia.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              1. Nature of Digital Services (No Physical Goods)
            </h2>
            <p>
              BizNexpedia provides digital platform services in India, including structured public profile listings across supported categories (Individuals, Businesses, Brands, Organisations, Institutions, and Doctors), annual Premium contact-visibility upgrades, expanded image and media upload quotas, and article-submission entitlements. No physical products are sold or shipped under any BizNexpedia subscription plan.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              2. What Happens After Online Payment Confirmation
            </h2>
            <ul className="space-y-2.5">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Razorpay Online Payments:</strong> Once Razorpay confirms a{" "}
                  <em>captured</em> payment for your order (and server-side signature/order validation passes), your annual 365-day Premium subscription activates automatically on your account and appears on your{" "}
                  <Link href="/dashboard/billing" className="font-medium text-royal-600 hover:underline">
                    Subscription &amp; Billing
                  </Link>{" "}
                  dashboard with a downloadable receipt.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong>Authorized-But-Pending Payments:</strong> If a bank or UPI network marks a payment as <em>authorized</em> awaiting capture, your plan activates only after final capture settlement via Razorpay webhook or verification.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
                <span>
                  <strong>Editorial Independence:</strong> Payment confirmation activates subscription entitlements only. It does <strong>not</strong> automatically guarantee editorial approval, public listing publication, or a Verification Badge, which remain subject to independent editorial and verification standards.
                </span>
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              3. Refund Eligibility &amp; Duplicate / Failed Transactions
            </h2>
            <p>
              Each refund request is reviewed individually by the BizNexpedia administration team with fairness and respect for applicable Indian consumer laws. Nothing in this policy waives your non-excludable statutory rights.
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Duplicate Payments:</strong> If technical retries or network interruptions cause multiple verified charges for the same subscription term, the duplicate payment amount qualifies for a refund.
              </li>
              <li>
                <strong>Failed Transactions with Account Debit:</strong> If an online transaction failed on BizNexpedia or timed out before order activation while funds were debited by your bank/UPI app, Razorpay and your issuing bank typically auto-reverse uncaptured funds; if a captured amount did not activate service, we investigate and process a refund or reconcile activation at your choice.
              </li>
              <li>
                <strong>Incorrect Amount / Technical Deduction:</strong> Verified over-deductions or technical service-activation failures that our support team cannot resolve promptly qualify for a refund.
              </li>
              <li>
                <strong>Consumed Digital Services:</strong> Because Premium contact visibility, media upload quotas, and submission entitlements are provisioned digitally upon activation, completed or substantially utilized subscription periods generally do not qualify for discretionary refunds, subject to individual review and applicable law.
              </li>
              <li>
                <strong>Editorial Rejection vs. Subscription:</strong> If a submission is declined or returned for corrections for violating platform guidelines or accuracy standards, subscription fees for active account entitlements are evaluated on a case-by-case basis if no paid benefits were utilized.
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              4. Refund Processing Method &amp; Timelines
            </h2>
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <RefreshCcw className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              <div className="space-y-1.5">
                <p>
                  Approved online refunds are initiated through <strong>Razorpay back to the original payment method</strong> wherever supported by the payment network and issuing bank. Manual UPI/bank-transfer refunds approved by administrators are coordinated via verified bank transfer details through official support.
                </p>
                <p className="text-xs text-slate-600">
                  Note: Once BizNexpedia initiates an approved refund, actual settlement and credit visibility depend on Razorpay, the card network, NPCI/UPI rails, and your issuing bank&apos;s processing timelines.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              5. How to Request a Refund
            </h2>
            <p>
              Send your refund request to{" "}
              <a href="mailto:hello@biznexpedia.com" className="font-semibold text-royal-600 hover:underline">
                hello@biznexpedia.com
              </a>{" "}
              (or via our{" "}
              <Link href="/contact" className="font-medium text-royal-600 hover:underline">
                Contact Us
              </Link>{" "}
              page during support hours: Monday–Saturday, 10:00 AM–6:30 PM IST) with:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Full Name</li>
              <li>Registered Email Address</li>
              <li>BizNexpedia ID (e.g., BNP-IND-00012), if applicable</li>
              <li>Razorpay Order ID / Payment ID or Manual UTR Reference</li>
              <li>Payment Date and Paid Amount (INR)</li>
              <li>Clear reason for requesting a refund</li>
            </ul>

            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Security Reminder:</strong> BizNexpedia will <strong>never</strong> ask for your account password, banking OTP, complete card number, CVV, or UPI PIN. Never include sensitive banking secrets in emails or support messages.
              </span>
            </div>

            <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs">
              <Link href="/cancellation-policy" className="font-medium text-royal-600 hover:underline">
                Read Cancellation Policy &rarr;
              </Link>
              <Link href="/terms" className="font-medium text-royal-600 hover:underline">
                Read Terms &amp; Conditions &rarr;
              </Link>
              <Link href="/pricing" className="font-medium text-royal-600 hover:underline">
                View Plans &amp; Pricing &rarr;
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
