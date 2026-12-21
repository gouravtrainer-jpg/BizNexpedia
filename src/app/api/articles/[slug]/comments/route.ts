import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getPublishedArticleBySlug } from "@/lib/data/articles";
import {
  articleCommentCreateSchema,
  articleCommentEditSchema,
} from "@/lib/validation/article-schemas";
import { stripHtmlToPlainText } from "@/lib/articles/sanitize";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

async function getCommentsDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ comments: [] });
  }
  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_public_article_comments", {
    p_article_id: article.id,
    p_limit: 200,
  });

  return NextResponse.json({ comments: data ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Please sign in to post a comment." },
      { status: 401 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:comment:${ctx.userId}:${ip}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Comment rate limit reached. Please wait a minute." },
      { status: 429 }
    );
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Published article not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = articleCommentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cleanBody = stripHtmlToPlainText(parsed.data.body);
  if (cleanBody.length < 2) {
    return NextResponse.json({ error: "Comment must contain readable text." }, { status: 400 });
  }

  const db = await getCommentsDb();

  let parentAuthorId: string | null = null;
  if (parsed.data.parentId) {
    const { data: parentRow } = await db
      .from("article_comments")
      .select("id, article_id, user_id")
      .eq("id", parsed.data.parentId)
      .eq("article_id", article.id)
      .eq("is_deleted", false)
      .maybeSingle();

    if (!parentRow) {
      return NextResponse.json({ error: "Parent comment not found" }, { status: 404 });
    }
    parentAuthorId = (parentRow as { user_id?: string }).user_id ?? null;
  }

  const { data: cfgRow } = await db
    .from("admin_settings")
    .select("setting_value")
    .eq("setting_key", "article_module_config")
    .maybeSingle();

  const modMode =
    (cfgRow?.setting_value as { comment_moderation_mode?: string } | null)
      ?.comment_moderation_mode ?? "immediate";
  const initialStatus = modMode === "pre_moderated" ? "pending" : "approved";

  const { data: created, error } = await db
    .from("article_comments")
    .insert({
      article_id: article.id,
      user_id: ctx.userId,
      parent_id: parsed.data.parentId ?? null,
      body: cleanBody,
      status: initialStatus,
      moderated_by: null,
      is_deleted: false,
    })
    .select("*")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: "Failed to post comment" }, { status: 500 });
  }

  if (parentAuthorId && parentAuthorId !== ctx.userId && initialStatus === "approved") {
    try {
      await dispatchNotification({
        userId: parentAuthorId,
        type: "article_comment_reply",
        title: "New Reply to Your Comment",
        message: `${ctx.profile?.full_name || "A reader"} replied to your comment on "${article.title}".`,
        actionUrl: `/articles/${article.slug}#discussion`,
      });
    } catch {
      // Non-fatal
    }
  }

  return NextResponse.json(
    {
      comment: {
        ...created,
        author_name: ctx.profile?.full_name || "BizNexpedia Reader",
        author_avatar: ctx.profile?.avatar_url ?? null,
      },
      moderationPending: initialStatus === "pending",
    },
    { status: 201 }
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = articleCommentEditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cleanBody = stripHtmlToPlainText(parsed.data.body);
  if (cleanBody.length < 2) {
    return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
  }

  const db = await getCommentsDb();
  const { data: existing } = await db
    .from("article_comments")
    .select("id, user_id, article_id")
    .eq("id", parsed.data.commentId)
    .eq("article_id", article.id)
    .eq("is_deleted", false)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  }

  if (existing.user_id !== ctx.userId && !ctx.isAdmin) {
    return NextResponse.json(
      { error: "You may only edit your own comments." },
      { status: 403 }
    );
  }

  let updateQuery = db
    .from("article_comments")
    .update({
      body: cleanBody,
      edited_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("article_id", article.id);

  if (!ctx.isAdmin) {
    updateQuery = updateQuery.eq("user_id", ctx.userId);
  }

  const { data: updated, error } = await updateQuery.select("*").maybeSingle();
  if (error || !updated) {
    return NextResponse.json({ error: "Failed to update comment" }, { status: 500 });
  }

  return NextResponse.json({ comment: updated });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const commentId = String(searchParams.get("commentId") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commentId)) {
    return NextResponse.json({ error: "Valid commentId is required" }, { status: 400 });
  }

  const { slug } = await params;
  const article = await getPublishedArticleBySlug(slug);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const db = await getCommentsDb();
  const { data: existing } = await db
    .from("article_comments")
    .select("id, user_id")
    .eq("id", commentId)
    .eq("article_id", article.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  }

  if (existing.user_id !== ctx.userId && !ctx.isAdmin) {
    return NextResponse.json(
      { error: "You may only delete your own comments." },
      { status: 403 }
    );
  }

  let deleteQuery = db
    .from("article_comments")
    .update({ is_deleted: true, body: "[deleted]" })
    .eq("id", commentId)
    .eq("article_id", article.id);

  if (!ctx.isAdmin) {
    deleteQuery = deleteQuery.eq("user_id", ctx.userId);
  }

  const { error } = await deleteQuery;
  if (error) {
    return NextResponse.json({ error: "Failed to delete comment" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
