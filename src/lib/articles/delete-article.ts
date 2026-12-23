import type { SupabaseClient } from "@supabase/supabase-js";
import { logAuditEvent } from "@/lib/security/audit";
import type { EditorialStatus, PublicationStatus } from "@/types/database";

export interface DeleteArticleParams {
  db: SupabaseClient;
  articleId: string;
  actorUserId: string;
  actorRole: string;
  isAdmin: boolean;
  ipAddress?: string;
}

export interface DeleteArticleResult {
  ok: boolean;
  status: number;
  error?: string;
  deletedId?: string;
  cleanedMediaCount?: number;
}

export async function deleteArticleSecurely(
  params: DeleteArticleParams
): Promise<DeleteArticleResult> {
  const { db, articleId, actorUserId, actorRole, isAdmin, ipAddress } = params;

  const { data: article } = await db
    .from("articles")
    .select(
      "id, slug, title, author_id, editorial_status, publication_status, cover_image_url, og_image_url, deleted_at"
    )
    .eq("id", articleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!article) {
    return { ok: false, status: 404, error: "Article not found" };
  }

  const typed = article as {
    id: string;
    slug: string;
    title: string;
    author_id: string;
    editorial_status: EditorialStatus;
    publication_status: PublicationStatus;
    cover_image_url?: string | null;
    og_image_url?: string | null;
  };

  const isOwner = typed.author_id === actorUserId;
  if (!isOwner && !isAdmin) {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  // Respect administrative moderation locks: authors cannot bypass suspension holds.
  if (!isAdmin && typed.publication_status === "suspended") {
    return {
      ok: false,
      status: 409,
      error:
        "Suspended articles are under administrative moderation and cannot be deleted by the author.",
    };
  }

  const nowIso = new Date().toISOString();

  // Soft-archive the article: keeps revisions, events, payments, subscriptions, and audit logs intact
  // while immediately excluding the article from public listings, search, sections, and /articles/[slug].
  let archiveQuery = db
    .from("articles")
    .update({
      deleted_at: nowIso,
      publication_status: "archived",
      is_featured: false,
      featured_rank: null,
      is_editors_pick: false,
      cover_image_url: "",
      og_image_url: "",
    })
    .eq("id", articleId)
    .is("deleted_at", null);

  if (!isAdmin) {
    archiveQuery = archiveQuery.eq("author_id", actorUserId);
  }

  const { data: archived, error: archiveErr } = await archiveQuery
    .select("id, publication_status, deleted_at")
    .maybeSingle();

  if (archiveErr || !archived) {
    return {
      ok: false,
      status: 500,
      error: "Unable to delete article right now.",
    };
  }

  // Clean up only article-media images exclusively used by this deleted article
  let cleanedMediaCount = 0;
  try {
    const { data: mediaRows } = await db
      .from("article_media")
      .select("id, storage_bucket, storage_path, public_url")
      .eq("article_id", articleId)
      .eq("is_deleted", false);

    const candidateMedia = (mediaRows ?? []) as Array<{
      id: string;
      storage_bucket?: string;
      storage_path?: string;
      public_url?: string;
    }>;

    if (candidateMedia.length > 0) {
      // Check for shared references across other active articles or article_media records
      let otherActiveArticles: Array<{
        id: string;
        cover_image_url?: string | null;
        og_image_url?: string | null;
        content_html?: string | null;
      }> = [];
      let otherActiveMediaPaths = new Set<string>();

      try {
        const { data: otherArtData } = await db
          .from("articles")
          .select("id, cover_image_url, og_image_url, content_html")
          .eq("author_id", typed.author_id)
          .neq("id", articleId)
          .is("deleted_at", null);
        otherActiveArticles = (otherArtData ?? []) as typeof otherActiveArticles;
      } catch {
        otherActiveArticles = [];
      }

      try {
        const { data: otherMediaData } = await db
          .from("article_media")
          .select("storage_path")
          .eq("uploaded_by", typed.author_id)
          .neq("article_id", articleId)
          .eq("is_deleted", false);
        otherActiveMediaPaths = new Set(
          (otherMediaData ?? [])
            .map((m) => (m as { storage_path?: string }).storage_path ?? "")
            .filter(Boolean)
        );
      } catch {
        otherActiveMediaPaths = new Set<string>();
      }

      const exclusiveStoragePaths: string[] = [];
      const mediaIdsToDelete: string[] = [];

      for (const item of candidateMedia) {
        const bucket = item.storage_bucket || "article-media";
        const storagePath = item.storage_path ?? "";
        const publicUrl = item.public_url ?? "";

        const referencedElsewhere =
          (storagePath && otherActiveMediaPaths.has(storagePath)) ||
          (publicUrl &&
            otherActiveArticles.some(
              (other) =>
                other.cover_image_url === publicUrl ||
                other.og_image_url === publicUrl ||
                (other.content_html ?? "").includes(publicUrl)
            ));

        if (!referencedElsewhere) {
          mediaIdsToDelete.push(item.id);
          if (
            bucket === "article-media" &&
            storagePath.startsWith(`${typed.author_id}/articles/`)
          ) {
            exclusiveStoragePaths.push(storagePath);
          }
        }
      }

      if (exclusiveStoragePaths.length > 0 && typeof db.storage?.from === "function") {
        await db.storage
          .from("article-media")
          .remove(exclusiveStoragePaths)
          .catch(() => null);
        cleanedMediaCount = exclusiveStoragePaths.length;
      }

      if (mediaIdsToDelete.length > 0) {
        await db
          .from("article_media")
          .update({ is_deleted: true })
          .in("id", mediaIdsToDelete);
      }
    }
  } catch {
    // Non-fatal: article is already archived and hidden from public access
  }

  try {
    await db.from("article_events").insert({
      article_id: articleId,
      actor_id: actorUserId,
      actor_role: actorRole,
      event_type: "archived",
      from_status: typed.publication_status,
      to_status: "archived",
      note: isOwner ? "Deleted by article author" : "Archived by administrator",
    });
  } catch {
    // Non-fatal
  }

  await logAuditEvent({
    actorId: actorUserId,
    actorRole,
    action: isAdmin && !isOwner ? "admin.article.deleted" : "author.article.deleted",
    entityType: "article",
    entityId: articleId,
    details: {
      slug: typed.slug,
      title: typed.title,
      previousEditorialStatus: typed.editorial_status,
      previousPublicationStatus: typed.publication_status,
      cleanedMediaCount,
    },
    ipAddress,
  });

  return {
    ok: true,
    status: 200,
    deletedId: articleId,
    cleanedMediaCount,
  };
}
