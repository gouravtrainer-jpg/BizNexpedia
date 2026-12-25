import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { calculateReadingTime, sanitizeArticleHtml } from "@/lib/articles/sanitize";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const restoreSchema = z.object({
  revisionId: z.string().uuid(),
});

async function getRestoreDb() {
  try {
    return { db: createAdminClient(), isServiceRole: true };
  } catch {
    return { db: await createClient(), isServiceRole: false };
  }
}

export async function POST(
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

  const { db, isServiceRole } = await getRestoreDb();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    client: db,
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });
  if (!entitlement.canCreateArticleDraft) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:articles:restore:${ctx.userId}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }

  const parsed = restoreSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid revisionId is required" }, { status: 400 });
  }

  const [{ data: article }, { data: revision }] = await Promise.all([
    db.from("articles").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    db
      .from("article_revisions")
      .select("*")
      .eq("id", parsed.data.revisionId)
      .eq("article_id", id)
      .maybeSingle(),
  ]);

  if (!article || !revision) {
    return NextResponse.json({ error: "Article revision not found" }, { status: 404 });
  }

  if (!ctx.isEditorialStaff) {
    if (article.author_id !== ctx.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!["draft", "changes_requested"].includes(article.editorial_status)) {
      return NextResponse.json(
        { error: "Revisions can only be restored while article is draft or changes_requested." },
        { status: 409 }
      );
    }
  }

  const snap = (revision.snapshot_json ?? {}) as Record<string, unknown>;
  const restoredTitle = String(snap.title ?? article.title);
  const restoredSubtitle = String(snap.subtitle ?? article.subtitle ?? "");
  const restoredSummary = String(snap.summary ?? article.summary ?? "");
  const restoredHtml = sanitizeArticleHtml(String(snap.content_html ?? article.content_html ?? ""));
  const readingMinutes = calculateReadingTime({
    title: restoredTitle,
    subtitle: restoredSubtitle,
    summary: restoredSummary,
    contentHtml: restoredHtml,
  });

  let updQuery = db
    .from("articles")
    .update({
      title: restoredTitle,
      subtitle: restoredSubtitle,
      summary: restoredSummary,
      content_html: restoredHtml,
      cover_image_url: String(snap.cover_image_url ?? article.cover_image_url ?? ""),
      references_json: Array.isArray(snap.references_json)
        ? snap.references_json
        : article.references_json,
      estimated_reading_minutes: readingMinutes,
    })
    .eq("id", id);

  if (!ctx.isEditorialStaff) {
    updQuery = updQuery
      .eq("author_id", ctx.userId)
      .in("editorial_status", ["draft", "changes_requested"]);
  }

  const { data: updated, error: updErr } = await updQuery.select("*").maybeSingle();
  if (updErr || !updated) {
    return NextResponse.json({ error: "Failed to restore revision" }, { status: 500 });
  }

  if (isServiceRole) {
    const { data: latestRev } = await db
      .from("article_revisions")
      .select("revision_number")
      .eq("article_id", id)
      .order("revision_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    await db.from("article_revisions").insert({
      article_id: id,
      revision_number: Number(latestRev?.revision_number ?? 0) + 1,
      reason: `restore_v${revision.revision_number}`,
      snapshot_json: updated,
      created_by: ctx.userId,
    });

    await db.from("article_events").insert({
      article_id: id,
      actor_id: ctx.userId,
      actor_role: ctx.isEditorialStaff ? "editor" : "approved_author",
      event_type: "revision_restored",
      note: `Restored revision #${revision.revision_number}`,
    });
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.roles[0] ?? "author",
    action: "article.revision.restored",
    entityType: "article",
    entityId: id,
    details: { restoredRevisionNumber: revision.revision_number },
    ipAddress: ip,
  });

  return NextResponse.json({ article: updated });
}
