import type { Metadata } from "next";
import Link from "next/link";
import {
  UserCheck,
  Building2,
  Award,
  Landmark,
  GraduationCap,
  MapPin,
  ShieldCheck,
  FileEdit,
  SearchCheck,
  Globe2,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Stethoscope,
} from "lucide-react";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import { getHomepageDiscoveryData } from "@/lib/data/public-profiles";
import { MAJOR_INDIAN_CITIES } from "@/lib/india/constants";
import { GlobalSearchBar } from "@/components/public/global-search-bar";
import { PublicProfileCard } from "@/components/public/profile-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildAbsoluteUrl,
  buildWebPageJsonLd,
  buildWebsiteJsonLd,
  serializeJsonLd,
  SITE_DEFAULT_DESCRIPTION,
  SITE_NAME,
  SITE_TAGLINE,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: `${SITE_NAME} — ${SITE_TAGLINE}`,
  },
  description: SITE_DEFAULT_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DEFAULT_DESCRIPTION,
    url: "/",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DEFAULT_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  UserCheck,
  Building2,
  Award,
  Landmark,
  GraduationCap,
  Stethoscope,
};

export default async function HomePage() {
  const discovery = await getHomepageDiscoveryData();

  const hasAnyProfiles =
    discovery.featured.length > 0 ||
    discovery.recent.length > 0 ||
    discovery.popular.length > 0;

  const websiteJsonLd = buildWebsiteJsonLd();
  const homePageJsonLd = buildWebPageJsonLd({
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DEFAULT_DESCRIPTION,
    path: "/",
    type: "CollectionPage",
  });
  const categoriesItemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "BizNexpedia Directory Categories",
    itemListElement: DEFAULT_CATEGORIES.map((cat, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: cat.name,
      url: buildAbsoluteUrl(`/categories/${cat.slug}`),
    })),
  };

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(homePageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(categoriesItemListJsonLd) }}
      />
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-navy-800 py-12 text-white sm:py-16">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(29,78,216,0.28),transparent_55%)]" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            India&apos;s Professional Knowledge Encyclopedia
          </Badge>
          <h1 className="max-w-4xl font-serif text-3xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Knowledge. Discovery.{" "}
            <span className="text-gold-300">Professional Identity.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Explore editorially reviewed profiles of India&apos;s leaders, enterprises,
            homegrown brands, civic organisations, and institutions — structured with
            permanent BizNexpedia IDs and independent verification.
          </p>

          <div className="mt-7 flex w-full justify-center">
            <GlobalSearchBar />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-5 text-xs text-slate-300 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-gold-400" />
              Editorial Review Before Publication
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-gold-400" />
              Optional Independent Verification
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Globe2 className="h-4 w-4 text-gold-400" />
              India-First Coverage, Globally Discoverable
            </span>
          </div>
        </div>
      </section>

      {/* Explore Categories (Compact 4x2 Grid so Featured Profiles sit cleanly in view) */}
      <section className="border-b border-slate-200 bg-slate-50 py-7 sm:py-9">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-royal-600">
                Structured Knowledge Taxonomy
              </p>
              <h2 className="mt-0.5 font-serif text-xl font-bold text-navy-900 sm:text-2xl">
                Explore BizNexpedia Categories
              </h2>
            </div>
            <Link
              href="/explore"
              className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:text-royal-700 sm:text-sm"
            >
              Browse full directory <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            {DEFAULT_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.icon] ?? Building2;
              const theme = getCategoryVisualTheme(cat.slug);
              const count = discovery.categoryCounts[cat.slug] ?? 0;
              return (
                <Link key={cat.slug} href={`/categories/${cat.slug}`} className="group min-w-0">
                  <Card className="h-full overflow-hidden rounded-xl border-slate-200/90 bg-white shadow-xs transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-royal-300 group-hover:shadow-sm">
                    <div className={`h-0.5 w-full bg-gradient-to-r ${theme.accentBarClasses}`} />
                    <CardContent className="flex h-full flex-col justify-between gap-2 p-3 sm:p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${theme.iconBgClasses}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <h3 className="line-clamp-2 font-serif text-xs font-bold leading-snug text-navy-900 group-hover:text-royal-600 sm:text-sm">
                            {cat.name}
                          </h3>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:text-[11px]">
                          {count}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <p className="min-w-0 flex-1 truncate text-[11px] text-slate-500">
                          {cat.description}
                        </p>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-royal-600 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured, Recent, Popular & Business/Brand Highlights */}
      <section className="py-10 sm:py-12">
        <div className="mx-auto max-w-7xl space-y-14 px-4 sm:px-6 lg:px-8">
          {!hasAnyProfiles ? (
            <Card className="border-dashed border-slate-300 bg-slate-50/70">
              <CardContent className="flex flex-col items-center px-6 py-12 text-center">
                <Sparkles className="h-10 w-10 text-gold-500" />
                <h3 className="mt-4 font-serif text-xl font-bold text-navy-900">
                  Encyclopedia Publication Queue Ready
                </h3>
                <p className="mt-2 max-w-xl text-sm text-slate-600">
                  Published profiles appear here automatically once contributors submit entries
                  and BizNexpedia editors approve and publish them. Start by registering a
                  contributor account or exploring our five categories.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button asChild variant="royal">
                    <Link href="/auth/register">Submit First Profile</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/explore">Open Search Explorer</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              {discovery.featured.length > 0 && (
                <div>
                  <div className="mb-6 flex items-end justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-gold-600">
                        Editor&apos;s Selection
                      </p>
                      <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">
                        Featured Profiles
                      </h2>
                    </div>
                    <Link href="/explore" className="text-sm font-semibold text-royal-600 hover:underline">
                      View all
                    </Link>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {discovery.featured.map((profile) => (
                      <PublicProfileCard key={profile.id} profile={profile} />
                    ))}
                  </div>
                </div>
              )}

              {discovery.featuredBusinessesAndBrands.length > 0 && (
                <div>
                  <div className="mb-6 flex items-end justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                        Commerce & Enterprise
                      </p>
                      <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">
                        Featured Businesses & Brands
                      </h2>
                    </div>
                    <Link
                      href="/categories/business"
                      className="text-sm font-semibold text-royal-600 hover:underline"
                    >
                      Explore businesses
                    </Link>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {discovery.featuredBusinessesAndBrands.map((profile) => (
                      <PublicProfileCard key={profile.id} profile={profile} />
                    ))}
                  </div>
                </div>
              )}

              {discovery.recent.length > 0 && (
                <div>
                  <div className="mb-6 flex items-end justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                        Latest Additions
                      </p>
                      <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">
                        Recently Published Profiles
                      </h2>
                    </div>
                    <Link href="/explore" className="text-sm font-semibold text-royal-600 hover:underline">
                      Explore latest
                    </Link>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {discovery.recent.map((profile) => (
                      <PublicProfileCard key={profile.id} profile={profile} />
                    ))}
                  </div>
                </div>
              )}

              {discovery.popular.length > 0 && (
                <div>
                  <div className="mb-6 flex items-end justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                        Most Discovered
                      </p>
                      <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">
                        Popular Profiles
                      </h2>
                    </div>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {discovery.popular.map((profile) => (
                      <PublicProfileCard key={profile.id} profile={profile} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Discover by Location (India) */}
      <section className="border-y border-slate-200 bg-slate-50 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
              Pan-India Discovery
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900 sm:text-3xl">
              Discover by City & State
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Explore regional enterprises, institutions, and leaders across India&apos;s
              major commercial and knowledge hubs.
            </p>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {MAJOR_INDIAN_CITIES.map((loc) => (
              <Link
                key={loc.city}
                href={`/explore?city=${encodeURIComponent(loc.city)}`}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-left transition hover:border-royal-300 hover:shadow-sm"
              >
                <MapPin className="h-4 w-4 shrink-0 text-royal-600" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-900">{loc.city}</p>
                  <p className="truncate text-xs text-slate-500">{loc.state}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* How BizNexpedia Works + Benefits */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                Trusted Editorial Lifecycle
              </p>
              <h2 className="mt-1 font-serif text-3xl font-bold text-navy-900">
                How BizNexpedia Works
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Unlike unmoderated link directories, every BizNexpedia profile goes
                through structured submission, revision tracking, and editorial approval
                before public publication.
              </p>

              <div className="mt-8 space-y-5">
                {[
                  {
                    icon: FileEdit,
                    title: "1. Create & Draft Structured Profiles",
                    desc: "Choose from Individual, Business, Brand, Organisation, or Institution templates with autosave and permanent BizNexpedia ID assignment.",
                  },
                  {
                    icon: SearchCheck,
                    title: "2. Editorial Review & Revision History",
                    desc: "Editors review accuracy, request targeted corrections when needed, and preserve complete revision history.",
                  },
                  {
                    icon: ShieldCheck,
                    title: "3. Independent Verification (Optional)",
                    desc: "Submit private supporting evidence for an independent Verified Profile badge — strictly separated from payment status.",
                  },
                ].map((step) => (
                  <div key={step.title} className="flex gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-gold-400">
                      <step.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-navy-900">{step.title}</h3>
                      <p className="mt-1 text-sm text-slate-600">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Card className="border-navy-100 bg-navy-800 text-white shadow-xl">
              <CardContent className="p-8">
                <Badge variant="gold" className="mb-4">
                  Why Join BizNexpedia
                </Badge>
                <h3 className="font-serif text-2xl font-bold text-white">
                  Build a credible, searchable public record
                </h3>
                <ul className="mt-6 space-y-3.5 text-sm text-slate-200">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
                    <span>Permanent BizNexpedia ID (e.g., BNP-BIZ-2026-001001) and clean SEO URL</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
                    <span>Manage multiple profiles under one Contributor Portal</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
                    <span>Free/exempt plans for Individuals, Organisations & Institutions</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
                    <span>Transparent INR pricing with Razorpay receipts & renewal tracking</span>
                  </li>
                </ul>

                <div className="mt-8 flex flex-wrap gap-3">
                  <Button asChild variant="gold" size="lg">
                    <Link href="/auth/register">Create Contributor Account</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  >
                    <Link href="/about">Read Editorial Standards</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
