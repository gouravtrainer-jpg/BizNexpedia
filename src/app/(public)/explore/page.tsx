import Link from "next/link";
import { Search } from "lucide-react";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { searchPublishedProfiles } from "@/lib/data/public-profiles";
import { INDIA_STATES_AND_UTS } from "@/lib/india/constants";
import { PublicProfileCard } from "@/components/public/profile-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Explore & Search Encyclopedia",
  description:
    "Search published Individuals, Businesses, Brands, Organisations, and Institutions across India by city, state, category, and industry.",
};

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
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || "1") || 1);

  const results = await searchPublishedProfiles({
    q: sp.q,
    category: sp.category,
    city: sp.city,
    state: sp.state,
    industry: sp.industry,
    verifiedOnly: sp.verified === "1",
    page,
    pageSize: 12,
  });

  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));

  function buildPageHref(nextPage: number) {
    const params = new URLSearchParams();
    if (sp.q) params.set("q", sp.q);
    if (sp.category) params.set("category", sp.category);
    if (sp.city) params.set("city", sp.city);
    if (sp.state) params.set("state", sp.state);
    if (sp.industry) params.set("industry", sp.industry);
    if (sp.verified) params.set("verified", sp.verified);
    params.set("page", String(nextPage));
    return `/explore?${params.toString()}`;
  }

  return (
    <div className="bg-slate-50 py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Explore BizNexpedia
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search published knowledge entries across all five categories in India.
          </p>
        </div>

        {/* Multi-facet Filter Form */}
        <Card className="mb-8">
          <CardContent className="p-5">
            <form action="/explore" method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <input
                  type="text"
                  name="q"
                  defaultValue={sp.q ?? ""}
                  placeholder="Name, keyword, or BizNex ID..."
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                />
              </div>

              <select
                name="category"
                defaultValue={sp.category ?? "all"}
                aria-label="Category filter"
                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="all">All Categories</option>
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                name="state"
                defaultValue={sp.state ?? "all"}
                aria-label="State filter"
                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="all">All States / UTs</option>
                {INDIA_STATES_AND_UTS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <input
                type="text"
                name="city"
                defaultValue={sp.city ?? ""}
                placeholder="City (e.g., Mumbai)"
                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
              />

              <div className="flex gap-2">
                <input
                  type="text"
                  name="industry"
                  defaultValue={sp.industry ?? ""}
                  placeholder="Industry, Brand USP, or Specialty"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                />
                <Button type="submit" variant="royal" className="shrink-0">
                  <Search className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex items-center justify-between sm:col-span-2 lg:col-span-6">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    name="verified"
                    value="1"
                    defaultChecked={sp.verified === "1"}
                    className="h-4 w-4 rounded border-slate-300 text-royal-600"
                  />
                  Verified profiles only
                </label>

                <Link href="/explore" className="text-xs font-medium text-royal-600 hover:underline">
                  Reset filters
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="mb-4 flex items-center justify-between text-sm text-slate-600">
          <span>
            Showing <strong>{results.items.length}</strong> of{" "}
            <strong>{results.total}</strong> published profile(s)
          </span>
        </div>

        {results.items.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-12 text-center">
              <p className="font-serif text-lg font-semibold text-navy-900">
                No matching published profiles found
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Try clearing filters or submit a new profile to the encyclopedia.
              </p>
              <Button asChild variant="royal" size="sm" className="mt-4">
                <Link href="/dashboard/profiles/new" prefetch={false}>Submit Profile</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {results.items.map((profile) => (
                <PublicProfileCard key={profile.id} profile={profile} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                {page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildPageHref(page - 1)}>Previous</Link>
                  </Button>
                )}
                <span className="text-sm text-slate-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={buildPageHref(page + 1)}>Next</Link>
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
