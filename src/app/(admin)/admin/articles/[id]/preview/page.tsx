import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  ADMIN_ARTICLES_SELECT,
  getArticleDisplayAuthor,
  unwrapSingleRelation,
  type AdminArticleRow,
} from "@/lib/articles/admin-articles";
import { calculateReadingTime } from "@/lib/articles/sanitize";
import { ArticleReaderView } from "@/components/articles/article-reader-view";
import { Button } from "@/components/ui/button";
import type {
  ArticleCategory,
  ArticleReference,
  ArticleTag,
  PublicArticleDetail,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminArticlePreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireEditorialOrAdminUser();

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const [{ data: article }, { data: tagRows }] = await Promise.all([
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
  ]);

  if (!article) {
    notFound();
  }

  const typedArticle = article as AdminArticleRow;
  const cat = unwrapSingleRelation(typedArticle.category);
  const subcat = unwrapSingleRelation(typedArticle.subcategory);
  const author = getArticleDisplayAuthor(typedArticle);
  const tags = (tagRows ?? [])
    .map((r) => unwrapSingleRelation((r as { tag?: ArticleTag | ArticleTag[] | null }).tag))
    .filter((t): t is ArticleTag => Boolean(t));

  const previewModel: PublicArticleDetail = {
    id: typedArticle.id,
    slug: typedArticle.slug,
    title: typedArticle.title,
    subtitle: typedArticle.subtitle ?? "",
    summary: typedArticle.summary ?? "",
    content_html: typedArticle.content_html ?? "",
    cover_image_url: typedArticle.cover_image_url ?? "",
    category_id: typedArticle.category_id,
    estimated_reading_minutes: calculateReadingTime({
      title: typedArticle.title,
      subtitle: typedArticle.subtitle,
      summary: typedArticle.summary,
      contentHtml: typedArticle.content_html,
    }),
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="royal" size="sm">
          <Link href={`/admin/articles/${id}`}>
            <ShieldCheck className="h-4 w-4" /> Review &amp; Decision Console
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/articles/${id}/edit`}>
            <ArrowLeft className="h-4 w-4" /> Open Article Editor
          </Link>
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <ArticleReaderView article={previewModel} isPreview />
      </div>
    </div>
  );
}
