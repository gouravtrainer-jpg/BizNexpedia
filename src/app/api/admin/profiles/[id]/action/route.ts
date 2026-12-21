import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaffApi } from "@/lib/auth/rbac";
import { adminEditorialActionSchema } from "@/lib/validation/schemas";
import {
  canTransitionEditorial,
  canTransitionPublication,
} from "@/lib/workflows/status-machine";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import type {
  EditorialStatus,
  PaymentStatus,
  PublicationStatus,
  SubscriptionStatus,
} from "@/types/database";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireStaffApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = adminEditorialActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { action, note, fieldKey, isFeatured, featuredRank } = parsed.data;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("*, category:categories(*), owner:user_profiles!profiles_owner_user_id_fkey(email, full_name)")
    .eq("id", id)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const category = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  const owner = Array.isArray(profile.owner) ? profile.owner[0] : profile.owner;
  const ownerEmail = (owner as { email?: string } | null)?.email;

  const currentEditorial = profile.editorial_status as EditorialStatus;
  const currentPub = profile.publication_status as PublicationStatus;
  const updates: Record<string, unknown> = {};
  let eventType: string = action;
  let fromStatus: string = currentEditorial;
  let toStatus: string = currentEditorial;
  let notifTitle = "";
  let notifMessage = "";

  // Publication actions require admin / super_admin (not editor-only)
  const isPublishAction = ["publish", "unpublish", "suspend", "archive", "restore", "toggle_featured"].includes(action);
  if (isPublishAction && !auth.ctx.isAdmin) {
    return NextResponse.json(
      { error: "Only Administrators may change publication or featured status." },
      { status: 403 }
    );
  }

  if (action === "start_review") {
    if (!canTransitionEditorial(currentEditorial, "under_review")) {
      return NextResponse.json(
        { error: `Cannot start review from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "under_review";
    toStatus = "under_review";
    notifTitle = "Editorial Review Started";
    notifMessage = `An editor has started reviewing "${profile.display_name}".`;
  } else if (action === "approve") {
    if (!canTransitionEditorial(currentEditorial, "approved")) {
      return NextResponse.json(
        { error: `Cannot approve from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "approved";
    updates.rejected_reason = null;
    toStatus = "approved";
    notifTitle = "Profile Editorially Approved";
    notifMessage = `Your profile "${profile.display_name}" passed editorial review.`;
  } else if (action === "reject") {
    if (!note || note.length < 5) {
      return NextResponse.json({ error: "Provide a clear rejection reason." }, { status: 400 });
    }
    if (!canTransitionEditorial(currentEditorial, "rejected")) {
      return NextResponse.json(
        { error: `Cannot reject from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "rejected";
    updates.rejected_reason = note;
    toStatus = "rejected";
    notifTitle = "Profile Submission Declined";
    notifMessage = `Submission for "${profile.display_name}" was declined: ${note}`;
  } else if (action === "request_changes") {
    if (!note || note.length < 5) {
      return NextResponse.json({ error: "Provide correction details for the contributor." }, { status: 400 });
    }
    if (!canTransitionEditorial(currentEditorial, "changes_requested")) {
      return NextResponse.json(
        { error: `Cannot request changes from '${currentEditorial}'.` },
        { status: 409 }
      );
    }
    updates.editorial_status = "changes_requested";
    toStatus = "changes_requested";
    notifTitle = "Corrections Requested";
    notifMessage = `Action needed on "${profile.display_name}": ${note}`;

    await admin.from("correction_notes").insert({
      profile_id: id,
      author_id: auth.ctx.userId,
      field_key: fieldKey || null,
      note,
    });
  } else if (action === "publish") {
    fromStatus = currentPub;
    const check = canTransitionPublication(currentPub, "published", currentEditorial, {
      isPaidRequired: Boolean(category?.is_paid_required),
      paymentStatus: profile.payment_status as PaymentStatus,
      subscriptionStatus: profile.subscription_status as SubscriptionStatus,
    });
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "published";
    updates.published_at = new Date().toISOString();
    updates.published_by = auth.ctx.userId;
    updates.suspended_reason = null;
    toStatus = "published";
    notifTitle = "Profile Published Live";
    notifMessage = `Your profile "${profile.display_name}" is now live on BizNexpedia.`;
  } else if (action === "unpublish") {
    fromStatus = currentPub;
    const check = canTransitionPublication(currentPub, "unpublished", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "unpublished";
    toStatus = "unpublished";
    notifTitle = "Profile Unpublished";
    notifMessage = `Your profile "${profile.display_name}" was moved to unpublished.`;
  } else if (action === "suspend") {
    fromStatus = currentPub;
    const check = canTransitionPublication(currentPub, "suspended", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "suspended";
    updates.suspended_reason = note || "Suspended by administrator";
    toStatus = "suspended";
    notifTitle = "Profile Suspended";
    notifMessage = `Your profile "${profile.display_name}" has been suspended. ${note || ""}`;
  } else if (action === "archive") {
    fromStatus = currentPub;
    const check = canTransitionPublication(currentPub, "archived", currentEditorial);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }
    updates.publication_status = "archived";
    updates.deleted_at = new Date().toISOString();
    toStatus = "archived";
  } else if (action === "restore") {
    fromStatus = currentPub;
    updates.publication_status = "unpublished";
    updates.deleted_at = null;
    updates.suspended_reason = null;
    toStatus = "unpublished";
    eventType = "restored";
  } else if (action === "toggle_featured") {
    updates.is_featured = Boolean(isFeatured);
    updates.featured_rank = featuredRank ?? null;
  }

  const { data: updated, error: updErr } = await admin
    .from("profiles")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (updErr || !updated) {
    console.error("[POST /api/admin/profiles/[id]/action] Update failed:", updErr);
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    );
  }

  // Update latest submission row when editorial decision happens
  if (["start_review", "approve", "reject", "request_changes"].includes(action)) {
    const { data: latestSub } = await admin
      .from("submissions")
      .select("id")
      .eq("profile_id", id)
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestSub) {
      await admin
        .from("submissions")
        .update({
          status: toStatus,
          assigned_reviewer_id: auth.ctx.userId,
          reviewed_at: new Date().toISOString(),
          decision_summary: note ?? "",
        })
        .eq("id", latestSub.id);
    }
  }

  await admin.from("submission_events").insert({
    profile_id: id,
    actor_id: auth.ctx.userId,
    actor_role: auth.ctx.isSuperAdmin ? "super_admin" : auth.ctx.isAdmin ? "admin" : "editor",
    event_type: eventType,
    from_status: fromStatus,
    to_status: toStatus,
    note: note ?? "",
  });

  if (notifTitle) {
    await dispatchNotification({
      userId: profile.owner_user_id,
      profileId: id,
      type: `admin_${action}`,
      title: notifTitle,
      message: notifMessage,
      actionUrl: `/dashboard/profiles/${id}/edit`,
      recipientEmail: ownerEmail,
    });
  }

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `admin.profile.${action}`,
    entityType: "profile",
    entityId: id,
    details: { fromStatus, toStatus, note: note ?? null },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ profile: updated });
}
