import Link from "next/link";
import { ShieldCheck, FileCheck2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = {
  title: "Editorial & Verification Standards",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <h1 className="font-serif text-4xl font-bold text-navy-900">
        Editorial & Verification Standards
      </h1>
      <p className="mt-4 text-base leading-relaxed text-slate-600">
        BizNexpedia is engineered as an encyclopedia-grade knowledge and discovery
        platform for India. Every profile is governed by independent editorial,
        publication, payment, and verification dimensions.
      </p>

      <div className="mt-10 grid gap-6 md:grid-cols-3" id="verification">
        <Card>
          <CardContent className="p-6">
            <FileCheck2 className="h-7 w-7 text-royal-600" />
            <h2 className="mt-3 font-serif text-lg font-semibold text-navy-900">
              Editorial Review
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              No profile is published automatically upon creation or payment. Human
              reviewers inspect clarity, accuracy, and supporting information.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <ShieldCheck className="h-7 w-7 text-gold-600" />
            <h2 className="mt-3 font-serif text-lg font-semibold text-navy-900">
              Independent Verification
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Verification is optional and requires private supporting evidence reviewed
              by authorized administrators. Payment never grants a Verified badge.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <Lock className="h-7 w-7 text-navy-800" />
            <h2 className="mt-3 font-serif text-lg font-semibold text-navy-900">
              Privacy Protection
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Verification documents, internal admin notes, correction notes, and
              payment records are strictly private and never exposed publicly.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="mt-10 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-slate-50 p-6">
        <div className="mr-auto">
          <h2 className="font-serif text-lg font-semibold text-navy-900">
            Explore Platform Plans & Support
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review transparent INR listing fees or contact the editorial & support team.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline">
            <Link href="/pricing">Services & Pricing</Link>
          </Button>
          <Button asChild variant="royal">
            <Link href="/contact">Contact Support</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
