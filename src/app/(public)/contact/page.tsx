import Link from "next/link";
import { Clock, FileText, Mail, ShieldCheck } from "lucide-react";
import { ContactSupportForm } from "@/components/public/contact-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const metadata = buildPublicMetadata({
  title: "Contact Us — Support, Billing & Editorial Desk",
  description:
    "Contact BizNexpedia support for profile registration, editorial review, verification, Razorpay payments, refunds, cancellations, or article inquiries.",
  path: "/contact",
});

const SUPPORT_TOPICS_SUMMARY = [
  "General platform enquiries",
  "Profile registration & editing",
  "Profile editorial review",
  "Profile verification",
  "Subscription & billing (INR)",
  "Razorpay online payment issues",
  "Refund & cancellation requests",
  "Article submission & publishing",
  "Technical & account support",
] as const;

export default function ContactPage() {
  const supportEmail = process.env.SUPPORT_EMAIL || "hello@biznexpedia.com";
  const pageJsonLd = buildWebPageJsonLd({
    title: "Contact BizNexpedia Support",
    description:
      "Reach BizNexpedia support for profile registration, editorial review, verification, billing, and assistance.",
    path: "/contact",
    type: "ContactPage",
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Contact Us", path: "/contact" },
  ]);

  return (
    <div className="bg-slate-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(pageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Support &amp; Editorial Desk
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Contact BizNexpedia Support
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Reach our support team for profile registration, editorial moderation, evidence-based verification, Razorpay payments, refund or cancellation requests, and technical assistance.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-3 lg:px-8">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardContent className="space-y-2.5 p-5">
              <Mail className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Official Support Desk</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Platform: <strong className="text-navy-900">BizNexpedia</strong>
                <br />
                Email:{" "}
                <a
                  href={`mailto:${supportEmail}`}
                  className="font-semibold text-royal-600 hover:underline"
                >
                  {supportEmail}
                </a>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2.5 p-5">
              <Clock className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Support Hours (IST)</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Monday – Saturday, 10:00 AM – 6:30 PM IST (Asia/Kolkata). Urgent Razorpay billing, duplicate debit, or security queries are prioritized.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2.5 p-5">
              <FileText className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Support Categories</h2>
              <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600">
                {SUPPORT_TOPICS_SUMMARY.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2.5 p-5">
              <ShieldCheck className="h-5 w-5 text-gold-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Security &amp; Policies</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Never send passwords, OTPs, full card numbers, CVVs, or verification IDs here. Use the{" "}
                <Link href="/dashboard/verification" className="font-semibold text-royal-600 hover:underline">
                  Verification Portal
                </Link>{" "}
                for restricted evidence. Review{" "}
                <Link href="/refund-policy" className="font-semibold text-royal-600 hover:underline">
                  Refund Policy
                </Link>{" "}
                and{" "}
                <Link href="/cancellation-policy" className="font-semibold text-royal-600 hover:underline">
                  Cancellation Policy
                </Link>
                .
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="border-slate-200 bg-white lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-serif text-xl text-navy-900">
              Submit a Support or Billing Request
            </CardTitle>
            <CardDescription>
              Include your registered email, BizNexpedia ID (if any), and Razorpay order or payment reference for faster assistance.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ContactSupportForm />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
