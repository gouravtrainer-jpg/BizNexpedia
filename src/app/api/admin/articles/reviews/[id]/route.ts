import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { articleModerationActionSchema } from "@/lib/validation/article-schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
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
  const rl = await checkRateLimit(`admin:articles:review-mod:${auth.ctx.userId}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid review ID" }, { status: 400 });
  }

  const parsed = articleModerationActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid moderation action" }, { status: 400 });
  }

  const { action, moderationNote } = parsed.data;
  const db = await getModDb();

  if (action === "delete") {
    const { error } = await db.from("article_reviews").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: "Failed to delete review" }, { status: 500 });
    }
  } else {
    const nextStatus = action === "approve" ? "approved" : action === "hide" ? "hidden" : "rejected";
    const { data: revRow, error } = await db
      .from("article_reviews")
      .update({
        status: nextStatus,
        moderated_by: auth.ctx.userId,
        moderation_note: moderationNote,
      })
      .eq("id", id)
      .select("id, user_id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Failed to update review status" }, { status: 500 });
    }

    if (revRow?.user_id) {
      try {
        await dispatchNotification({
          userId: revRow.user_id,
          type: `article_review_${action}`,
          title: "Article Review Moderated",
          message: `Your article review status was updated to "${nextStatus}"${moderationNote ? `: ${moderationNote}` : "."}`,
          actionUrl: "/articles",
        });
      } catch {
        // Non-fatal
      }
    }
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `article.review.${action}`,
    entityType: "article_review",
    entityId: id,
    details: { moderationNote },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true });
}
