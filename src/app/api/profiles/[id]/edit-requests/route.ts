import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import {
  ACTIVE_EDIT_REQUEST_STATUSES,
  getLatestProfileEditRequest,
} from "@/lib/profiles/edit-requests";
import { profileEditRequestCreateSchema } from "@/lib/validation/schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import type { ProfileEditRequestRecord } from "@/types/database";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getDb() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId && !ctx.isEditorialStaff) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: requests, error } = await db
    .from("profile_edit_requests")
    .select("*")
    .eq("profile_id", id)
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) {
    return NextResponse.json({ error: "Failed to load edit requests" }, { status: 500 });
  }

  const list = (requests as ProfileEditRequestRecord[]) ?? [];
  return NextResponse.json({
    requests: list,
    latestRequest: list[0] ?? null,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`profiles:editreq:${ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Please wait." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = profileEditRequestCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Please provide a valid edit reason." },
      { status: 400 }
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Profile edit request service is temporarily unavailable." },
      { status: 503 }
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, owner_user_id, display_name, biznex_id, editorial_status, publication_status, updated_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  if (profile.owner_user_id !== ctx.userId) {
    return NextResponse.json(
      { error: "Only the profile owner can request editing authorization." },
      { status: 403 }
    );
  }

  if (profile.editorial_status !== "approved") {
    return NextResponse.json(
      {
        error: `Edit authorization requests are only needed for approved profiles (current status: ${profile.editorial_status}).`,
      },
      { status: 409 }
    );
  }

  const latestExisting = await getLatestProfileEditRequest(admin, id);
  if (
    latestExisting &&
    ACTIVE_EDIT_REQUEST_STATUSES.includes(latestExisting.status)
  ) {
    return NextResponse.json(
      {
        error: `An edit request is already active for this profile (status: ${latestExisting.status.replace("_", " ")}).`,
      },
      { status: 409 }
    );
  }

  const { data: lastApprovedEvent } = await admin
    .from("submission_events")
    .select("created_at")
    .eq("profile_id", id)
    .eq("to_status", "approved")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const previousApprovalAt = lastApprovedEvent?.created_at ?? profile.updated_at;

  const { data: created, error: insertErr } = await admin
    .from("profile_edit_requests")
    .insert({
      profile_id: id,
      contributor_id: ctx.userId,
      request_reason: parsed.data.requestReason,
      requested_changes: parsed.data.requestedChanges,
      status: "pending",
      previous_approval_at: previousApprovalAt,
    })
    .select("*")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      return NextResponse.json(
        { error: "A pending or active edit request already exists for this profile." },
        { status: 409 }
      );
    }
    console.error("[POST /api/profiles/[id]/edit-requests] Insert failed:", insertErr);
    return NextResponse.json(
      { error: "Failed to submit profile edit request." },
      { status: 500 }
    );
  }

  await admin.from("submission_events").insert({
    profile_id: id,
    actor_id: ctx.userId,
    actor_role: "contributor",
    event_type: "edit_requested",
    from_status: "approved",
    to_status: "pending_edit_request",
    note: parsed.data.requestReason,
  });

  // Notify contributor + administrators
  await dispatchNotification({
    userId: ctx.userId,
    profileId: id,
    type: "profile_edit_requested",
    title: "Profile Edit Request Submitted",
    message: `Your request to edit "${profile.display_name}" (${profile.biznex_id}) was sent for Administrator review. Editing stays locked until approved.`,
    actionUrl: `/dashboard/profiles/${id}/edit`,
    recipientEmail: ctx.email,
  });

  const { data: adminRoles } = await admin
    .from("user_roles")
    .select("user_id")
    .in("role", ["admin", "super_admin"])
    .limit(10);

  const adminIds = Array.from(new Set((adminRoles ?? []).map((r) => r.user_id).filter(Boolean)));
  for (const adminUid of adminIds) {
    if (adminUid !== ctx.userId) {
      await dispatchNotification({
        userId: adminUid,
        profileId: id,
        type: "admin_profile_edit_requested",
        title: "Profile Edit Authorization Requested",
        message: `${ctx.profile?.full_name || ctx.email} requested edit access for "${profile.display_name}" (${profile.biznex_id}): ${parsed.data.requestReason}`,
        actionUrl: `/admin/profiles/${id}`,
      });
    }
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "profile.edit_request.created",
    entityType: "profile_edit_request",
    entityId: created.id,
    details: {
      profileId: id,
      contributorId: ctx.userId,
      previousStatus: "approved",
      newStatus: "pending",
      reason: parsed.data.requestReason,
      requestedChanges: parsed.data.requestedChanges || null,
      timestamp: new Date().toISOString(),
    },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true, request: created }, { status: 201 });
}
