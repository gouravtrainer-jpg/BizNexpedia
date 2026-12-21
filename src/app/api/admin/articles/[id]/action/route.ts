import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { articleWorkflowActionSchema } from "@/lib/validation/article-schemas";
import {
  canTransitionArticleEditorial,
  canTransitionArticlePublication,
} from "@/lib/workflows/article-status-machine";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import type { EditorialStatus, PublicationStatus } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getActionDb() {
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

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:articles:action:${ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid article ID" }, { status: 400 });
  }

  const parsed = articleWorkflowActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { action, note, isFeatured, isEditorsPick, featuredRank, scheduledFor } = parsed.data;
  const { db, isServiceRole } = await getActionDb();

  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    client: db,
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });

  const { data: article } = await db
    .from("articles")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const isEditorialDecision = ["start_review", "request_changes", "approve", "reject"].includes(action);
  const isPublishDecision = [
    "publish",
    "schedule",
    "unpublish",
    "suspend",
    "archive",
    "restore",
    "toggle_featured",
    "toggle_editors_pick",
  ].includes(action);

  if (action === "submit") {
    if (!ctx.isEditorialStaff && article.author_id !== ctx.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!entitlement.canSubmitArticle) {
      return NextResponse.json(
        {
          error:
            "Individual Free accounts can save article drafts. Upgrade to Individual Premium (₹299/year) or use a Business account to submit articles for editorial review.",
        },
        { status: 403 }
      );
    }
  } else if (isEditorialDecision) {
    if (!ctx.isEditorialStaff) {
      return NextResponse.json(
        { error: "Only Editors or Administrators can review articles." },
        { status: 403 }
      );
    }
  } else if (isPublishDecision) {
    if (!ctx.isAdmin) {
      return NextResponse.json(
        { error: "Only Administrators can publish, unpublish, feature, or archive articles." },
        { status: 403 }
      );
    }
  }

  const currentEditorial = article.editorial_status as EditorialStatus;
  const currentPub = article.publication_status as PublicationStatus;
  const updates: Record<string, unknown> = {};
  let fromStatus: string = currentEditorial;
  let toStatus: string = currentEditorial;

  if (action === "submit") {
    if (!canTransitionArticleEditorial(currentEditorial, "submitted")) {
      return NextResponse.json(
        { error: `Cannot submit article from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    if (!article.title?.trim() || !article.content_html?.trim()) {
      return NextResponse.json(
        { error: "Article title and content are required before submitting." },
        { status: 400 }
      );
    }
    updates.editorial_status = "submitted";
    updates.last_editorial_action =
      currentEditorial === "changes_requested" ? "resubmit" : "submit";
    toStatus = "submitted";
  } else if (action === "start_review") {
    if (!canTransitionArticleEditorial(currentEditorial, "under_review")) {
      return NextResponse.json(
        { error: `Cannot start review from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "under_review";
    updates.last_editorial_action = "start_review";
    toStatus = "under_review";
  } else if (action === "request_changes") {
    if (!note || note.length < 5) {
      return NextResponse.json({ error: "Provide correction feedback for the author." }, { status: 400 });
    }
    if (!canTransitionArticleEditorial(currentEditorial, "changes_requested")) {
      return NextResponse.json(
        { error: `Cannot request changes from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "changes_requested";
    updates.editor_notes = note;
    updates.last_editorial_action = "request_changes";
    toStatus = "changes_requested";
  } else if (action === "approve") {
    if (!canTransitionArticleEditorial(currentEditorial, "approved")) {
      return NextResponse.json(
        { error: `Cannot approve from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "approved";
    updates.rejected_reason = null;
    if (note && note.trim()) {
      updates.editor_notes = note.trim();
    }
    updates.last_editorial_action = "approve";
    toStatus = "approved";
  } else if (action === "reject") {
    if (!note || note.length < 5) {
      return NextResponse.json({ error: "Provide a clear rejection reason." }, { status: 400 });
    }
    if (!canTransitionArticleEditorial(currentEditorial, "rejected")) {
      return NextResponse.json(
        { error: `Cannot reject from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "rejected";
    updates.rejected_reason = note;
    updates.last_editorial_action = "reject";
    toStatus = "rejected";
  } else if (action === "publish") {
    fromStatus = currentPub;
    const check = canTransitionArticlePublication(currentPub, "published", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "published";
    updates.published_at = article.published_at || new Date().toISOString();
    updates.published_by = ctx.userId;
    updates.is_scheduled = false;
    updates.scheduled_for = null;
    toStatus = "published";
  } else if (action === "schedule") {
    fromStatus = currentPub;
    if (currentEditorial !== "approved") {
      return NextResponse.json(
        { error: "Article must be editorially approved before scheduling." },
        { status: 409 }
      );
    }
    if (!scheduledFor || new Date(scheduledFor).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "Provide a valid future scheduled publication timestamp." },
        { status: 400 }
      );
    }
    updates.is_scheduled = true;
    updates.scheduled_for = scheduledFor;
    toStatus = "scheduled";
  } else if (action === "unpublish") {
    fromStatus = currentPub;
    const check = canTransitionArticlePublication(currentPub, "unpublished", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "unpublished";
    updates.is_scheduled = false;
    updates.scheduled_for = null;
    toStatus = "unpublished";
  } else if (action === "suspend") {
    fromStatus = currentPub;
    const check = canTransitionArticlePublication(currentPub, "suspended", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "suspended";
    updates.is_scheduled = false;
    updates.scheduled_for = null;
    toStatus = "suspended";
  } else if (action === "archive") {
    fromStatus = currentPub;
    const check = canTransitionArticlePublication(currentPub, "archived", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "archived";
    updates.deleted_at = new Date().toISOString();
    updates.is_scheduled = false;
    updates.scheduled_for = null;
    toStatus = "archived";
  } else if (action === "restore") {
    fromStatus = currentPub;
    updates.publication_status = "unpublished";
    updates.deleted_at = null;
    toStatus = "unpublished";
  } else if (action === "toggle_featured") {
    updates.is_featured = Boolean(isFeatured);
    updates.featured_rank = featuredRank ?? null;
  } else if (action === "toggle_editors_pick") {
    updates.is_editors_pick = Boolean(isEditorsPick);
  }

  let updQuery = db.from("articles").update(updates).eq("id", id);
  if (action === "submit" && !ctx.isEditorialStaff) {
    updQuery = updQuery
      .eq("author_id", ctx.userId)
      .in("editorial_status", ["draft", "changes_requested"]);
  } else if (
    typeof (updQuery as unknown as { eq?: unknown }).eq === "function" &&
    (action === "submit" || isEditorialDecision)
  ) {
    updQuery = updQuery.eq("editorial_status", currentEditorial);
  } else if (
    typeof (updQuery as unknown as { eq?: unknown }).eq === "function" &&
    isPublishDecision &&
    !["toggle_featured", "toggle_editors_pick"].includes(action)
  ) {
    updQuery = updQuery.eq("publication_status", currentPub);
  }

  const { data: updated, error: updErr } = await updQuery.select("*").single();

  if (updErr || !updated) {
    if (updErr?.code === "PGRST116") {
      return NextResponse.json(
        { error: "Article state changed concurrently and could not be transitioned." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to transition article status." }, { status: 500 });
  }

  const isResubmit = action === "submit" && currentEditorial === "changes_requested";
  if (isServiceRole) {
    await db.from("article_events").insert({
      article_id: id,
      actor_id: ctx.userId,
      actor_role: ctx.isSuperAdmin
        ? "super_admin"
        : ctx.isAdmin
        ? "admin"
        : ctx.isEditorialStaff
        ? "editor"
        : "approved_author",
      event_type: isResubmit ? "resubmit" : action,
      from_status: fromStatus,
      to_status: toStatus,
      note: note ?? "",
    });
  }

  // Dispatch workflow notifications to author / admins without throwing on failure
  try {
    const authorId = article.author_id as string | undefined;
    if (authorId && ["submit", "start_review", "request_changes", "approve", "reject", "publish", "unpublish", "schedule"].includes(action)) {
      const notifActionUrl =
        action === "publish"
          ? `/articles/${updated.slug}`
          : ["request_changes", "reject", "approve", "submit"].includes(action)
          ? `/dashboard/articles/${id}/edit`
          : `/dashboard/articles`;
      const titles: Record<string, string> = {
        submit: isResubmit ? "Article Resubmitted for Review" : "Article Submitted for Review",
        start_review: "Article Under Editorial Review",
        request_changes: "Corrections Requested on Article",
        approve: "Article Approved",
        reject: "Article Submission Declined",
        publish: "Article Published Live",
        unpublish: "Article Unpublished",
        schedule: "Article Scheduled for Publication",
      };
      const msgs: Record<string, string> = {
        submit: `"${updated.title}" has been ${isResubmit ? "resubmitted" : "submitted"} to the BizNexpedia editorial desk.`,
        start_review: `An editor has started reviewing "${updated.title}".`,
        request_changes: `Editorial feedback for "${updated.title}": ${note ?? "Please review notes in dashboard."}`,
        approve: note?.trim()
          ? `"${updated.title}" passed editorial review (${note.trim()}) and is ready for publication.`
          : `"${updated.title}" passed editorial review and is ready for publication.`,
        reject: `Submission "${updated.title}" was declined: ${note ?? ""}`,
        publish: `Your article "${updated.title}" is now live on BizNexpedia.`,
        unpublish: note?.trim()
          ? `Your article "${updated.title}" was unpublished by editorial administration: ${note.trim()}`
          : `Your article "${updated.title}" was unpublished by editorial administration.`,
        schedule: `"${updated.title}" is scheduled for automatic publication.`,
      };
      await dispatchNotification({
        userId: authorId,
        type: isResubmit ? "article_resubmitted" : `article_${action}`,
        title: titles[action] ?? "Article Updated",
        message: msgs[action] ?? `"${updated.title}" status changed.`,
        actionUrl: notifActionUrl,
      });
    }

    if (action === "submit" && isServiceRole) {
      const { data: adminRoles } = await db
        .from("user_roles")
        .select("user_id")
        .in("role", ["admin", "super_admin"])
        .limit(5);
      for (const r of adminRoles ?? []) {
        if (r.user_id && r.user_id !== ctx.userId) {
          await dispatchNotification({
            userId: r.user_id,
            type: isResubmit ? "admin_article_resubmitted" : "admin_article_submitted",
            title: isResubmit ? "Author Resubmitted Article" : "New Article Submitted",
            message: `"${updated.title}" is waiting in the editorial review queue.`,
            actionUrl: `/admin/articles/${id}`,
          });
        }
      }
    }
  } catch (notifErr) {
    console.error("[POST /api/admin/articles/[id]/action] Non-fatal notification error:", notifErr);
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.roles[0] ?? "admin",
    action: `article.${action}`,
    entityType: "article",
    entityId: id,
    details: {
      articleId: id,
      actorId: ctx.userId,
      action,
      previousStatus: fromStatus,
      newStatus: toStatus,
      fromStatus,
      toStatus,
      reason: note ?? null,
      note: note ?? null,
      scheduledFor: scheduledFor ?? null,
      timestamp: new Date().toISOString(),
    },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ article: updated });
}
