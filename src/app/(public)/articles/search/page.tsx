import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  getActiveArticleCategories,
  getArticleTags,
  searchPublishedArticles,
} from "@/lib/data/articles";
import { ArticleCard } from "@/components/articles/article-card";
import { ArticleSearchBar } from "@/components/articles/article-search-bar";
import { Button } from "@/components/ui/button";
import { buildPublicMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPublicMetadata({
  title: "Search Articles",
  description: "Search published articles, research essays, and case studies across BizNexpedia.",
  path: "/articles/search",
  robots: { index: false, follow: true },
});

export default async function ArticleSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; tag?: string; sort?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const sort =
    sp.sort === "popular" || sp.sort === "top_rated" || sp.sort === "featured_first"
      ? sp.sort
      : "recent";

  const [categories, tags, results] = await Promise.all([
    getActiveArticleCategories(),
    getArticleTags(),
    searchPublishedArticles({
      q: sp.q,
      categorySlug: sp.category,
      tagSlug: sp.tag,
      sort,
      page,
      pageSize: 9,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));

  return (
    <div className="bg-slate-50 py-10">
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/articles"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Hub
          </Link>
          <h1 className="mt-2 font-serif text-3xl font-bold text-navy-900">
            Search Knowledge Articles
          </h1>
          <p className="text-sm text-slate-600">
            {results.total} matching published article(s)
            {sp.tag ? ` tagged #${sp.tag}` : ""}
          </p>
        </div>

        <ArticleSearchBar
          categories={categories}
          initialQuery={sp.q ?? ""}
          initialCategory={sp.category ?? "all"}
        />

        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Filter by tag:</span>
            {tags.map((t) => (
              <Link
                key={t.id}
                href={`/articles/search?${new URLSearchParams({
                  ...(sp.q ? { q: sp.q } : {}),
                  ...(sp.category ? { category: sp.category } : {}),
                  tag: t.slug,
                }).toString()}`}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  sp.tag === t.slug
                    ? "bg-navy-800 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                #{t.name}
              </Link>
            ))}
            {sp.tag && (
              <Link
                href={`/articles/search?${new URLSearchParams({
                  ...(sp.q ? { q: sp.q } : {}),
                  ...(sp.category ? { category: sp.category } : {}),
                }).toString()}`}
                className="text-xs font-medium text-royal-600 hover:underline"
              >
                Clear tag
              </Link>
            )}
          </div>
        )}

        {results.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No matching articles found. Try clearing filters or searching broader keywords.
          </div>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {results.items.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                {page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/articles/search?${new URLSearchParams({
                        ...(sp.q ? { q: sp.q } : {}),
                        ...(sp.category ? { category: sp.category } : {}),
                        ...(sp.tag ? { tag: sp.tag } : {}),
                        page: String(page - 1),
                      }).toString()}`}
                    >
                      Previous
                    </Link>
                  </Button>
                )}
                <span className="px-3 text-xs text-slate-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/articles/search?${new URLSearchParams({
                        ...(sp.q ? { q: sp.q } : {}),
                        ...(sp.category ? { category: sp.category } : {}),
                        ...(sp.tag ? { tag: sp.tag } : {}),
                        page: String(page + 1),
                      }).toString()}`}
                    >
                      Next
                    </Link>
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
