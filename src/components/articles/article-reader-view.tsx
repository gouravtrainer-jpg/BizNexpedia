import Link from "next/link";
import { BookOpen, Calendar, Clock, ExternalLink, Eye, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MemberAvatar } from "@/components/shared/member-avatar";
import {
  buildArticleTocAndHtml,
  calculateReadingTime,
  sanitizeArticleHtml,
  sanitizeSafeHttpUrl,
} from "@/lib/articles/sanitize";
import { ArticleShareButtons } from "@/components/articles/article-share-buttons";
import type { AccountType, PublicArticleDetail } from "@/types/database";

export function ArticleReaderView({
  article,
  isPreview = false,
  authorAccountType = "individual",
  authorIsPremiumActive = false,
}: {
  article: PublicArticleDetail;
  isPreview?: boolean;
  authorAccountType?: AccountType;
  authorIsPremiumActive?: boolean;
}) {
  const safeHtml = sanitizeArticleHtml(article.content_html);
  const { html: htmlWithIds, toc } = buildArticleTocAndHtml(safeHtml);
  const readingMinutes = calculateReadingTime({
    title: article.title,
    subtitle: article.subtitle,
    summary: article.summary,
    contentHtml: safeHtml || article.content_html,
  });
  const pubDate = article.published_at
    ? new Date(article.published_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "Draft / Unscheduled";
  const updatedDate = new Date(article.updated_at).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

  return (
    <article className="pb-12">
      {isPreview && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900">
          Editorial Preview — Only editors, admins, and approved authors can view unpublished drafts.
        </div>
      )}

      <header className="bg-navy-900 py-12 text-white sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2">
            {article.category && (
              <Link href={`/articles/category/${article.category.slug}`}>
                <Badge variant="royal">{article.category.name}</Badge>
              </Link>
            )}
            {article.is_featured && <Badge variant="gold">Featured Insight</Badge>}
            <span className="inline-flex items-center gap-1 text-xs text-slate-300">
              <Clock className="h-3.5 w-3.5 text-gold-400" />
              {readingMinutes} min read
            </span>
          </div>

          <h1 className="mt-4 font-serif text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
            {article.title}
          </h1>

          {article.subtitle && (
            <p className="mt-3 text-lg text-slate-300">{article.subtitle}</p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-navy-700 pt-5 text-xs text-slate-300">
            <div className="flex items-center gap-3">
              <MemberAvatar
                src={article.author?.avatar_url}
                name={article.author?.display_name || "BizNexpedia Editorial"}
                accountType={authorAccountType}
                isPremiumActive={authorIsPremiumActive}
                size="md"
              />
              <div>
                {article.author?.slug ? (
                  <Link
                    href={`/articles/author/${article.author.slug}`}
                    className="font-semibold text-white hover:text-gold-300 hover:underline"
                  >
                    {article.author.display_name}
                  </Link>
                ) : (
                  <p className="font-semibold text-white">
                    {article.author?.display_name || "BizNexpedia Editorial"}
                  </p>
                )}
                {article.author?.credentials && (
                  <p className="text-[11px] text-slate-400">{article.author.credentials}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-gold-400" />
                Published {pubDate}
              </span>
              <span>Updated {updatedDate}</span>
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5 text-gold-400" />
                {article.view_count} views
              </span>
              {article.rating_count > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold text-gold-300">
                  <Star className="h-3.5 w-3.5 fill-gold-400 text-gold-400" />
                  {article.rating_average.toFixed(1)} ({article.rating_count})
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 pt-8 sm:px-6 lg:px-8">
        {article.cover_image_url && (
          <div className="mb-8 overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={article.cover_image_url}
              alt={article.title}
              className="max-h-[440px] w-full object-cover"
            />
          </div>
        )}

        {article.summary && (
          <div className="mb-8 rounded-xl border-l-4 border-l-royal-600 bg-slate-50 p-5 text-base font-medium leading-relaxed text-navy-900">
            {article.summary}
          </div>
        )}

        {toc.length >= 2 && (
          <nav
            aria-label="Table of Contents"
            className="mb-8 rounded-xl border border-slate-200 bg-slate-50/70 p-5"
          >
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-royal-600">
              In This Article
            </p>
            <ul className="space-y-1.5 text-sm">
              {toc.map((entry) => (
                <li
                  key={entry.id}
                  className={entry.level === 3 ? "pl-4" : entry.level === 4 ? "pl-8" : ""}
                >
                  <a
                    href={`#${entry.id}`}
                    className="text-navy-800 hover:text-royal-600 hover:underline"
                  >
                    {entry.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {/* Sanitized Rich-Text Article Body */}
        <div
          className="article-prose space-y-5 text-base leading-relaxed text-slate-800 [&_a]:font-medium [&_a]:text-royal-600 [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-gold-400 [&_blockquote]:bg-slate-50 [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-sm [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-xs [&_figcaption]:text-slate-500 [&_figure]:my-6 [&_h2]:mt-8 [&_h2]:scroll-mt-20 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-navy-900 [&_h3]:mt-6 [&_h3]:scroll-mt-20 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-navy-900 [&_h4]:mt-4 [&_h4]:font-semibold [&_h4]:text-navy-900 [&_img]:mx-auto [&_img]:block [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-xl [&_img]:border [&_img]:border-slate-200 [&_li]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_p]:leading-7 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-navy-900 [&_pre]:p-4 [&_pre]:text-sm [&_pre]:text-slate-100 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:p-2.5 [&_td]:text-sm [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:p-2.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1.5"
          dangerouslySetInnerHTML={{ __html: htmlWithIds || "<p>No article body yet.</p>" }}
        />

        {/* Tags & Share */}
        <div className="mt-10 flex flex-col justify-between gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-2">
            {(article.tags ?? []).map((tag) => (
              <Link
                key={tag.id}
                href={`/articles/search?tag=${encodeURIComponent(tag.slug)}`}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-navy-800 hover:border-royal-300 hover:bg-royal-50"
              >
                #{tag.name}
              </Link>
            ))}
          </div>

          <ArticleShareButtons title={article.title} slug={article.slug} />
        </div>

        {/* Author Bio */}
        {article.author?.bio && (
          <Card className="mt-8 border-slate-200 bg-slate-50">
            <CardContent className="flex items-start gap-4 p-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy-800 font-serif text-lg font-bold text-gold-300">
                {article.author.display_name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                  About the Author
                </p>
                <p className="mt-0.5 font-serif text-lg font-bold text-navy-900">
                  {article.author.display_name}
                </p>
                {article.author.credentials && (
                  <p className="text-xs font-medium text-slate-500">
                    {article.author.credentials}
                  </p>
                )}
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {article.author.bio}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* References & External Sources */}
        {article.references_json && article.references_json.length > 0 && (
          <Card className="mt-8 border-slate-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-serif text-lg text-navy-900">
                <BookOpen className="h-4 w-4 text-royal-600" />
                References & External Sources
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
                {article.references_json.map((ref, idx) => {
                  const safeUrl = sanitizeSafeHttpUrl(ref.url);
                  return (
                    <li key={idx}>
                      <span className="font-medium text-navy-900">{ref.title}</span>
                      {ref.publisher && <span className="text-slate-500"> — {ref.publisher}</span>}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-royal-600 hover:underline"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        )}
      </div>
    </article>
  );
}
