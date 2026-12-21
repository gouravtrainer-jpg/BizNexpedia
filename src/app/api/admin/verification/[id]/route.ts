import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { adminVerificationActionSchema } from "@/lib/validation/schemas";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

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

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid verification request ID" }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = adminVerificationActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { decision, reviewerNotes, moreInfoRequest } = parsed.data;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  const { data: reqRow } = await admin
    .from("verification_requests")
    .select("*, profile:profiles(display_name), user:user_profiles!verification_requests_user_id_fkey(email)")
    .eq("id", id)
    .maybeSingle();

  if (!reqRow) {
    return NextResponse.json({ error: "Verification request not found" }, { status: 404 });
  }

  await admin
    .from("verification_requests")
    .update({
      status: decision,
      reviewer_id: auth.ctx.userId,
      reviewer_notes: reviewerNotes,
      more_info_request: moreInfoRequest,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);

  await admin
    .from("profiles")
    .update({ verification_status: decision })
    .eq("id", reqRow.profile_id);

  const prof = Array.isArray(reqRow.profile) ? reqRow.profile[0] : reqRow.profile;
  const usr = Array.isArray(reqRow.user) ? reqRow.user[0] : reqRow.user;

  await dispatchNotification({
    userId: reqRow.user_id,
    profileId: reqRow.profile_id,
    type: `verification_${decision}`,
    title:
      decision === "verified"
        ? "Profile Verified"
        : decision === "more_info_required"
        ? "Verification: More Information Needed"
        : "Verification Declined",
    message:
      decision === "verified"
        ? `"${(prof as { display_name?: string } | null)?.display_name}" has been independently verified.`
        : moreInfoRequest || reviewerNotes || "Please check your verification request details.",
    actionUrl: "/dashboard/verification",
    recipientEmail: (usr as { email?: string } | null)?.email,
  });

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: `admin.verification.${decision}`,
    entityType: "verification_request",
    entityId: id,
    details: { profileId: reqRow.profile_id },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true, decision });
}
