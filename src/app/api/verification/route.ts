import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { verificationSubmitSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`verification:submit:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = verificationSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const expectedPrefix = `${ctx.userId}/${input.profileId}/verification/`;

  for (const doc of input.documents) {
    const p = doc.storagePath;
    if (
      p.includes("..") ||
      p.includes("\\") ||
      p.includes("\0") ||
      p.startsWith("/") ||
      p.includes("//") ||
      !p.startsWith(expectedPrefix)
    ) {
      return NextResponse.json(
        { error: "Invalid verification document storage path." },
        { status: 400 }
      );
    }

    const fileSegment = p.slice(expectedPrefix.length);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(fileSegment)) {
      return NextResponse.json(
        { error: "Invalid verification document filename." },
        { status: 400 }
      );
    }
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.warn("[POST /api/verification] Service client unavailable.");
    return NextResponse.json(
      { error: "Verification service is currently unavailable." },
      { status: 503 }
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, display_name, owner_user_id")
    .eq("id", input.profileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || profile.owner_user_id !== ctx.userId) {
    return NextResponse.json({ error: "Profile not found or forbidden" }, { status: 403 });
  }

  const { data: reqRow, error: reqErr } = await admin
    .from("verification_requests")
    .insert({
      profile_id: input.profileId,
      user_id: ctx.userId,
      status: "pending",
      applicant_statement: input.applicantStatement,
      official_registration_number: input.officialRegistrationNumber,
    })
    .select("*")
    .single();

  if (reqErr || !reqRow) {
    return NextResponse.json({ error: "Failed to create verification request" }, { status: 500 });
  }

  const { error: docsErr } = await admin.from("verification_documents").insert(
    input.documents.map((doc) => ({
      verification_request_id: reqRow.id,
      profile_id: input.profileId,
      uploaded_by: ctx.userId,
      document_type: doc.documentType,
      storage_bucket: "verification-documents",
      storage_path: doc.storagePath,
      file_name: doc.fileName,
      mime_type: doc.mimeType,
      file_size_bytes: doc.fileSizeBytes,
    }))
  );

  if (docsErr) {
    await admin.from("verification_requests").delete().eq("id", reqRow.id);
    return NextResponse.json({ error: "Failed to attach verification documents" }, { status: 500 });
  }

  // Update only verification_status (independent of payment/editorial)
  await admin
    .from("profiles")
    .update({ verification_status: "pending" })
    .eq("id", input.profileId);

  await dispatchNotification({
    userId: ctx.userId,
    profileId: input.profileId,
    type: "verification_submitted",
    title: "Verification Request Submitted",
    message: `Independent verification evidence for "${profile.display_name}" has been received and will be reviewed confidentially.`,
    actionUrl: "/dashboard/verification",
    recipientEmail: ctx.email,
  });

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: "contributor",
    action: "verification.submit",
    entityType: "verification_request",
    entityId: reqRow.id,
    details: { profileId: input.profileId, documentCount: input.documents.length },
    ipAddress: ip,
  });

  return NextResponse.json({ request: reqRow }, { status: 201 });
}
