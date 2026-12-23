import Link from "next/link";
import { BookOpen, Clock, Eye, MessageSquare, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { calculateReadingTime } from "@/lib/articles/sanitize";
import type { PublicArticleSummary } from "@/types/database";

export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  const readingMinutes =
    article.estimated_reading_minutes > 0
      ? article.estimated_reading_minutes
      : calculateReadingTime({
          title: article.title,
          subtitle: article.subtitle,
          summary: article.summary,
        });
  const pubDate = article.published_at
    ? new Date(article.published_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "Editorial Entry";

  return (
    <Card className="group flex h-full flex-col overflow-hidden border-slate-200 bg-white transition-all hover:-translate-y-0.5 hover:border-royal-300 hover:shadow-md">
      <Link href={`/articles/${article.slug}`} className="block">
        <div className="relative h-44 w-full overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-royal-900">
          {article.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={article.cover_image_url}
              alt={article.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-gold-300/70">
              <BookOpen className="h-10 w-10" />
            </div>
          )}
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {article.category && (
              <Badge variant="royal" className="shadow-sm">
                {article.category.name}
              </Badge>
            )}
            {article.is_featured && (
              <Badge variant="gold" className="shadow-sm">
                Featured
              </Badge>
            )}
          </div>
        </div>
      </Link>

      <CardContent className="flex flex-1 flex-col justify-between p-5">
        <div>
          <Link href={`/articles/${article.slug}`}>
            <h3 className="line-clamp-2 font-serif text-lg font-bold text-navy-900 group-hover:text-royal-700">
              {article.title}
            </h3>
          </Link>
          {article.summary && (
            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
              {article.summary}
            </p>
          )}
        </div>

        <div className="mt-5 space-y-3 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-navy-800">
              <MemberAvatar
                src={article.author?.avatar_url}
                name={article.author?.display_name || "BizNexpedia Editorial"}
                size="xs"
              />
              <span className="truncate">
                {article.author?.display_name || "BizNexpedia Editorial"}
              </span>
            </span>
            <span className="shrink-0">{pubDate}</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-royal-600" />
                {readingMinutes} min
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5 text-slate-400" />
                {article.view_count}
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                {article.comment_count}
              </span>
            </div>

            {article.rating_count > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-navy-800">
                <Star className="h-3.5 w-3.5 fill-gold-400 text-gold-500" />
                {article.rating_average.toFixed(1)} ({article.rating_count})
              </span>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
