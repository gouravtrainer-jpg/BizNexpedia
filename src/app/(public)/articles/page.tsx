import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Award, BookOpen, Flame, Sparkles, Tag, TrendingUp, Users } from "lucide-react";
import { getArticlesHomepageData, searchPublishedArticles } from "@/lib/data/articles";
import { ArticleSearchBar } from "@/components/articles/article-search-bar";
import { ArticleCard } from "@/components/articles/article-card";
import { NewsletterSignupCard } from "@/components/articles/newsletter-signup-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  buildBreadcrumbJsonLd,
  buildPublicMetadata,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPublicMetadata({
  title: "Articles & Knowledge Hub",
  description:
    "Explore verified insights, industry case studies, leadership profiles, policy research, and brand stories across India on BizNexpedia.",
  path: "/articles",
  keywords: ["BizNexpedia articles", "India business insights", "knowledge journal"],
});

export default async function ArticlesHomePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? "1") || 1);

  const [homeData, directoryPage] = await Promise.all([
    getArticlesHomepageData(),
    searchPublishedArticles({ sort: "recent", page, pageSize: 9 }),
  ]);

  const newsletterEnabled = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  const totalPages = Math.max(1, Math.ceil(directoryPage.total / directoryPage.pageSize));
  const articlesPageJsonLd = buildWebPageJsonLd({
    title: "Articles & Knowledge Hub",
    description:
      "Explore verified insights, industry case studies, leadership profiles, policy research, and brand stories across India on BizNexpedia.",
    path: "/articles",
    type: "CollectionPage",
  });
  const articlesBreadcrumb = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Articles", path: "/articles" },
  ]);

  return (
    <div className="bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articlesPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articlesBreadcrumb) }}
      />
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-navy-800 py-16 text-white sm:py-20">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(29,78,216,0.30),transparent_55%)]" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <Badge variant="gold" className="mb-4 border-gold-400/40 bg-gold-500/15 text-gold-300">
            BizNexpedia Knowledge Journal
          </Badge>
          <h1 className="max-w-4xl font-serif text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Authoritative Articles, Research &{" "}
            <span className="text-gold-300">Industry Intelligence.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-300 sm:text-lg">
            Read editorially curated insights on Indian enterprises, leadership, public policy, brands, and academic institutions — open to everyone, free to read and discuss.
          </p>

          <div className="mt-8 flex w-full justify-center">
            <ArticleSearchBar categories={homeData.categories} dark />
          </div>

          {homeData.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-gold-300">
                <TrendingUp className="h-3.5 w-3.5" /> Trending Topics:
              </span>
              {homeData.tags.slice(0, 8).map((tag) => (
                <Link
                  key={tag.id}
                  href={`/articles/search?tag=${encodeURIComponent(tag.slug)}`}
                  className="rounded-full border border-navy-600 bg-navy-900/60 px-3 py-1 text-slate-200 transition hover:border-gold-400 hover:text-gold-300"
                >
                  #{tag.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Categories Strip */}
      <section className="border-b border-slate-200 bg-slate-50 py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                Browse by Subject
              </p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">
                Article Categories
              </h2>
            </div>
            <Link
              href="/articles/search"
              className="inline-flex items-center gap-1 text-sm font-medium text-royal-600 hover:underline"
            >
              Advanced Search <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {homeData.categories.slice(0, 12).map((cat) => (
              <Link
                key={cat.slug}
                href={`/articles/category/${cat.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-royal-300 hover:shadow-sm"
              >
                <p className="font-serif text-base font-bold text-navy-900">{cat.name}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {cat.description}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured & Curated Sections */}
      <section className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6 lg:px-8">
        {homeData.featured.length > 0 && (
          <div>
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-gold-500" />
                <h2 className="font-serif text-2xl font-bold text-navy-900">
                  Featured Articles
                </h2>
              </div>
              <Link href="/articles/search?sort=featured_first" className="text-sm font-medium text-royal-600 hover:underline">
                View all →
              </Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {homeData.featured.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          </div>
        )}

        {homeData.editorsPicks.length > 0 && (
          <div>
            <div className="mb-6 flex items-center gap-2">
              <Award className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                Editor&apos;s Picks
              </h2>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {homeData.editorsPicks.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          </div>
        )}

        {/* Latest Articles with Pagination */}
        <div>
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                Latest Knowledge Articles
              </h2>
            </div>
            <span className="text-xs text-slate-500">{directoryPage.total} published</span>
          </div>

          {directoryPage.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <p className="font-serif text-lg font-semibold text-navy-900">
                No published articles yet
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Approved and published editorial articles will appear here automatically.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {directoryPage.items.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  {page > 1 && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/articles?page=${page - 1}`}>Previous</Link>
                    </Button>
                  )}
                  <span className="px-3 text-xs font-medium text-slate-600">
                    Page {page} of {totalPages}
                  </span>
                  {page < totalPages && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/articles?page=${page + 1}`}>Next</Link>
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Popular & Recommended */}
        {(homeData.popular.length > 0 || homeData.recommended.length > 0) && (
          <div className="grid gap-10 lg:grid-cols-2">
            {homeData.popular.length > 0 && (
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <Flame className="h-5 w-5 text-gold-600" />
                  <h2 className="font-serif text-xl font-bold text-navy-900">
                    Most-Read Articles
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {homeData.popular.slice(0, 4).map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              </div>
            )}

            {homeData.recommended.length > 0 && (
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <Tag className="h-5 w-5 text-royal-600" />
                  <h2 className="font-serif text-xl font-bold text-navy-900">
                    Top-Rated & Recommended
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {homeData.recommended.slice(0, 4).map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Popular Authors */}
        {homeData.popularAuthors.length > 0 && (
          <div>
            <div className="mb-5 flex items-center gap-2">
              <Users className="h-5 w-5 text-royal-600" />
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                Popular Authors
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {homeData.popularAuthors.map((author) => (
                <Link
                  key={author.id}
                  href={`/articles/author/${author.slug}`}
                  className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-royal-300 hover:shadow-sm"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy-800 font-serif text-base font-bold text-gold-300">
                    {author.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={author.avatar_url} alt={author.display_name} className="h-full w-full object-cover" />
                    ) : (
                      author.display_name.slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-base font-bold text-navy-900">
                      {author.display_name}
                    </p>
                    {author.credentials && (
                      <p className="truncate text-xs text-slate-500">{author.credentials}</p>
                    )}
                    <p className="mt-1.5 text-xs font-medium text-royal-600">
                      {author.published_count} article(s) · {author.total_views.toLocaleString("en-IN")} reads
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {newsletterEnabled && <NewsletterSignupCard />}
      </section>
    </div>
  );
}
