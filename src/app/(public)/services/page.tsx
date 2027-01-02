import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building2,
  FileCheck2,
  Globe,
  ShieldCheck,
} from "lucide-react";
import { getPlatformPricingOverview } from "@/lib/data/pricing";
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
  title: "Services & Platform Capabilities",
  description:
    "Discover BizNexpedia's encyclopedia profiles, editorial knowledge publishing, independent verification, and Free vs Premium INR accounts.",
  path: "/services",
});

export default async function ServicesPage() {
  const { accountConfig } = await getPlatformPricingOverview();

  const serviceOfferings = [
    {
      title: "Structured Encyclopedia Profiles",
      badge: "Free Base Listing",
      icon: Building2,
      summary:
        "Create structured knowledge profiles for Individuals, Businesses, Brands, Organisations, and Institutions with permanent BNP-* identifiers.",
      href: "/explore",
      cta: "Explore Profiles",
    },
    {
      title: "Editorial Review & Governance",
      badge: "Human Reviewed",
      icon: FileCheck2,
      summary:
        "Every public profile and article passes through human editorial review with transparent status tracking and structured correction notes.",
      href: "/about",
      cta: "Editorial Policy",
    },
    {
      title: "Knowledge Articles & Essays",
      badge: "Editorial Publishing",
      icon: BookOpen,
      summary:
        "Draft knowledge articles as an Individual or Business contributor. Business accounts and Individual Premium members can submit articles for editorial approval.",
      href: "/articles",
      cta: "Read Articles",
    },
    {
      title: "Premium Public Contact Showcase",
      badge: `${formatInrFromPaise(accountConfig.individual_premium_amount_paise)} / ${formatInrFromPaise(accountConfig.business_premium_amount_paise)} yr`,
      icon: Globe,
      summary:
        "Upgrade to display public phone numbers, WhatsApp, Instagram & social links, website URLs, and Google Maps locations alongside expanded media uploads.",
      href: "/pricing",
      cta: "Compare Free & Premium",
    },
    {
      title: "Independent Verification Vault",
      badge: "Merit-Based Review",
      icon: BadgeCheck,
      summary:
        "Submit supporting registration or identity documents through an isolated private storage bucket for optional verification badge review.",
      href: "/dashboard/verification",
      cta: "Verification Portal",
    },
    {
      title: "Security & Privacy Protection",
      badge: "Row-Level Security",
      icon: ShieldCheck,
      summary:
        "Server-side entitlement enforcement keeps Free and expired Premium contact fields hidden on public pages without deleting your saved data.",
      href: "/contact",
      cta: "Contact Support",
    },
  ];

  const pageJsonLd = buildWebPageJsonLd({
    title: "Services & Platform Capabilities",
    description:
      "Discover BizNexpedia's encyclopedia profiles, editorial knowledge publishing, independent verification, and Free vs Premium INR accounts.",
    path: "/services",
    type: "WebPage",
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Services", path: "/services" },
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
      <section className="bg-navy-800 py-14 text-white sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            Platform Services · India First
          </Badge>
          <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-5xl">
            How BizNexpedia Works for Leaders, Enterprises &amp; Authors
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300">
            Explore our knowledge encyclopedia listings, editorial publishing tools, independent verification workflow, and transparent INR plans.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild variant="gold">
              <Link href="/pricing">
                View Free &amp; Premium Plans
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="border-white/30 bg-white/5 text-white hover:bg-white/15"
            >
              <Link href="/auth/register">Create Free Account</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {serviceOfferings.map((svc) => {
            const Icon = svc.icon;
            return (
              <Card key={svc.title} className="flex flex-col border-slate-200 bg-white">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-900 text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge variant="neutral">{svc.badge}</Badge>
                  </div>
                  <CardTitle className="mt-3 font-serif text-xl text-navy-900">
                    {svc.title}
                  </CardTitle>
                  <CardDescription className="text-sm leading-relaxed text-slate-600">
                    {svc.summary}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto pt-2">
                  <Link
                    href={svc.href}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-royal-600 hover:underline"
                  >
                    {svc.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
