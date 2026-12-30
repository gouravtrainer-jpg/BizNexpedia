import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { buildLiveProfileSnapshot } from "@/lib/profiles/edit-requests";
import { adminProfileEditRequestActionSchema } from "@/lib/validation/schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import type { ProfileStagedSnapshot } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  if (!UUID_RE.test(requestId)) {
    return NextResponse.json({ error: "Invalid profile edit request ID." }, { status: 400 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`admin:editreq:${auth.ctx.userId}:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = adminProfileEditRequestActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid edit request action." },
      { status: 400 }
    );
  }

  const { action, reason, fieldKey } = parsed.data;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const { data: editReq, error: fetchErr } = await admin
    .from("profile_edit_requests")
    .select(
      "*, profile:profiles!profile_edit_requests_profile_id_fkey(*), contributor:user_profiles!profile_edit_requests_contributor_id_fkey(id, email, full_name)"
    )
    .eq("id", requestId)
    .maybeSingle();

  if (fetchErr || !editReq) {
    return NextResponse.json({ error: "Profile edit request not found." }, { status: 404 });
  }

  const profile = Array.isArray(editReq.profile) ? editReq.profile[0] : editReq.profile;
  const contributor = Array.isArray(editReq.contributor) ? editReq.contributor[0] : editReq.contributor;
  if (!profile) {
    return NextResponse.json({ error: "Associated profile not found." }, { status: 404 });
  }

  const profileId = profile.id as string;
  const contributorId = editReq.contributor_id as string;
  const contributorEmail = (contributor as { email?: string } | null)?.email;
  const previousStatus = editReq.status as string;
  const nowIso = new Date().toISOString();

  if (action === "approve_request") {
    if (previousStatus !== "pending") {
      return NextResponse.json(
        { error: `Cannot approve request from status '${previousStatus}'.` },
        { status: 409 }
      );
    }

    const baselineSnapshot = await buildLiveProfileSnapshot(admin, profileId);
    if (!baselineSnapshot) {
      return NextResponse.json({ error: "Could not snapshot live profile." }, { status: 404 });
    }

    const { data: updatedReq, error: updErr } = await admin
      .from("profile_edit_requests")
      .update({
        status: "approved",
        reviewed_by: auth.ctx.userId,
        reviewed_at: nowIso,
        approved_at: nowIso,
        rejection_reason: "",
        staged_snapshot_json: baselineSnapshot,
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (updErr || !updatedReq) {
      return NextResponse.json(
        { error: "Edit request state changed concurrently." },
        { status: 409 }
      );
    }

    await admin.from("submission_events").insert({
      profile_id: profileId,
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
      event_type: "edit_request_approved",
      from_status: previousStatus,
      to_status: "approved",
      note: reason || "Editing unlocked by Administrator.",
    });

    await dispatchNotification({
      userId: contributorId,
      profileId,
      type: "profile_edit_request_approved",
      title: "Profile Edit Request Approved",
      message:
        "Your profile edit request has been approved. You can now update your profile and submit it for editorial review.",
      actionUrl: `/dashboard/profiles/${profileId}/edit`,
      recipientEmail: contributorEmail,
    });

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.profile_edit_request.approved",
      entityType: "profile_edit_request",
      entityId: requestId,
      details: {
        profileId,
        contributorId,
        adminId: auth.ctx.userId,
        previousStatus,
        newStatus: "approved",
        action,
        reason: reason || null,
        timestamp: nowIso,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, request: updatedReq });
  }

  if (action === "reject_request") {
    if (previousStatus !== "pending") {
      return NextResponse.json(
        { error: `Cannot reject request from status '${previousStatus}'.` },
        { status: 409 }
      );
    }
    if (!reason || reason.trim().length < 5) {
      return NextResponse.json(
        { error: "Provide a clear rejection reason (minimum 5 characters)." },
        { status: 400 }
      );
    }

    const { data: updatedReq, error: updErr } = await admin
      .from("profile_edit_requests")
      .update({
        status: "rejected",
        reviewed_by: auth.ctx.userId,
        reviewed_at: nowIso,
        rejection_reason: reason.trim(),
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (updErr || !updatedReq) {
      return NextResponse.json(
        { error: "Edit request state changed concurrently." },
        { status: 409 }
      );
    }

    await admin.from("submission_events").insert({
      profile_id: profileId,
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
      event_type: "edit_request_rejected",
      from_status: previousStatus,
      to_status: "rejected",
      note: reason.trim(),
    });

    await dispatchNotification({
      userId: contributorId,
      profileId,
      type: "profile_edit_request_rejected",
      title: "Profile Edit Request Declined",
      message: `Your request to edit "${profile.display_name}" (${profile.biznex_id}) was declined: ${reason.trim()}. The existing approved profile remains unchanged.`,
      actionUrl: `/dashboard/profiles/${profileId}/edit`,
      recipientEmail: contributorEmail,
    });

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.profile_edit_request.rejected",
      entityType: "profile_edit_request",
      entityId: requestId,
      details: {
        profileId,
        contributorId,
        adminId: auth.ctx.userId,
        previousStatus,
        newStatus: "rejected",
        action,
        reason: reason.trim(),
        timestamp: nowIso,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, request: updatedReq });
  }

  if (action === "start_reapproval_review") {
    if (previousStatus !== "submitted") {
      return NextResponse.json(
        { error: `Cannot start reapproval review from '${previousStatus}'.` },
        { status: 409 }
      );
    }

    const { data: updatedReq, error: updErr } = await admin
      .from("profile_edit_requests")
      .update({ status: "under_review" })
      .eq("id", requestId)
      .eq("status", "submitted")
      .select("*")
      .maybeSingle();

    if (updErr || !updatedReq) {
      return NextResponse.json(
        { error: "Edit request state changed concurrently." },
        { status: 409 }
      );
    }

    await admin.from("submission_events").insert({
      profile_id: profileId,
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
      event_type: "reapproval_under_review",
      from_status: previousStatus,
      to_status: "under_review",
      note: reason || "Administrator started reviewing staged profile changes.",
    });

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.profile_edit.review_started",
      entityType: "profile_edit_request",
      entityId: requestId,
      details: {
        profileId,
        contributorId,
        adminId: auth.ctx.userId,
        previousStatus,
        newStatus: "under_review",
        action,
        reason: reason || null,
        timestamp: nowIso,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, request: updatedReq });
  }

  if (action === "request_more_changes") {
    if (!["submitted", "under_review"].includes(previousStatus)) {
      return NextResponse.json(
        { error: `Cannot request changes from '${previousStatus}'.` },
        { status: 409 }
      );
    }
    if (!reason || reason.trim().length < 5) {
      return NextResponse.json(
        { error: "Provide correction details for the contributor (minimum 5 characters)." },
        { status: 400 }
      );
    }

    const { data: updatedReq, error: updErr } = await admin
      .from("profile_edit_requests")
      .update({
        status: "changes_requested",
        rejection_reason: reason.trim(),
        reviewed_by: auth.ctx.userId,
        reviewed_at: nowIso,
      })
      .eq("id", requestId)
      .in("status", ["submitted", "under_review"])
      .select("*")
      .maybeSingle();

    if (updErr || !updatedReq) {
      return NextResponse.json(
        { error: "Edit request state changed concurrently." },
        { status: 409 }
      );
    }

    await admin.from("correction_notes").insert({
      profile_id: profileId,
      author_id: auth.ctx.userId,
      field_key: fieldKey || null,
      note: reason.trim(),
    });

    await admin.from("submission_events").insert({
      profile_id: profileId,
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
      event_type: "edit_changes_requested",
      from_status: previousStatus,
      to_status: "changes_requested",
      note: reason.trim(),
    });

    await dispatchNotification({
      userId: contributorId,
      profileId,
      type: "profile_edit_additional_changes_requested",
      title: "Additional Changes Requested on Profile Update",
      message: `Reviewer feedback for your pending update on "${profile.display_name}": ${reason.trim()}. Your existing approved profile remains unchanged publicly.`,
      actionUrl: `/dashboard/profiles/${profileId}/edit`,
      recipientEmail: contributorEmail,
    });

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.profile_edit.changes_requested",
      entityType: "profile_edit_request",
      entityId: requestId,
      details: {
        profileId,
        contributorId,
        adminId: auth.ctx.userId,
        previousStatus,
        newStatus: "changes_requested",
        action,
        reason: reason.trim(),
        timestamp: nowIso,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, request: updatedReq });
  }

  if (action === "reject_changes") {
    if (!["submitted", "under_review"].includes(previousStatus)) {
      return NextResponse.json(
        { error: `Cannot reject updates from '${previousStatus}'.` },
        { status: 409 }
      );
    }
    if (!reason || reason.trim().length < 5) {
      return NextResponse.json(
        { error: "Provide a clear rejection reason (minimum 5 characters)." },
        { status: 400 }
      );
    }

    const { data: updatedReq, error: updErr } = await admin
      .from("profile_edit_requests")
      .update({
        status: "reapproval_rejected",
        reviewed_by: auth.ctx.userId,
        reviewed_at: nowIso,
        rejection_reason: reason.trim(),
      })
      .eq("id", requestId)
      .in("status", ["submitted", "under_review"])
      .select("*")
      .maybeSingle();

    if (updErr || !updatedReq) {
      return NextResponse.json(
        { error: "Edit request state changed concurrently." },
        { status: 409 }
      );
    }

    await admin.from("submission_events").insert({
      profile_id: profileId,
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
      event_type: "reapproval_rejected",
      from_status: previousStatus,
      to_status: "reapproval_rejected",
      note: reason.trim(),
    });

    await dispatchNotification({
      userId: contributorId,
      profileId,
      type: "profile_edit_changes_rejected",
      title: "Updated Profile Changes Declined",
      message: `Your submitted edits for "${profile.display_name}" were not approved: ${reason.trim()}. Your previous approved profile remains live and preserved.`,
      actionUrl: `/dashboard/profiles/${profileId}/edit`,
      recipientEmail: contributorEmail,
    });

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.profile_edit.rejected",
      entityType: "profile_edit_request",
      entityId: requestId,
      details: {
        profileId,
        contributorId,
        adminId: auth.ctx.userId,
        previousStatus,
        newStatus: "reapproval_rejected",
        action,
        reason: reason.trim(),
        liveProfilePreserved: true,
        timestamp: nowIso,
      },
      ipAddress: ip,
    });

    return NextResponse.json({ ok: true, request: updatedReq });
  }

  // approve_changes: atomically promote staged_snapshot_json onto live profile
  if (!["submitted", "under_review"].includes(previousStatus)) {
    return NextResponse.json(
      { error: `Cannot reapprove updates from '${previousStatus}'.` },
      { status: 409 }
    );
  }

  const staged = editReq.staged_snapshot_json as ProfileStagedSnapshot | null;
  if (!staged || !staged.profile) {
    return NextResponse.json(
      { error: "No staged profile snapshot available to publish." },
      { status: 400 }
    );
  }

  // Preserve baseline live snapshot in profile_revisions before applying new approved version
  const liveBaseline = await buildLiveProfileSnapshot(admin, profileId);
  const { data: revRows } = await admin
    .from("profile_revisions")
    .select("revision_number")
    .eq("profile_id", profileId)
    .order("revision_number", { ascending: false })
    .limit(1);

  let nextRev = ((revRows?.[0]?.revision_number as number | undefined) ?? 0) + 1;
  if (liveBaseline) {
    await admin.from("profile_revisions").insert({
      profile_id: profileId,
      revision_number: nextRev,
      reason: "pre_reapproval_approved_snapshot",
      created_by: auth.ctx.userId,
      snapshot_json: liveBaseline,
    });
    nextRev += 1;
  }

  const sp = staged.profile;
  const { error: applyProfileErr } = await admin
    .from("profiles")
    .update({
      category_id: sp.category_id || profile.category_id,
      display_name: sp.display_name,
      tagline: sp.tagline,
      overview: sp.overview,
      description: sp.description,
      primary_industry_or_role: sp.primary_industry_or_role,
      established_year: sp.established_year ?? null,
      address_line1: sp.address_line1,
      address_line2: sp.address_line2,
      city: sp.city,
      district: sp.district,
      state: sp.state,
      pin_code: sp.pin_code,
      country: sp.country,
      public_email: sp.public_email,
      public_phone_country_code: sp.public_phone_country_code,
      public_phone: sp.public_phone,
      website_url: sp.website_url,
      social_links: sp.social_links ?? {},
      logo_url: sp.logo_url,
      cover_url: sp.cover_url,
      seo_title: sp.seo_title || sp.display_name,
      seo_description: sp.seo_description || sp.tagline || sp.overview.slice(0, 155),
    })
    .eq("id", profileId)
    .is("deleted_at", null);

  if (applyProfileErr) {
    console.error("[POST /api/admin/profile-edit-requests/[requestId]] Profile apply error:", applyProfileErr);
    return NextResponse.json({ error: "Failed to apply approved profile updates." }, { status: 500 });
  }

  // Sync dynamic category field values
  const effectiveCategoryId = sp.category_id || (profile.category_id as string);
  if (effectiveCategoryId !== profile.category_id) {
    await admin.from("profile_field_values").delete().eq("profile_id", profileId);
  }
  const fvEntries = Object.entries(staged.fieldValues ?? {});
  if (fvEntries.length > 0) {
    const { data: catFields } = await admin
      .from("category_fields")
      .select("id, field_key")
      .eq("category_id", effectiveCategoryId);
    const fieldMap = new Map((catFields ?? []).map((f) => [f.field_key, f.id]));
    const rows = fvEntries
      .filter(([key]) => fieldMap.has(key))
      .map(([key, val]) => ({
        profile_id: profileId,
        field_id: fieldMap.get(key)!,
        value_text:
          typeof val === "string" || typeof val === "number" || typeof val === "boolean"
            ? String(val)
            : null,
        value_json: Array.isArray(val) || (typeof val === "object" && val !== null) ? val : null,
      }));
    if (rows.length > 0) {
      await admin.from("profile_field_values").upsert(rows, { onConflict: "profile_id,field_id" });
    }
  }

  // Sync custom sections
  await admin.from("profile_sections").delete().eq("profile_id", profileId);
  if ((staged.sections ?? []).length > 0) {
    await admin.from("profile_sections").insert(
      staged.sections.map((s, idx) => ({
        profile_id: profileId,
        section_type: s.section_type,
        title: s.title,
        content: s.content,
        metadata_json: s.metadata_json ?? {},
        sort_order: s.sort_order ?? idx,
        is_visible: s.is_visible,
      }))
    );
  }

  // Sync gallery media references safely (previous live media URLs stay preserved inside pre_reapproval_approved_snapshot revision)
  if (Array.isArray(staged.media)) {
    const stagedGallery = staged.media.filter((m) => m.media_type === "gallery");
    const stagedGalleryPaths = new Set(stagedGallery.map((m) => m.storage_path).filter(Boolean));
    const { data: existingLiveGallery } = await admin
      .from("profile_media")
      .select("id, storage_path")
      .eq("profile_id", profileId)
      .eq("media_type", "gallery");

    const livePaths = new Set((existingLiveGallery ?? []).map((m) => m.storage_path));
    const toRemoveIds = (existingLiveGallery ?? [])
      .filter((m) => !stagedGalleryPaths.has(m.storage_path))
      .map((m) => m.id);
    if (toRemoveIds.length > 0) {
      await admin.from("profile_media").delete().in("id", toRemoveIds);
    }

    const toInsert = stagedGallery
      .filter((m) => m.storage_path && !livePaths.has(m.storage_path))
      .map((m, idx) => ({
        profile_id: profileId,
        media_type: "gallery",
        storage_bucket: m.storage_bucket || "profile-media",
        storage_path: m.storage_path,
        public_url: m.public_url,
        alt_text: m.alt_text || "",
        sort_order: m.sort_order ?? idx,
        mime_type: m.mime_type || "image/jpeg",
        file_size_bytes: m.file_size_bytes || 0,
        uploaded_by: contributorId,
      }));
    if (toInsert.length > 0) {
      await admin.from("profile_media").insert(toInsert);
    }
  }

  await admin.from("profile_revisions").insert({
    profile_id: profileId,
    revision_number: nextRev,
    reason: "reapproval_applied",
    created_by: auth.ctx.userId,
    snapshot_json: staged,
  });

  await admin
    .from("correction_notes")
    .update({ is_resolved: true, resolved_at: nowIso })
    .eq("profile_id", profileId)
    .eq("is_resolved", false);

  const { data: reapprovedReq } = await admin
    .from("profile_edit_requests")
    .update({
      status: "reapproved",
      reapproved_by: auth.ctx.userId,
      reapproved_at: nowIso,
      rejection_reason: reason?.trim() || "",
    })
    .eq("id", requestId)
    .select("*")
    .maybeSingle();

  await admin.from("submission_events").insert({
    profile_id: profileId,
    actor_id: auth.ctx.userId,
    actor_role: auth.ctx.isSuperAdmin ? "super_admin" : "admin",
    event_type: "reapproved",
    from_status: previousStatus,
    to_status: "approved",
    note: reason?.trim() || `Updated profile approved and published (Revision #${nextRev}).`,
  });

  await dispatchNotification({
    userId: contributorId,
    profileId,
    type: "profile_edit_reapproved",
    title: "Updated Profile Approved",
    message: `Your updated details for "${sp.display_name}" (${profile.biznex_id}) passed editorial review and have replaced the previous approved version.`,
    actionUrl: `/dashboard/profiles/${profileId}/edit`,
    recipientEmail: contributorEmail,
  });

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "admin.profile_edit.reapproved",
    entityType: "profile_edit_request",
    entityId: requestId,
    details: {
      profileId,
      contributorId,
      adminId: auth.ctx.userId,
      previousStatus,
      newStatus: "reapproved",
      action,
      reason: reason?.trim() || "Reapproved by Administrator",
      revisionNumber: nextRev,
      timestamp: nowIso,
    },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true, request: reapprovedReq, revisionNumber: nextRev });
}
