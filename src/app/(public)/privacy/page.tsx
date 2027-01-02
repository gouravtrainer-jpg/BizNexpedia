import Link from "next/link";
import { Lock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buildPublicMetadata } from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Privacy Policy",
  description:
    "BizNexpedia Privacy Policy under the Digital Personal Data Protection Act, 2023 (India), covering accounts, profiles, verification documents, and Razorpay billing records.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            DPDP Act 2023 Compliance
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            How BizNexpedia collects, processes, protects, and retains personal data, public profile details, private verification evidence, and billing records in accordance with Indian law.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              1. Scope &amp; Applicable Indian Law
            </h2>
            <p>
              This Privacy Policy governs personal data processed on BizNexpedia (
              <Link href="/" className="font-medium text-royal-600 hover:underline">
                https://biznexpedia.com
              </Link>
              ) in accordance with the <strong>Digital Personal Data Protection Act, 2023 (DPDP Act)</strong>, the Information Technology Act, 2000, and applicable Indian rules. By registering an account, submitting a profile or article, or purchasing a subscription, you acknowledge the data practices described below.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              2. Categories of Information We Collect
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Account Registration &amp; Authentication Data:</strong> Full name, email address, encrypted password credentials or Google OAuth sign-in identifiers, and role/account-tier metadata required for authentication and session security.
              </li>
              <li>
                <strong>Profile &amp; Contributor Submissions:</strong> Directory fields submitted across Individuals (IND), Businesses (BIZ), Brands (BRD), Organisations (ORG), Institutions (INS), and Doctors (DOC), as well as articles, reviews, and comments authored on the platform.
              </li>
              <li>
                <strong>Business &amp; Professional Contact Information:</strong> Public contact details (phone, WhatsApp, website, Instagram, social links, clinic/office addresses) provided for directory publication, subject to account Premium visibility rules.
              </li>
              <li>
                <strong>Uploaded Media:</strong> Profile photographs, company/brand logos, cover banners, gallery photos, and article images uploaded to platform storage.
              </li>
              <li>
                <strong>Private Verification Evidence &amp; Sensitive Registration Fields:</strong> Supporting documents uploaded for optional identity/business verification, as well as private medical registration fields (such as medical registration number and registration council on Doctor profiles) marked strictly non-public.
              </li>
              <li>
                <strong>Payment Transaction References &amp; Billing Records:</strong> Razorpay order IDs, payment IDs, refund IDs, payment method type (UPI, card network type, net banking), billing amount (INR), subscription dates, and user-submitted manual UTR references or payment proof screenshots.
              </li>
              <li>
                <strong>Cookies &amp; Necessary Technical Metadata:</strong> Strictly necessary session cookies for authenticated sign-in state and security/rate-limiting metadata (such as IP-based anti-abuse throttling).
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              3. Payment Processing &amp; Financial Security Disclosures
            </h2>
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="space-y-1.5">
                <p>
                  <strong>No Storage of Sensitive Payment Credentials:</strong> BizNexpedia does <strong>not</strong> collect, process directly, or store complete debit/credit card numbers, card CVV/CVC security codes, net-banking passwords, or UPI PINs.
                </p>
                <p>
                  Online payments are processed through <strong>Razorpay</strong>. BizNexpedia receives only signed payment order/transaction references, capture/refund statuses, and high-level payment method labels strictly necessary for reconciliation, subscription activation, and receipts.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              4. Private Verification Documents &amp; Public Visibility Separation
            </h2>
            <p>
              Confidential verification documents and manual payment proof uploads are stored in <strong>restricted non-public storage</strong> and accessed exclusively by authorized administrators via time-limited signed URLs during review. Public profile pages and directory APIs expose only information explicitly designated for public discovery and never publish private verification documents, internal moderation remarks, or Doctor medical registration numbers.
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              5. Purpose, Lawful Basis &amp; Service Providers
            </h2>
            <p>
              We process personal data based on your consent and to fulfill requested platform services, compliance obligations, and security controls. Data is shared strictly as needed with trusted infrastructure service providers operating the platform:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>Supabase:</strong> PostgreSQL database, authentication sessions, Row-Level Security (RLS) access control, and encrypted object storage.</li>
              <li><strong>Razorpay:</strong> Online checkout, payment verification, webhook lifecycle notifications, and refund processing.</li>
              <li><strong>Resend:</strong> Transactional email notifications for support, moderation decisions, and billing updates.</li>
              <li><strong>Hostinger Managed Node.js:</strong> Application hosting and runtime delivery.</li>
            </ul>
            <p>We do not sell personal data to third-party data brokers or advertisers.</p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="space-y-4 p-6 text-sm leading-relaxed text-slate-700">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              6. Retention, Safeguards &amp; Your DPDP Rights
            </h2>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              <div className="space-y-2">
                <p>
                  We retain account, editorial, and billing records for as long as needed to deliver active listings, maintain audit integrity, and comply with Indian financial, tax, and legal obligations. Safeguards include HTTPS/TLS encryption in transit, Postgres Row-Level Security, server-side signature checks, and role-based administrative permissions.
                </p>
                <p>
                  Under applicable Indian law, you have the right to request access, correction of inaccurate profile/account information, withdrawal of consent where applicable, grievance redressal, or account deletion (subject to lawful retention of payment audit records).
                </p>
              </div>
            </div>
            <p className="border-t border-slate-100 pt-3 text-xs text-slate-600">
              <strong>Privacy &amp; Grievance Contact:</strong> Email{" "}
              <a href="mailto:hello@biznexpedia.com" className="font-semibold text-royal-600 hover:underline">
                hello@biznexpedia.com
              </a>{" "}
              (Monday–Saturday, 10:00 AM–6:30 PM IST) or reach us via{" "}
              <Link href="/contact" className="font-semibold text-royal-600 hover:underline">
                Contact Us
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
