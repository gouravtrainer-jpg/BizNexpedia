import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import {
  getActiveProfileEditRequest,
  UNLOCKED_EDIT_REQUEST_STATUSES,
} from "@/lib/profiles/edit-requests";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import crypto from "crypto";

async function getUploadDbClient() {
  try {
    return createAdminClient();
  } catch {
    return createClient();
  }
}

const PUBLIC_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PRIVATE_DOC_MIMES = new Set(["application/pdf", "image/jpeg", "image/png"]);

const ALLOWED_PURPOSES = new Set(["logo", "cover", "gallery", "section_item", "verification"]);
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`upload:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Upload rate limit exceeded" }, { status: 429 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data" }, { status: 400 });
  }

  const file = formData.get("file");
  const purpose = String(formData.get("purpose") ?? "gallery").trim();
  const profileId = String(formData.get("profileId") ?? "").trim();

  if (!ALLOWED_PURPOSES.has(purpose)) {
    return NextResponse.json({ error: "Invalid upload purpose" }, { status: 400 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File is required" }, { status: 400 });
  }

  if (!profileId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId)) {
    return NextResponse.json({ error: "Valid profileId is required" }, { status: 400 });
  }

  const isVerification = purpose === "verification";
  const bucket = isVerification ? "verification-documents" : "profile-media";
  const allowedMimes = isVerification ? PRIVATE_DOC_MIMES : PUBLIC_IMAGE_MIMES;
  const maxBytes = isVerification ? 10 * 1024 * 1024 : 5 * 1024 * 1024;

  if (!allowedMimes.has(file.type)) {
    return NextResponse.json(
      { error: `Unsupported file type: ${file.type}` },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > maxBytes) {
    return NextResponse.json(
      { error: `File size must be under ${Math.round(maxBytes / (1024 * 1024))} MB` },
      { status: 400 }
    );
  }

  const admin = await getUploadDbClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, owner_user_id, editorial_status")
    .eq("id", profileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || (profile.owner_user_id !== ctx.userId && !ctx.isAdmin)) {
    return NextResponse.json({ error: "Profile access denied" }, { status: 403 });
  }

  let stagedEditReqId: string | null = null;
  let stagedGalleryCount: number | null = null;

  if (!isVerification && !ctx.isAdmin && profile.editorial_status === "approved") {
    const activeReq = await getActiveProfileEditRequest(admin, profileId);
    if (!activeReq || !UNLOCKED_EDIT_REQUEST_STATUSES.includes(activeReq.status)) {
      return NextResponse.json(
        { error: `Media cannot be uploaded while profile editorial status is '${profile.editorial_status}'.` },
        { status: 409 }
      );
    }
    stagedEditReqId = activeReq.id;
    const stagedMediaList = activeReq.staged_snapshot_json?.media;
    if (Array.isArray(stagedMediaList)) {
      stagedGalleryCount = stagedMediaList.filter((m) => m.media_type === "gallery").length;
    }
  } else if (!isVerification && !ctx.isAdmin && !["draft", "changes_requested"].includes(profile.editorial_status)) {
    return NextResponse.json(
      { error: `Media cannot be uploaded while profile editorial status is '${profile.editorial_status}'.` },
      { status: 409 }
    );
  }

  // Enforce Free vs Premium profile media limits (Free: profile photo/logo + cover banner; Premium: gallery photos)
  if (!isVerification && !ctx.isEditorialStaff && purpose === "gallery") {
    const entitlement = await getUserAccountEntitlement(ctx.userId, {
      client: admin,
      isEditorialStaff: ctx.isEditorialStaff,
      isAdmin: ctx.isAdmin,
    });
    if (!entitlement.canUploadAdditionalMedia) {
      return NextResponse.json(
        {
          error:
            "Free accounts allow profile photo/logo and cover banner upload only. Upgrade to Premium to upload gallery photos.",
        },
        { status: 403 }
      );
    }

    let currentGalleryCount = stagedGalleryCount;
    if (currentGalleryCount === null) {
      const { count: existingGalleryCount } = await admin
        .from("profile_media")
        .select("id", { count: "exact", head: true })
        .eq("profile_id", profileId)
        .eq("media_type", "gallery");
      currentGalleryCount = existingGalleryCount ?? 0;
    }

    if (currentGalleryCount >= entitlement.maxGalleryImages) {
      return NextResponse.json(
        {
          error: `Maximum gallery limit (${entitlement.maxGalleryImages} images) reached for your plan.`,
        },
        { status: 403 }
      );
    }
  }

  const ext = MIME_TO_EXT[file.type] ?? "bin";
  const safeName = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const storagePath = `${ctx.userId}/${profileId}/${purpose}/${safeName}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadErr } = await admin.storage
    .from(bucket)
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    console.error("[POST /api/upload] Storage upload error:", uploadErr);
    return NextResponse.json(
      { error: "Failed to upload file to storage" },
      { status: 500 }
    );
  }

  if (isVerification || purpose === "section_item") {
    const {
      data: { publicUrl },
    } = admin.storage.from(bucket).getPublicUrl(storagePath);

    return NextResponse.json({
      bucket,
      storagePath,
      ...(purpose === "section_item" ? { publicUrl } : {}),
      fileName: file.name,
      mimeType: file.type,
      fileSizeBytes: file.size,
    });
  }

  // When uploading during an authorized post-approval staged edit, NEVER overwrite live profile_media or live profiles!
  if (stagedEditReqId) {
    const {
      data: { publicUrl },
    } = admin.storage.from(bucket).getPublicUrl(storagePath);
    const mediaType = purpose === "logo" || purpose === "cover" ? purpose : "gallery";

    return NextResponse.json({
      bucket,
      storagePath,
      publicUrl,
      staged: true,
      media: {
        id: crypto.randomUUID(),
        profile_id: profileId,
        media_type: mediaType,
        storage_bucket: bucket,
        storage_path: storagePath,
        public_url: publicUrl,
        alt_text: file.name,
        sort_order: stagedGalleryCount ?? 0,
        mime_type: file.type,
        file_size_bytes: file.size,
      },
    });
  }

  if (!isVerification && !ctx.isAdmin) {
    const { data: lockedProfile } = await admin
      .from("profiles")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", profileId)
      .eq("owner_user_id", ctx.userId)
      .in("editorial_status", ["draft", "changes_requested"])
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (!lockedProfile) {
      await admin.storage.from(bucket).remove([storagePath]);
      return NextResponse.json(
        { error: "Profile state changed and media uploads are no longer permitted." },
        { status: 409 }
      );
    }
  }

  const {
    data: { publicUrl },
  } = admin.storage.from(bucket).getPublicUrl(storagePath);

  const mediaType = purpose === "logo" || purpose === "cover" ? purpose : "gallery";

  const { data: mediaRecord, error: mediaErr } = await admin
    .from("profile_media")
    .insert({
      profile_id: profileId,
      media_type: mediaType,
      storage_bucket: bucket,
      storage_path: storagePath,
      public_url: publicUrl,
      alt_text: file.name,
      mime_type: file.type,
      file_size_bytes: file.size,
      uploaded_by: ctx.userId,
    })
    .select("*")
    .single();

  if (mediaErr || !mediaRecord) {
    console.error("[POST /api/upload] profile_media insert error:", mediaErr);
    await admin.storage.from(bucket).remove([storagePath]);
    return NextResponse.json(
      { error: "Failed to persist uploaded media record" },
      { status: 500 }
    );
  }

  if (mediaType === "logo" || mediaType === "cover") {
    const urlColumn = mediaType === "logo" ? "logo_url" : "cover_url";
    const { error: profImgErr } = await admin
      .from("profiles")
      .update({ [urlColumn]: publicUrl })
      .eq("id", profileId);
    if (profImgErr) {
      console.error("[POST /api/upload] Failed updating profile image column:", profImgErr);
    }
  }

  return NextResponse.json({
    bucket,
    storagePath,
    publicUrl,
    media: mediaRecord,
  });
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const mediaId = String(searchParams.get("mediaId") ?? "").trim();
  const profileId = String(searchParams.get("profileId") ?? "").trim();

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(mediaId) || !uuidRe.test(profileId)) {
    return NextResponse.json({ error: "Valid mediaId and profileId are required" }, { status: 400 });
  }

  const db = await getUploadDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id, editorial_status")
    .eq("id", profileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || (profile.owner_user_id !== ctx.userId && !ctx.isAdmin)) {
    return NextResponse.json({ error: "Profile access denied" }, { status: 403 });
  }

  if (!ctx.isAdmin && !["draft", "changes_requested"].includes(profile.editorial_status)) {
    return NextResponse.json(
      { error: `Media cannot be deleted while profile editorial status is '${profile.editorial_status}'.` },
      { status: 409 }
    );
  }

  const { data: mediaRow } = await db
    .from("profile_media")
    .select("id, storage_bucket, storage_path")
    .eq("id", mediaId)
    .eq("profile_id", profileId)
    .maybeSingle();

  if (!mediaRow) {
    return NextResponse.json({ error: "Media item not found" }, { status: 404 });
  }

  if (mediaRow.storage_bucket && mediaRow.storage_path) {
    await db.storage.from(mediaRow.storage_bucket).remove([mediaRow.storage_path]);
  }

  const { error: delErr } = await db
    .from("profile_media")
    .delete()
    .eq("id", mediaId)
    .eq("profile_id", profileId);

  if (delErr) {
    console.error("[DELETE /api/upload] profile_media delete error:", delErr);
    return NextResponse.json(
      { error: "Failed to delete media record" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, deletedId: mediaId });
}
