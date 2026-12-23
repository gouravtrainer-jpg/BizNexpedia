import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext, requireAdminApi } from "@/lib/auth/rbac";
import { ADMIN_ARTICLES_SELECT } from "@/lib/articles/admin-articles";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { articleUpsertSchema } from "@/lib/validation/article-schemas";
import {
  calculateReadingTime,
  sanitizeArticleHtml,
  stripHtmlToPlainText,
} from "@/lib/articles/sanitize";
import { slugifyArticleTitle } from "@/lib/workflows/article-status-machine";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getArticleDb() {
  try {
    return { db: createAdminClient(), isServiceRole: true };
  } catch {
    return { db: await createClient(), isServiceRole: false };
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { db } = await getArticleDb();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    client: db,
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });
  if (!entitlement.canCreateArticleDraft) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }
  const { data: article } = await db
    .from("articles")
    .select(ADMIN_ARTICLES_SELECT)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  if (!ctx.isEditorialStaff && article.author_id !== ctx.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [{ data: tagRels }, { data: mediaRows }, { data: revisions }, { data: events }] = await Promise.all([
    db.from("article_tag_relations").select("tag_id").eq("article_id", id),
    db
      .from("article_media")
      .select("*")
      .eq("article_id", id)
      .eq("is_deleted", false)
      .order("sort_order"),
    db
      .from("article_revisions")
      .select("id, revision_number, reason, created_at")
      .eq("article_id", id)
      .order("revision_number", { ascending: false }),
    db
      .from("article_events")
      .select("*")
      .eq("article_id", id)
      .order("created_at", { ascending: false }),
  ]);

  return NextResponse.json({
    article,
    tagIds: (tagRels ?? []).map((r) => r.tag_id),
    media: mediaRows ?? [],
    revisions: revisions ?? [],
    events: events ?? [],
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { db, isServiceRole } = await getArticleDb();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    client: db,
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });
  if (!entitlement.canCreateArticleDraft) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:articles:update:${ctx.userId}:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }
  const { data: existing } = await db
    .from("articles")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  if (!ctx.isEditorialStaff) {
    if (existing.author_id !== ctx.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!["draft", "changes_requested"].includes(existing.editorial_status)) {
      return NextResponse.json(
        { error: `Cannot edit article while editorial status is '${existing.editorial_status}'.` },
        { status: 409 }
      );
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = articleUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const cleanHtml = sanitizeArticleHtml(input.contentHtml);
  const summaryText =
    input.summary.trim() ||
    stripHtmlToPlainText(cleanHtml).slice(0, 220) ||
    input.subtitle.trim();
  const readingMinutes = calculateReadingTime({
    title: input.title,
    subtitle: input.subtitle,
    summary: summaryText,
    contentHtml: cleanHtml,
  });

  const updateFields: Record<string, unknown> = {
    title: input.title,
    subtitle: input.subtitle ?? "",
    summary: summaryText,
    content_html: cleanHtml,
    cover_image_url: input.coverImageUrl ?? "",
    ...(input.ogImageUrl !== undefined ? { og_image_url: input.ogImageUrl } : {}),
    category_id: input.categoryId ?? null,
    ...(input.subcategoryId !== undefined ? { subcategory_id: input.subcategoryId ?? null } : {}),
    references_json: input.references ?? [],
    estimated_reading_minutes: readingMinutes,
    seo_title: input.seoTitle || input.title,
    seo_description: input.seoDescription || summaryText.slice(0, 155),
  };

  if (input.slug && input.slug.trim()) {
    updateFields.slug = slugifyArticleTitle(input.slug);
  }
  if (ctx.isEditorialStaff) {
    updateFields.editor_notes = input.editorNotes ?? "";
  }

  let updateQuery = db
    .from("articles")
    .update(updateFields)
    .eq("id", id)
    .is("deleted_at", null);

  if (!ctx.isEditorialStaff) {
    updateQuery = updateQuery
      .eq("author_id", ctx.userId)
      .in("editorial_status", ["draft", "changes_requested"]);
  }

  const { data: updated, error: updErr } = await updateQuery.select("*").maybeSingle();
  if (updErr) {
    console.error("[PATCH /api/admin/articles/[id]] Article update failed:", updErr);
    return NextResponse.json({ error: "Failed to update article" }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Article state changed concurrently and cannot be edited." },
      { status: 409 }
    );
  }

  await db.from("article_tag_relations").delete().eq("article_id", id);
  if (input.tagIds.length > 0) {
    await db.from("article_tag_relations").insert(
      input.tagIds.map((tagId) => ({
        article_id: id,
        tag_id: tagId,
      }))
    );
  }

  if (isServiceRole && (existing.content_html !== cleanHtml || existing.title !== input.title)) {
    const { data: maxRevRow } = await db
      .from("article_revisions")
      .select("revision_number")
      .eq("article_id", id)
      .order("revision_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextRev = Number(maxRevRow?.revision_number ?? 0) + 1;
    await db.from("article_revisions").insert({
      article_id: id,
      revision_number: nextRev,
      reason: "edited",
      created_by: ctx.userId,
      snapshot_json: {
        title: updated.title,
        subtitle: updated.subtitle,
        summary: updated.summary,
        content_html: updated.content_html,
        references_json: updated.references_json,
      },
    });
  }

  // Ensure any unattached or attached media IDs referenced by this draft stay bound to updated.id
  let syncedMedia: unknown[] | undefined;
  if (isServiceRole) {
    try {
      const requestedIds = input.mediaIds ?? [];
      if (requestedIds.length > 0) {
        await db
          .from("article_media")
          .update({ article_id: id })
          .eq("uploaded_by", existing.author_id)
          .is("article_id", null)
          .in("id", requestedIds)
          .eq("is_deleted", false);
      }
      const { data: orphanMedia } = await db
        .from("article_media")
        .select("id, public_url")
        .eq("uploaded_by", existing.author_id)
        .is("article_id", null)
        .eq("is_deleted", false);

      const urlMatchIds = (orphanMedia ?? [])
        .filter(
          (m: { id: string; public_url: string }) =>
            m.public_url === (updated.cover_image_url ?? "") ||
            (updated.content_html ?? "").includes(m.public_url)
        )
        .map((m: { id: string }) => m.id);

      if (urlMatchIds.length > 0) {
        await db
          .from("article_media")
          .update({ article_id: id })
          .in("id", urlMatchIds);
      }

      const { data: articleMediaRows } = await db
        .from("article_media")
        .select("*")
        .eq("article_id", id)
        .eq("is_deleted", false)
        .order("sort_order");
      syncedMedia = articleMediaRows ?? [];
    } catch {
      // Non-fatal in case mock DB omits article_media linking
    }
  }

  return NextResponse.json({
    article: updated,
    ...(syncedMedia !== undefined ? { media: syncedMedia } : {}),
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }

  const { db } = await getArticleDb();
  const { error } = await db
    .from("articles")
    .update({
      publication_status: "archived",
      deleted_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: "Failed to archive article" }, { status: 500 });
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "article.delete_archive",
    entityType: "article",
    entityId: id,
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true });
}
