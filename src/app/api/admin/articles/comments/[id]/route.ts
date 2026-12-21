import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { articleModerationActionSchema } from "@/lib/validation/article-schemas";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getModDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:articles:comment-mod:${auth.ctx.userId}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
  }

  const parsed = articleModerationActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid moderation action" }, { status: 400 });
  }

  const { action, moderationNote } = parsed.data;
  const db = await getModDb();

  const updates =
    action === "delete"
      ? {
          is_deleted: true,
          status: "hidden",
          moderated_by: auth.ctx.userId,
          moderation_note: moderationNote,
        }
      : {
          status: action === "approve" ? "approved" : action === "hide" ? "hidden" : "rejected",
          moderated_by: auth.ctx.userId,
          moderation_note: moderationNote,
        };

  const { data: updated, error } = await db
    .from("article_comments")
    .update(updates)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    return NextResponse.json({ error: "Failed to moderate comment" }, { status: 500 });
  }

  // Mark associated abuse reports as reviewed
  await db
    .from("article_comment_reports")
    .update({ status: "reviewed", reviewed_by: auth.ctx.userId })
    .eq("comment_id", id)
    .eq("status", "open");

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `article.comment.${action}`,
    entityType: "article_comment",
    entityId: id,
    details: { moderationNote },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ comment: updated });
}
