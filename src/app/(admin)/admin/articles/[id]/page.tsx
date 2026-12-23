import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  ExternalLink,
  ImageIcon,
  Pencil,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import {
  ADMIN_ARTICLES_SELECT,
  getArticleDisplayAuthor,
  unwrapSingleRelation,
  type AdminArticleRow,
} from "@/lib/articles/admin-articles";
import { calculateReadingTime } from "@/lib/articles/sanitize";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AdminArticleReviewConsole } from "@/components/admin/articles/admin-article-review-console";
import { ArticleReaderView } from "@/components/articles/article-reader-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditorialStatusBadge, PublicationStatusBadge } from "@/components/shared/status-badges";
import { formatIstDateTime } from "@/lib/india/constants";
import type {
  ArticleCategory,
  ArticleMediaRecord,
  ArticleReference,
  ArticleTag,
  PublicArticleDetail,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminArticleReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireEditorialOrAdminUser();

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [{ data: article }, { data: tagRows }, { data: mediaRows }, { data: events }, { data: revisions }] =
    await Promise.all([
      db
        .from("articles")
        .select(ADMIN_ARTICLES_SELECT)
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle(),
      db
        .from("article_tag_relations")
        .select("tag:article_tags(id, slug, name)")
        .eq("article_id", id),
      db
        .from("article_media")
        .select("*")
        .eq("article_id", id)
        .eq("is_deleted", false)
        .order("sort_order"),
      db
        .from("article_events")
        .select("*")
        .eq("article_id", id)
        .order("created_at", { ascending: false }),
      db
        .from("article_revisions")
        .select("id, revision_number, reason, created_at")
        .eq("article_id", id)
        .order("revision_number", { ascending: false }),
    ]);

  if (!article) {
    notFound();
  }

  const typedArticle = article as AdminArticleRow;
  const cat = unwrapSingleRelation(typedArticle.category);
  const subcat = unwrapSingleRelation(typedArticle.subcategory);
  const author = getArticleDisplayAuthor(typedArticle);
  const authorEntitlement = await getUserAccountEntitlement(typedArticle.author_id, {
    client: db,
  });

  const tags = (tagRows ?? [])
    .map((r) => unwrapSingleRelation((r as { tag?: ArticleTag | ArticleTag[] | null }).tag))
    .filter((t): t is ArticleTag => Boolean(t));
  const mediaList = (mediaRows as ArticleMediaRecord[]) ?? [];

  const computedReadingMinutes = calculateReadingTime({
    title: typedArticle.title,
    subtitle: typedArticle.subtitle,
    summary: typedArticle.summary,
    contentHtml: typedArticle.content_html,
  });

  const previewModel: PublicArticleDetail = {
    id: typedArticle.id,
    slug: typedArticle.slug,
    title: typedArticle.title,
    subtitle: typedArticle.subtitle ?? "",
    summary: typedArticle.summary ?? "",
    content_html: typedArticle.content_html ?? "",
    cover_image_url: typedArticle.cover_image_url ?? "",
    category_id: typedArticle.category_id,
    estimated_reading_minutes: computedReadingMinutes,
    is_featured: Boolean(typedArticle.is_featured),
    is_editors_pick: Boolean(typedArticle.is_editors_pick),
    featured_rank: typedArticle.featured_rank,
    published_at: typedArticle.published_at,
    updated_at: typedArticle.updated_at,
    view_count: typedArticle.view_count ?? 0,
    rating_average: Number(typedArticle.rating_average ?? 0),
    rating_count: typedArticle.rating_count ?? 0,
    review_count: typedArticle.review_count ?? 0,
    comment_count: typedArticle.comment_count ?? 0,
    references_json: (typedArticle.references_json ?? []) as ArticleReference[],
    seo_title: typedArticle.seo_title ?? "",
    seo_description: typedArticle.seo_description ?? "",
    category: (cat as Pick<ArticleCategory, "id" | "slug" | "name"> | null) ?? null,
    subcategory: (subcat as Pick<ArticleCategory, "id" | "slug" | "name"> | null) ?? null,
    author: {
      display_name: author.name,
      credentials: author.credentials,
      avatar_url: author.avatarUrl,
      bio: author.bio,
      slug: author.slug || undefined,
    },
    tags,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <Link
            href="/admin/articles"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-royal-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles Management
          </Link>
          <h1 className="font-serif text-2xl font-bold text-navy-900">{typedArticle.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <EditorialStatusBadge status={typedArticle.editorial_status} />
            <PublicationStatusBadge status={typedArticle.publication_status} />
            {typedArticle.is_scheduled &&
              typedArticle.scheduled_for &&
              typedArticle.publication_status !== "published" && (
                <Badge variant="royal" className="gap-1">
                  <CalendarClock className="h-3 w-3" />
                  Scheduled: {formatIstDateTime(typedArticle.scheduled_for)}
                </Badge>
              )}
            {typedArticle.is_featured && <Badge variant="gold">Featured</Badge>}
            {typedArticle.is_editors_pick && <Badge variant="royal">Editor&apos;s Pick</Badge>}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/articles/${id}/edit`}>
              <Pencil className="h-3.5 w-3.5" /> Edit Article
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/articles/${id}/preview`}>Full Preview</Link>
          </Button>
          {typedArticle.publication_status === "published" && (
            <Button asChild variant="royal" size="sm">
              <Link href={`/articles/${typedArticle.slug}`} target="_blank">
                View Live <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <AdminArticleReviewConsole
        article={{
          id: typedArticle.id,
          title: typedArticle.title,
          slug: typedArticle.slug,
          editorial_status: typedArticle.editorial_status,
          publication_status: typedArticle.publication_status,
          is_scheduled: typedArticle.is_scheduled,
          scheduled_for: typedArticle.scheduled_for,
          is_featured: typedArticle.is_featured,
          is_editors_pick: typedArticle.is_editors_pick,
          editor_notes: typedArticle.editor_notes,
          rejected_reason: typedArticle.rejected_reason,
        }}
        isEditorialStaff={ctx.isEditorialStaff}
        isAdmin={ctx.isAdmin}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {(typedArticle.editor_notes || typedArticle.rejected_reason) && (
            <Card className="border-amber-200 bg-amber-50/50">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
                  <ShieldAlert className="h-4 w-4" /> Previous Editorial Feedback
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-800">
                {typedArticle.editor_notes && (
                  <div>
                    <p className="font-semibold text-navy-900">Editor Notes:</p>
                    <p className="mt-0.5 whitespace-pre-wrap">{typedArticle.editor_notes}</p>
                  </div>
                )}
                {typedArticle.rejected_reason && (
                  <div>
                    <p className="font-semibold text-red-900">Rejection Reason:</p>
                    <p className="mt-0.5 whitespace-pre-wrap text-red-800">
                      {typedArticle.rejected_reason}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ImageIcon className="h-4 w-4 text-royal-600" />
                Attached Media Gallery ({mediaList.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {mediaList.length === 0 && !typedArticle.cover_image_url ? (
                <p className="text-xs text-slate-500">No images attached to this article.</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {typedArticle.cover_image_url &&
                    !mediaList.some((m) => m.public_url === typedArticle.cover_image_url) && (
                      <div className="overflow-hidden rounded-lg border border-slate-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={typedArticle.cover_image_url}
                          alt={typedArticle.title}
                          className="h-40 w-full object-cover"
                        />
                        <div className="space-y-1 p-2.5 text-xs">
                          <Badge variant="gold">External / Cover URL</Badge>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {typedArticle.cover_image_url}
                          </p>
                        </div>
                      </div>
                    )}
                  {mediaList.map((m) => (
                    <div key={m.id} className="overflow-hidden rounded-lg border border-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={m.public_url}
                        alt={m.alt_text || typedArticle.title}
                        className="h-40 w-full object-cover"
                      />
                      <div className="space-y-1 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={m.media_role === "cover" ? "gold" : "neutral"}>
                            {m.media_role === "cover" ? "Cover" : `Inline #${m.sort_order}`}
                          </Badge>
                          <span className="text-[11px] text-slate-500">
                            {m.mime_type} · {Math.max(1, Math.round(m.file_size_bytes / 1024))} KB
                          </span>
                        </div>
                        {m.alt_text && (
                          <p className="text-slate-700">
                            <span className="font-semibold">Alt:</span> {m.alt_text}
                          </p>
                        )}
                        {m.caption && (
                          <p className="text-slate-600">
                            <span className="font-semibold">Caption:</span> {m.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-slate-100">
              <CardTitle className="text-base">Public Article Preview</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ArticleReaderView
                article={previewModel}
                authorAccountType={authorEntitlement.accountType}
                authorIsPremiumActive={authorEntitlement.isPremiumActive}
                isPreview
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-royal-600" />
                Author Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center gap-3">
                {author.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={author.avatarUrl}
                    alt={author.name}
                    className="h-11 w-11 rounded-full border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-navy-800 font-semibold text-white">
                    {author.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold text-navy-900">{author.name}</p>
                  {author.email && <p className="text-slate-600">{author.email}</p>}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="neutral">{authorEntitlement.planLabel}</Badge>
                {author.isApprovedAuthor ? (
                  <Badge variant="success" className="gap-1">
                    <BadgeCheck className="h-3 w-3" /> Approved Author
                  </Badge>
                ) : (
                  <Badge variant="neutral">Author: {author.authorStatus}</Badge>
                )}
              </div>

              {author.credentials && (
                <p className="text-slate-700">
                  <span className="font-semibold">Credentials:</span> {author.credentials}
                </p>
              )}
              {author.bio && <p className="text-slate-600">{author.bio}</p>}

              <p className="rounded bg-slate-50 p-2 text-[11px] text-slate-500">
                Author approval allows drafting &amp; media uploads. Each article still requires independent editorial approval before publication.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Metadata &amp; SEO</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-500">Slug</p>
                <p className="font-mono text-navy-900">/articles/{typedArticle.slug}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Category</p>
                <p className="text-navy-900">
                  {cat?.name || "Uncategorized"}
                  {subcat?.name ? ` → ${subcat.name}` : ""}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Tags</p>
                {tags.length === 0 ? (
                  <p className="text-slate-500">No tags assigned</p>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {tags.map((t) => (
                      <Badge key={t.id} variant="neutral">
                        #{t.name}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <p className="font-semibold text-slate-500">SEO Title</p>
                <p className="text-navy-900">{typedArticle.seo_title || typedArticle.title}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">SEO Description</p>
                <p className="text-slate-700">
                  {typedArticle.seo_description || typedArticle.summary || "Not provided"}
                </p>
              </div>
              <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                <p>Reading time: {computedReadingMinutes} min</p>
                <p>Created: {formatIstDateTime(typedArticle.created_at, true)}</p>
                <p>Updated: {formatIstDateTime(typedArticle.updated_at, true)}</p>
                {typedArticle.published_at && (
                  <p>Published: {formatIstDateTime(typedArticle.published_at, true)}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Editorial History ({(events ?? []).length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {(events ?? []).length === 0 ? (
                <p className="text-slate-500">No editorial workflow events recorded yet.</p>
              ) : (
                (events ?? []).map((ev) => (
                  <div key={ev.id} className="border-l-2 border-royal-300 pl-3">
                    <p className="font-semibold capitalize text-navy-900">
                      {String(ev.event_type).replace(/_/g, " ")}{" "}
                      <span className="font-normal text-slate-500">({ev.actor_role})</span>
                    </p>
                    {(ev.from_status || ev.to_status) && (
                      <p className="text-[11px] text-slate-600">
                        {ev.from_status || "—"} → {ev.to_status || "—"}
                      </p>
                    )}
                    {ev.note && <p className="mt-0.5 text-slate-700">{ev.note}</p>}
                    <p className="text-[11px] text-slate-400">
                      {formatIstDateTime(ev.created_at, true)}
                    </p>
                  </div>
                ))
              )}

              {(revisions ?? []).length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="font-semibold text-navy-900">
                    Saved Revisions ({revisions?.length ?? 0})
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Latest: Revision #{revisions?.[0]?.revision_number} ({revisions?.[0]?.reason}) —{" "}
                    <Link
                      href={`/admin/articles/${id}/edit`}
                      className="text-royal-600 hover:underline"
                    >
                      manage revisions
                    </Link>
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
