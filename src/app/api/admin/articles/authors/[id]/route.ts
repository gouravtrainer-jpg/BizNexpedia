import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { adminAuthorActionSchema } from "@/lib/validation/article-schemas";
import { slugifyArticleTitle } from "@/lib/workflows/article-status-machine";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getAuthorAdminDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

/**
 * Manage author applications (`author_applications`) or approved authors (`article_authors`).
 * Param `id` may match either an application ID or an article_author ID.
 */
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
  const rl = await checkRateLimit(`admin:articles:author:${auth.ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid identifier" }, { status: 400 });
  }

  const parsed = adminAuthorActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid author action payload" }, { status: 400 });
  }

  const { action, note } = parsed.data;
  const admin = await getAuthorAdminDb();
  const nowIso = new Date().toISOString();

  // 1. Check author_applications first when action is an application decision
  const { data: appRow } = await admin
    .from("author_applications")
    .select("*, user:user_profiles!author_applications_user_id_fkey(id, email, full_name, avatar_url)")
    .eq("id", id)
    .maybeSingle();

  if (appRow) {
    const usr = Array.isArray(appRow.user) ? appRow.user[0] : appRow.user;
    const targetEmail = (usr as { email?: string } | null)?.email;
    const avatarUrl = (usr as { avatar_url?: string } | null)?.avatar_url ?? "";

    if (action === "approve") {
      const slug = slugifyArticleTitle(appRow.full_name, appRow.user_id.slice(0, 6));
      await admin.from("article_authors").upsert(
        {
          user_id: appRow.user_id,
          slug,
          display_name: appRow.full_name,
          credentials: appRow.areas_of_expertise,
          bio: appRow.short_bio,
          avatar_url: avatarUrl,
          writing_interests: appRow.writing_interests,
          areas_of_expertise: appRow.areas_of_expertise,
          portfolio_urls: appRow.portfolio_links ?? [],
          is_approved_author: true,
          status: "approved",
          approved_by: auth.ctx.userId,
          suspended_reason: null,
          suspended_at: null,
        },
        { onConflict: "user_id" }
      );

      await admin
        .from("author_applications")
        .update({
          status: "approved",
          reviewer_id: auth.ctx.userId,
          reviewer_notes: note,
          reviewed_at: nowIso,
        })
        .eq("id", appRow.id);

      await dispatchNotification({
        userId: appRow.user_id,
        type: "author_approved",
        title: "Author Application Approved",
        message:
          "Congratulations! Your editorial author application was approved. Open Articles Workspace to create drafts.",
        actionUrl: "/dashboard/articles",
        recipientEmail: targetEmail,
      });
    } else if (action === "reject" || action === "request_more_info") {
      if (!note || note.length < 5) {
        return NextResponse.json(
          { error: "Please provide feedback or reason for the applicant." },
          { status: 400 }
        );
      }
      const nextStatus = action === "reject" ? "rejected" : "more_info_required";
      await admin
        .from("author_applications")
        .update({
          status: nextStatus,
          reviewer_id: auth.ctx.userId,
          reviewer_notes: note,
          more_info_request: action === "request_more_info" ? note : "",
          reviewed_at: nowIso,
        })
        .eq("id", appRow.id);

      await dispatchNotification({
        userId: appRow.user_id,
        type: action === "reject" ? "author_rejected" : "author_more_info",
        title:
          action === "reject"
            ? "Author Application Not Approved"
            : "More Info Needed for Author Application",
        message: note,
        actionUrl: "/dashboard/articles",
        recipientEmail: targetEmail,
      });
    } else {
      return NextResponse.json({ error: "Unsupported application action" }, { status: 400 });
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: `article.author_application.${action}`,
      entityType: "author_application",
      entityId: appRow.id,
      details: { userId: appRow.user_id, note },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true });
  }

  // 2. Otherwise act on an existing article_authors record (suspend / restore)
  const { data: authorRow } = await admin
    .from("article_authors")
    .select("*, user:user_profiles!article_authors_user_id_fkey(email)")
    .eq("id", id)
    .maybeSingle();

  if (!authorRow && action === "approve") {
    const { data: targetProfile } = await admin
      .from("user_profiles")
      .select("id, email, full_name, avatar_url")
      .eq("id", id)
      .maybeSingle();

    if (targetProfile) {
      const displayName = targetProfile.full_name || targetProfile.email || "Approved Author";
      const slug = slugifyArticleTitle(displayName, targetProfile.id.slice(0, 6));
      await admin.from("article_authors").upsert(
        {
          user_id: targetProfile.id,
          slug,
          display_name: displayName,
          credentials: "Verified Contributor Author",
          bio: "",
          avatar_url: targetProfile.avatar_url ?? "",
          is_approved_author: true,
          status: "approved",
          approved_by: auth.ctx.userId,
          suspended_reason: null,
          suspended_at: null,
          admin_notes: note || "Approved directly by administrator.",
        },
        { onConflict: "user_id" }
      );

      await dispatchNotification({
        userId: targetProfile.id,
        type: "author_approved",
        title: "Author Privileges Approved",
        message: "Your BizNexpedia author privileges have been approved by administration.",
        actionUrl: "/dashboard/articles",
        recipientEmail: targetProfile.email,
      });

      await logAuditEvent({
        actorId: auth.ctx.userId,
        actorRole: auth.ctx.roles[0] ?? "admin",
        action: "article.author.approve",
        entityType: "article_authors",
        entityId: targetProfile.id,
        details: { userId: targetProfile.id, note },
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }
  }

  if (!authorRow) {
    return NextResponse.json({ error: "Author or application not found" }, { status: 404 });
  }

  const usr = Array.isArray(authorRow.user) ? authorRow.user[0] : authorRow.user;
  const targetEmail = (usr as { email?: string } | null)?.email;

  if (action === "suspend") {
    await admin
      .from("article_authors")
      .update({
        is_approved_author: false,
        status: "suspended",
        suspended_reason: note || "Author privileges suspended by administration.",
        suspended_at: nowIso,
      })
      .eq("id", authorRow.id);

    await dispatchNotification({
      userId: authorRow.user_id,
      type: "author_suspended",
      title: "Author Privileges Suspended",
      message: note || "Your article authoring privileges have been suspended.",
      actionUrl: "/dashboard/articles",
      recipientEmail: targetEmail,
    });
  } else if (action === "restore") {
    await admin
      .from("article_authors")
      .update({
        is_approved_author: true,
        status: "approved",
        suspended_reason: null,
        suspended_at: null,
      })
      .eq("id", authorRow.id);

    await dispatchNotification({
      userId: authorRow.user_id,
      type: "author_restored",
      title: "Author Privileges Restored",
      message: "Your BizNexpedia author privileges have been restored.",
      actionUrl: "/dashboard/articles",
      recipientEmail: targetEmail,
    });
  } else {
    return NextResponse.json({ error: "Unsupported author action" }, { status: 400 });
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `article.author.${action}`,
    entityType: "article_authors",
    entityId: authorRow.id,
    details: { userId: authorRow.user_id, note },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true });
}
