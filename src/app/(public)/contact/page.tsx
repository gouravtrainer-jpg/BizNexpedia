import Link from "next/link";
import { Clock, Mail, ShieldCheck } from "lucide-react";
import { ContactSupportForm } from "@/components/public/contact-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Contact & Editorial Support",
  description:
    "Contact the BizNexpedia editorial, verification, and billing support team in India.",
};

export default function ContactPage() {
  return (
    <div className="bg-slate-50">
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Support &amp; Editorial Desk
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            Contact BizNexpedia Support
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Reach our team for profile editorial review questions, verification requests, Razorpay INR billing assistance, or factual corrections.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-3 lg:px-8">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardContent className="space-y-3 p-5">
              <Mail className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Direct Support</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Editorial &amp; contributor queries:{" "}
                <a
                  href={`mailto:${process.env.SUPPORT_EMAIL || "hello@biznexpedia.com"}`}
                  className="font-semibold text-royal-600 hover:underline"
                >
                  {process.env.SUPPORT_EMAIL || "hello@biznexpedia.com"}
                </a>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <Clock className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Support Hours (IST)</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Monday – Saturday, 10:00 AM – 6:30 PM IST (Asia/Kolkata). Urgent billing or security issues are prioritized.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <ShieldCheck className="h-5 w-5 text-gold-600" />
              <h2 className="font-serif text-base font-bold text-navy-900">Verification &amp; Policies</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Never attach confidential government IDs here; use the encrypted{" "}
                <Link href="/dashboard/verification" className="font-semibold text-royal-600 hover:underline">
                  Verification Portal
                </Link>{" "}
                after signing in.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="border-slate-200 bg-white lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-serif text-xl text-navy-900">
              Submit a Request
            </CardTitle>
            <CardDescription>
              Include your BizNexpedia ID or payment order reference if your question relates to a specific profile or invoice.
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
