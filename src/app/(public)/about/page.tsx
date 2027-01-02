import Link from "next/link";
import {
  BookOpen,
  Building2,
  Compass,
  FileCheck2,
  Landmark,
  Lock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
} from "lucide-react";
import { getPlatformPricingOverview } from "@/lib/data/pricing";
import { formatInrFromPaise } from "@/lib/india/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = buildPublicMetadata({
  title: "About BizNexpedia — Knowledge Discovery & Professional Identity",
  description:
    "Learn about BizNexpedia's mission, editorial and verification standards, profile categories, and Free & Annual Premium INR plans.",
  path: "/about",
});

const PROFILE_CATEGORIES = [
  {
    code: "IND",
    name: "Individuals",
    href: "/categories/individual",
    desc: "Founders, educators, trainers, coaches, speakers, consultants, and domain specialists.",
    icon: Users,
  },
  {
    code: "BIZ",
    name: "Businesses",
    href: "/categories/business",
    desc: "Companies, startups, MSMEs, and commercial enterprises presenting verified operational details.",
    icon: Building2,
  },
  {
    code: "BRD",
    name: "Brands",
    href: "/categories/brand",
    desc: "Consumer and industrial brands showcasing product lines, USP, ownership, milestones, and market reach.",
    icon: Sparkles,
  },
  {
    code: "ORG",
    name: "Organisations",
    href: "/categories/organisation",
    desc: "Associations, foundations, non-profits, and industry bodies contributing public resources.",
    icon: Compass,
  },
  {
    code: "INS",
    name: "Institutions",
    href: "/categories/institution",
    desc: "Colleges, universities, academies, and training institutions publishing institutional profiles.",
    icon: Landmark,
  },
  {
    code: "DOC",
    name: "Doctors & Medical Professionals",
    href: "/categories/doctor",
    desc: "Dedicated medical practitioner profiles with protected registration fields and clinic/hospital practice metadata.",
    icon: Stethoscope,
  },
] as const;

export default async function AboutPage() {
  const { accountConfig } = await getPlatformPricingOverview();
  const indPrice = formatInrFromPaise(accountConfig.individual_premium_amount_paise);
  const bizPrice = formatInrFromPaise(accountConfig.business_premium_amount_paise);
  const validityDays = accountConfig.validity_days;
  const aboutJsonLd = buildWebPageJsonLd({
    title: "About BizNexpedia",
    description:
      "Learn about BizNexpedia's mission, editorial and verification standards, and profile categories across India.",
    path: "/about",
    type: "AboutPage",
  });
  const aboutBreadcrumb = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "About Us", path: "/about" },
  ]);

  return (
    <div className="bg-slate-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(aboutJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(aboutBreadcrumb) }}
      />
      <section className="bg-navy-900 py-14 text-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            About Us
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            About BizNexpedia
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">
            BizNexpedia is an Indian knowledge discovery and professional identity platform designed to help individuals, medical professionals, businesses, brands, organisations, and institutions present structured, editorially reviewed public profiles and articles.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
        {/* Mission & Vision */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="border-slate-200 bg-white">
            <CardContent className="space-y-3 p-6">
              <BookOpen className="h-6 w-6 text-royal-600" />
              <h2 className="font-serif text-xl font-bold text-navy-900">Our Mission</h2>
              <p className="text-sm leading-relaxed text-slate-600">
                To make public professional and organisational discovery reliable, structured, and accessible through editorial review standards, transparent evidence checks, and contributor-authored knowledge articles.
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="space-y-3 p-6">
              <Compass className="h-6 w-6 text-gold-600" />
              <h2 className="font-serif text-xl font-bold text-navy-900">Our Vision</h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Empowering professionals, educators, doctors, and enterprises across India through credible public identity, accountable information governance, and high-signal knowledge sharing.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Governance Pillars */}
        <div id="verification" className="space-y-4">
          <div>
            <h2 className="font-serif text-2xl font-bold text-navy-900">
              Editorial, Verification &amp; Privacy Standards
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Every listing on BizNexpedia is governed by independent editorial, publication, subscription, and verification controls.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-6">
                <FileCheck2 className="h-7 w-7 text-royal-600" />
                <h3 className="mt-3 font-serif text-lg font-semibold text-navy-900">
                  Editorial Review
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  No profile or article is published automatically upon creation or payment. Human reviewers inspect clarity, accuracy, and compliance before publication.
                </p>
              </CardContent>
            </Card>
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-6">
                <ShieldCheck className="h-7 w-7 text-gold-600" />
                <h3 className="mt-3 font-serif text-lg font-semibold text-navy-900">
                  Independent Verification
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Verification badges are optional and issued only after private supporting evidence passes administrative review. Paid plans never buy verification or editorial approval.
                </p>
              </CardContent>
            </Card>
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-6">
                <Lock className="h-7 w-7 text-navy-800" />
                <h3 className="mt-3 font-serif text-lg font-semibold text-navy-900">
                  Privacy Protection
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  Verification files, Doctor medical registration numbers, internal review remarks, and payment records stay private and are never exposed publicly.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Six Profile Categories */}
        <div className="space-y-4">
          <div>
            <h2 className="font-serif text-2xl font-bold text-navy-900">
              Six Supported Profile Categories
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Purpose-built profile forms keep medical practitioners cleanly separate from trainers and educators.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PROFILE_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <Link
                  key={cat.code}
                  href={cat.href}
                  className="group rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-royal-300"
                >
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-royal-600" />
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {cat.code}
                    </Badge>
                  </div>
                  <h3 className="mt-3 font-serif text-base font-bold text-navy-900 group-hover:text-royal-700">
                    {cat.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{cat.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Subscription Model Summary */}
        <Card className="border-slate-200 bg-white">
          <CardContent className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Transparent Free &amp; {validityDays}-Day Annual Premium Model
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Basic profile creation and article drafting are available on Free (₹0) accounts. Optional Annual Premium upgrades in INR (Individual {indPrice}/year · Business {bizPrice}/year, {validityDays}-day validity) unlock public contact visibility, website &amp; map links, additional media uploads, and editorial article submission workflows.
              </p>
              <div className="flex flex-wrap gap-3 pt-1 text-xs">
                <Link href="/refund-policy" className="font-medium text-royal-600 hover:underline">
                  Refund Policy
                </Link>
                <Link href="/cancellation-policy" className="font-medium text-royal-600 hover:underline">
                  Cancellation Policy
                </Link>
                <Link href="/privacy" className="font-medium text-royal-600 hover:underline">
                  Privacy Policy
                </Link>
                <Link href="/terms" className="font-medium text-royal-600 hover:underline">
                  Terms &amp; Conditions
                </Link>
                <Link href="/disclaimer" className="font-medium text-royal-600 hover:underline">
                  Disclaimer
                </Link>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Button asChild variant="outline">
                <Link href="/pricing">Services &amp; Pricing</Link>
              </Button>
              <Button asChild variant="royal">
                <Link href="/contact">Contact Support</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
