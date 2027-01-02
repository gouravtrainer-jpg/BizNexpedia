import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpDown,
  BadgeCheck,
  Compass,
  MapPin,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import {
  getPublishedCategoryCountsMap,
  searchPublishedProfiles,
} from "@/lib/data/public-profiles";
import { INDIA_STATES_AND_UTS } from "@/lib/india/constants";
import { PublicProfileCard } from "@/components/public/profile-card";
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

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    city?: string;
    state?: string;
    industry?: string;
    verified?: string;
    sort?: string;
    page?: string;
  }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const isParameterized = Boolean(
    sp.q ||
      (sp.category && sp.category !== "all") ||
      sp.city ||
      (sp.state && sp.state !== "all") ||
      sp.industry ||
      sp.verified === "1" ||
      (sp.sort && sp.sort !== "featured_first") ||
      Number(sp.page || "1") > 1
  );

  return buildPublicMetadata({
    title: "Explore & Search Encyclopedia",
    description:
      "Discover verified people, businesses, brands, organisations, institutions, and doctors across India on BizNexpedia.",
    path: "/explore",
    keywords: [
      "explore BizNexpedia",
      "search Indian businesses",
      "verified Indian brands",
      "India professional directory",
    ],
    robots: isParameterized
      ? { index: false, follow: true }
      : { index: true, follow: true },
  });
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    city?: string;
    state?: string;
    industry?: string;
    verified?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || "1") || 1);
  const sortMode: "featured_first" | "recent" | "view_count" =
    sp.sort === "recent" || sp.sort === "view_count" ? sp.sort : "featured_first";
  const activeCategory = sp.category && sp.category !== "all" ? sp.category : "all";

  const [results, categoryCounts] = await Promise.all([
    searchPublishedProfiles({
      q: sp.q,
      category: activeCategory,
      city: sp.city,
      state: sp.state,
      industry: sp.industry,
      verifiedOnly: sp.verified === "1",
      sort: sortMode,
      page,
      pageSize: 12,
    }),
    getPublishedCategoryCountsMap(),
  ]);

  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));
  const totalDirectoryCount = Object.values(categoryCounts).reduce((a, b) => a + b, 0);

  function buildFilterHref(overrides: Record<string, string | undefined>) {
    const params = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      q: sp.q,
      category: activeCategory !== "all" ? activeCategory : undefined,
      city: sp.city,
      state: sp.state && sp.state !== "all" ? sp.state : undefined,
      industry: sp.industry,
      verified: sp.verified === "1" ? "1" : undefined,
      sort: sortMode !== "featured_first" ? sortMode : undefined,
      ...overrides,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v && v !== "all") params.set(k, v);
    }
    const qs = params.toString();
    return qs ? `/explore?${qs}` : "/explore";
  }

  const hasActiveFilters = Boolean(
    sp.q ||
      activeCategory !== "all" ||
      sp.city ||
      (sp.state && sp.state !== "all") ||
      sp.industry ||
      sp.verified === "1" ||
      sortMode !== "featured_first"
  );

  const exploreJsonLd = buildWebPageJsonLd({
    title: "Explore & Search Encyclopedia",
    description:
      "Discover verified people, businesses, brands, organisations, institutions, and doctors across India on BizNexpedia.",
    path: "/explore",
    type: "CollectionPage",
  });
  const exploreBreadcrumb = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Explore Encyclopedia", path: "/explore" },
  ]);

  return (
    <div className="min-h-screen bg-slate-50/90">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(exploreJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(exploreBreadcrumb) }}
      />
      {/* Premium Discovery Hero */}
      <section className="relative overflow-hidden border-b border-navy-800/30 bg-navy-900 py-12 text-white sm:py-16">
        <div className="hero-mesh-bg pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <Badge
              variant="gold"
              className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300"
            >
              <Sparkles className="mr-1 h-3.5 w-3.5" />
              Structured Directory Explorer
            </Badge>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Discover People, Businesses &amp; Professional Brands
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              Search editorially reviewed profiles across Individuals, Businesses, Brands, Organisations, Institutions, and Doctors across India — complete with permanent BizNexpedia IDs and transparent verification.
            </p>
          </div>

          {/* Primary Search Hero Bar */}
          <form
            action="/explore"
            method="GET"
            className="mx-auto mt-7 flex max-w-3xl flex-col gap-2 rounded-2xl border border-white/15 bg-white/95 p-2 shadow-xl backdrop-blur sm:flex-row sm:items-center"
          >
            {activeCategory !== "all" && (
              <input type="hidden" name="category" value={activeCategory} />
            )}
            <div className="flex flex-1 items-center gap-2.5 px-2.5">
              <Search className="h-5 w-5 shrink-0 text-slate-400" />
              <input
                type="text"
                name="q"
                defaultValue={sp.q ?? ""}
                placeholder="Search by name, designation, specialization, or BizNex ID..."
                aria-label="Search profiles by name or designation"
                className="h-11 w-full bg-transparent text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 border-t border-slate-100 pt-2 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0">
              <div className="flex flex-1 items-center gap-1.5 px-2 sm:w-44 sm:flex-none">
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  name="city"
                  defaultValue={sp.city ?? ""}
                  placeholder="City..."
                  aria-label="Filter by city"
                  className="h-10 w-full bg-transparent text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <Button type="submit" variant="royal" className="h-10 shrink-0 rounded-xl px-5">
                Search Directory
              </Button>
            </div>
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Category Navigation Pills with Real Counts */}
        <div aria-label="Category quick filter" className="mb-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={buildFilterHref({ category: undefined, page: undefined })}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeCategory === "all"
                  ? "border-navy-900 bg-navy-900 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:border-royal-300 hover:text-navy-900"
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>All Categories</span>
              {totalDirectoryCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    activeCategory === "all"
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {totalDirectoryCount}
                </span>
              )}
            </Link>

            {DEFAULT_CATEGORIES.map((cat) => {
              const theme = getCategoryVisualTheme(cat.slug);
              const CatIcon = theme.Icon;
              const isSelected = activeCategory === cat.slug;
              const count = categoryCounts[cat.slug] ?? 0;

              return (
                <Link
                  key={cat.slug}
                  href={buildFilterHref({ category: cat.slug, page: undefined })}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all ${
                    isSelected
                      ? theme.activeTabClasses
                      : "border-slate-200 bg-white text-slate-700 hover:border-royal-300 hover:text-navy-900"
                  }`}
                >
                  <CatIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{cat.name}</span>
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Multi-facet Filter & Sorting Bar */}
        <Card className="mb-8 rounded-2xl border-slate-200/90 bg-white shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <form
              action="/explore"
              method="GET"
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12"
            >
              <div className="lg:col-span-3">
                <input
                  type="text"
                  name="q"
                  defaultValue={sp.q ?? ""}
                  placeholder="Name, designation, or ID..."
                  aria-label="Filter keyword"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-royal-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  name="category"
                  defaultValue={activeCategory}
                  aria-label="Category filter"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-royal-500 focus:outline-none"
                >
                  <option value="all">All Categories</option>
                  {DEFAULT_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <input
                  type="text"
                  name="industry"
                  defaultValue={sp.industry ?? ""}
                  placeholder="Industry or specialty"
                  aria-label="Industry or specialty filter"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-royal-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  name="state"
                  defaultValue={sp.state ?? "all"}
                  aria-label="State filter"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-royal-500 focus:outline-none"
                >
                  <option value="all">All States / UTs</option>
                  {INDIA_STATES_AND_UTS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <input
                  type="text"
                  name="city"
                  defaultValue={sp.city ?? ""}
                  placeholder="City (e.g., Pune)"
                  aria-label="City filter"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-royal-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-1">
                <Button type="submit" variant="royal" className="h-10 w-full rounded-lg">
                  <Search className="h-4 w-4 lg:mr-0" />
                  <span className="lg:sr-only">Apply</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:col-span-2 lg:col-span-12">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      name="verified"
                      value="1"
                      defaultChecked={sp.verified === "1"}
                      className="h-4 w-4 rounded border-slate-300 text-royal-600"
                    />
                    <BadgeCheck className="h-3.5 w-3.5 text-gold-600" />
                    Verified profiles only
                  </label>

                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                    <label htmlFor="explore-sort" className="font-medium">
                      Sort:
                    </label>
                    <select
                      id="explore-sort"
                      name="sort"
                      defaultValue={sortMode}
                      className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-navy-900 focus:outline-none"
                    >
                      <option value="featured_first">Featured &amp; Relevant</option>
                      <option value="recent">Newest Listed</option>
                      <option value="view_count">Most Viewed</option>
                    </select>
                  </div>
                </div>

                {hasActiveFilters && (
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:underline"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear all filters
                  </Link>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Results Count */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <span>
            Showing <strong className="text-navy-900">{results.items.length}</strong> of{" "}
            <strong className="text-navy-900">{results.total}</strong> published profile(s)
          </span>
          <span className="text-xs text-slate-500">
            All listings undergo independent editorial review before publication.
          </span>
        </div>

        {results.items.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-slate-300 bg-white">
            <CardContent className="px-6 py-14 text-center">
              <Compass className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 font-serif text-xl font-semibold text-navy-900">
                No matching published profiles found
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
                Try broadening your search terms, switching categories, or clearing active location filters.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {hasActiveFilters && (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/explore">Clear Filters</Link>
                  </Button>
                )}
                <Button asChild variant="royal" size="sm">
                  <Link href="/dashboard/profiles/new" prefetch={false}>
                    Submit Your Profile
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {results.items.map((profile) => (
                <PublicProfileCard key={profile.id} profile={profile} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                {page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildFilterHref({ page: String(page - 1) })}>Previous</Link>
                  </Button>
                )}
                <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildFilterHref({ page: String(page + 1) })}>Next</Link>
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
