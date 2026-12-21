import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, ExternalLink, Eye } from "lucide-react";
import {
  getPublicAuthorProfileBySlug,
  getPublishedArticlesByAuthorSlug,
} from "@/lib/data/articles";
import { sanitizeSafeHttpUrl } from "@/lib/articles/sanitize";
import { ArticleCard } from "@/components/articles/article-card";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const author = await getPublicAuthorProfileBySlug(slug);
  if (!author) {
    return { title: "Author Not Found" };
  }
  return {
    title: `${author.display_name} — Articles Author`,
    description:
      author.bio ||
      `Read published BizNexpedia knowledge articles authored by ${author.display_name}.`,
    alternates: { canonical: `/articles/author/${author.slug}` },
    openGraph: {
      title: `${author.display_name} — BizNexpedia Author`,
      description: author.bio || `Published insights by ${author.display_name}`,
      type: "profile",
      url: `/articles/author/${author.slug}`,
      images: author.avatar_url ? [{ url: author.avatar_url }] : undefined,
    },
  };
}

export default async function PublicArticleAuthorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? "1") || 1);

  const [author, articlesPage] = await Promise.all([
    getPublicAuthorProfileBySlug(slug),
    getPublishedArticlesByAuthorSlug(slug, page, 9),
  ]);

  if (!author) {
    notFound();
  }

  let authorAccountType: "individual" | "business" = "individual";
  let authorIsPremiumActive = false;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const admin = createAdminClient();
      const { data: authorRow } = await admin
        .from("article_authors")
        .select("user_id")
        .eq("id", author.id)
        .maybeSingle();
      if (authorRow?.user_id) {
        const ent = await getUserAccountEntitlement(authorRow.user_id, { client: admin });
        authorAccountType = ent.accountType;
        authorIsPremiumActive = ent.isPremiumActive;
      }
    } catch {
      authorIsPremiumActive = false;
    }
  }

  const totalPages = Math.max(1, Math.ceil(articlesPage.total / articlesPage.pageSize));

  return (
    <div className="bg-slate-50 pb-16">
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto max-w-7xl">
          <Link
            href="/articles"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Hub
          </Link>
        </div>
      </div>

      <section className="bg-navy-900 py-12 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <MemberAvatar
            src={author.avatar_url}
            name={author.display_name}
            accountType={authorAccountType}
            isPremiumActive={authorIsPremiumActive}
            size="lg"
          />
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="gold">Approved BizNexpedia Author</Badge>
              {author.areas_of_expertise && (
                <span className="text-xs text-slate-300">{author.areas_of_expertise}</span>
              )}
            </div>
            <h1 className="font-serif text-3xl font-bold text-white">{author.display_name}</h1>
            {author.credentials && (
              <p className="text-sm font-medium text-gold-300">{author.credentials}</p>
            )}
            {author.bio && (
              <p className="max-w-3xl text-sm leading-relaxed text-slate-300">{author.bio}</p>
            )}

            <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-gold-400" />
                {author.published_count} published article(s)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-gold-400" />
                {author.total_views.toLocaleString("en-IN")} cumulative reads
              </span>
              {author.portfolio_urls.map((url, idx) => {
                const safe = sanitizeSafeHttpUrl(url);
                if (!safe) return null;
                return (
                  <a
                    key={idx}
                    href={safe}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 text-gold-300 hover:underline"
                  >
                    Portfolio <ExternalLink className="h-3 w-3" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="mb-6 font-serif text-2xl font-bold text-navy-900">
          Published Articles by {author.display_name}
        </h2>

        {articlesPage.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No published articles from this author yet.
          </div>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {articlesPage.items.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                {page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/articles/author/${slug}?page=${page - 1}`}>Previous</Link>
                  </Button>
                )}
                <span className="px-3 text-xs text-slate-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/articles/author/${slug}?page=${page + 1}`}>Next</Link>
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
