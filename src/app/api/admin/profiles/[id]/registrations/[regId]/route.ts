import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { brandRegistrationAdminDecisionSchema } from "@/lib/validation/schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; regId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id, regId } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(regId)) {
    return NextResponse.json({ error: "Invalid profile or registration ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = brandRegistrationAdminDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid verification decision payload", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const { data: regRow } = await admin
    .from("brand_registrations")
    .select("*")
    .eq("id", regId)
    .eq("brand_profile_id", id)
    .maybeSingle();

  if (!regRow) {
    return NextResponse.json({ error: "Registration entry not found" }, { status: 404 });
  }

  const { data: profileRow } = await admin
    .from("profiles")
    .select("id, display_name, owner_user_id, owner:user_profiles!profiles_owner_user_id_fkey(email)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profileRow) {
    return NextResponse.json({ error: "Brand profile not found" }, { status: 404 });
  }

  const { decision, verificationNotes, correctionNote } = parsed.data;
  const nowIso = new Date().toISOString();

  const { data: updated, error: updErr } = await admin
    .from("brand_registrations")
    .update({
      verification_status: decision,
      verification_notes: verificationNotes,
      verified_by: decision === "pending" ? null : auth.ctx.userId,
      verified_at: decision === "verified" ? nowIso : null,
    })
    .eq("id", regId)
    .eq("brand_profile_id", id)
    .select("*")
    .single();

  if (updErr || !updated) {
    return NextResponse.json({ error: "Failed to update registration verification" }, { status: 500 });
  }

  const trimmedCorrection = correctionNote.trim();
  if (
    trimmedCorrection &&
    (decision === "rejected" || decision === "more_info_required")
  ) {
    await admin.from("correction_notes").insert({
      profile_id: id,
      reviewer_id: auth.ctx.userId,
      field_key: `brand_registration:${regRow.registration_type}`,
      message: `${regRow.registration_name} (${regRow.registration_number}): ${trimmedCorrection}`,
      is_resolved: false,
    });
  }

  const ownerObj = Array.isArray(profileRow.owner) ? profileRow.owner[0] : profileRow.owner;
  const ownerEmail = (ownerObj as { email?: string } | null)?.email;

  const statusTitleMap: Record<typeof decision, string> = {
    verified: `Registration Verified: ${regRow.registration_name}`,
    rejected: `Registration Not Verified: ${regRow.registration_name}`,
    more_info_required: `Registration Needs Clarification: ${regRow.registration_name}`,
    pending: `Registration Reset to Pending: ${regRow.registration_name}`,
  };

  await dispatchNotification({
    userId: profileRow.owner_user_id,
    profileId: id,
    type: `brand_registration_${decision}`,
    title: statusTitleMap[decision],
    message:
      decision === "verified"
        ? `"${regRow.registration_name}" (${regRow.registration_number}) on "${profileRow.display_name}" has been verified by BizNexpedia Administration.`
        : trimmedCorrection ||
          verificationNotes ||
          `Verification status for "${regRow.registration_name}" was updated to ${decision.replace(/_/g, " ")}.`,
    actionUrl: `/dashboard/profiles/${id}/edit`,
    recipientEmail: ownerEmail,
  });

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `admin.brand_registration.${decision}`,
    entityType: "brand_registration",
    entityId: regId,
    details: {
      profileId: id,
      registrationType: regRow.registration_type,
      registrationName: regRow.registration_name,
    },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true, registration: updated });
}
