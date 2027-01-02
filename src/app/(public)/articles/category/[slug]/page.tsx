import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  getActiveArticleCategories,
  searchPublishedArticles,
} from "@/lib/data/articles";
import { ArticleCard } from "@/components/articles/article-card";
import { ArticleSearchBar } from "@/components/articles/article-search-bar";
import { Button } from "@/components/ui/button";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cats = await getActiveArticleCategories();
  const current = cats.find((c) => c.slug === slug);
  return buildPublicMetadata({
    title: current ? `${current.name} — Articles` : "Article Category",
    description:
      current?.description || "Curated BizNexpedia knowledge articles and insights by topic.",
    path: `/articles/category/${slug}`,
  });
}

export default async function ArticleCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; sort?: string }>;
}) {
  const { slug } = await params;
  const { page: pageParam, sort: sortParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? "1") || 1);
  const sort =
    sortParam === "popular" || sortParam === "top_rated" ? sortParam : "recent";

  const [categories, results] = await Promise.all([
    getActiveArticleCategories(),
    searchPublishedArticles({ categorySlug: slug, sort, page, pageSize: 9 }),
  ]);

  const currentCat = categories.find((c) => c.slug === slug);
  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));
  const categoryJsonLd = buildWebPageJsonLd({
    title: currentCat ? `${currentCat.name} — Articles` : "Article Category",
    description: currentCat?.description || "Curated BizNexpedia articles by topic.",
    path: `/articles/category/${slug}`,
    type: "CollectionPage",
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Articles", path: "/articles" },
    { name: currentCat?.name || slug, path: `/articles/category/${slug}` },
  ]);

  return (
    <div className="bg-slate-50 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(categoryJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/articles"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Articles
          </Link>
          <h1 className="mt-2 font-serif text-3xl font-bold text-navy-900">
            {currentCat?.name || slug}
          </h1>
          {currentCat?.description && (
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              {currentCat.description}
            </p>
          )}
        </div>

        <ArticleSearchBar categories={categories} initialCategory={slug} />

        {results.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No published articles in this category yet.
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
                    <Link href={`/articles/category/${slug}?page=${page - 1}&sort=${sort}`}>
                      Previous
                    </Link>
                  </Button>
                )}
                <span className="px-3 text-xs text-slate-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/articles/category/${slug}?page=${page + 1}&sort=${sort}`}>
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
