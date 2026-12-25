import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { articleCommentReportSchema } from "@/lib/validation/article-schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

async function getReportDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ commentId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Sign in to report comments." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:report:${ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many reports submitted." }, { status: 429 });
  }

  const { commentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commentId)) {
    return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
  }

  const parsed = articleCommentReportSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report details" }, { status: 400 });
  }

  const db = await getReportDb();

  const { data: commentRow } = await db
    .from("article_comments")
    .select("id, user_id, status, is_deleted, article:articles(publication_status, deleted_at)")
    .eq("id", commentId)
    .maybeSingle();

  const articleMeta = commentRow
    ? Array.isArray(commentRow.article)
      ? commentRow.article[0]
      : commentRow.article
    : null;

  if (
    !commentRow ||
    commentRow.is_deleted ||
    commentRow.status !== "approved" ||
    (articleMeta as { publication_status?: string; deleted_at?: string | null } | null)?.publication_status !== "published" ||
    Boolean((articleMeta as { deleted_at?: string | null } | null)?.deleted_at)
  ) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  if (commentRow.user_id === ctx.userId) {
    return NextResponse.json(
      { error: "You cannot report your own comment." },
      { status: 400 }
    );
  }

  const { error } = await db.from("article_comment_reports").insert({
    comment_id: commentId,
    reporter_user_id: ctx.userId,
    reason: parsed.data.reason,
    details: parsed.data.details ?? "",
    status: "open",
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "You have already reported this comment." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to submit report." }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
