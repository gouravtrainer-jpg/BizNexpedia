import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { validateImageMagicBytes } from "@/lib/articles/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function extractOwnedAvatarStoragePath(publicUrl: string | null | undefined, userId: string): string | null {
  if (!publicUrl) return null;
  const marker = `/profile-media/${userId}/account-avatar/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rel = `${userId}/account-avatar/${publicUrl.slice(idx + marker.length).split("?")[0]}`;
  if (rel.includes("..") || rel.startsWith("/")) return null;
  return rel;
}

async function getAvatarClients() {
  const sessionClient = await createClient();
  try {
    return { storageDb: createAdminClient(), profileDb: createAdminClient(), sessionClient };
  } catch {
    return { storageDb: sessionClient, profileDb: sessionClient, sessionClient };
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`account:avatar:${ctx.userId}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many avatar upload attempts. Please wait." },
      { status: 429 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Profile image file is required." }, { status: 400 });
  }

  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return NextResponse.json(
      { error: "Unsupported image type. Upload PNG, JPEG, or WebP." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json(
      { error: "Profile photo must be smaller than 5 MB." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sigCheck = validateImageMagicBytes(bytes, file.type);
  if (!sigCheck.valid) {
    return NextResponse.json(
      { error: sigCheck.reason || "Invalid image signature." },
      { status: 400 }
    );
  }

  const { storageDb, profileDb, sessionClient } = await getAvatarClients();
  const previousPath = extractOwnedAvatarStoragePath(ctx.profile?.avatar_url, ctx.userId);

  const ext = MIME_TO_EXT[file.type] ?? "jpg";
  const safeName = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const storagePath = `${ctx.userId}/account-avatar/${safeName}`;

  const { error: uploadErr } = await storageDb.storage
    .from("profile-media")
    .upload(storagePath, Buffer.from(bytes), {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    console.error("[POST /api/account/avatar] Storage upload failed:", uploadErr.message);
    return NextResponse.json(
      { error: "Failed to upload profile photo to storage." },
      { status: 500 }
    );
  }

  const {
    data: { publicUrl },
  } = storageDb.storage.from("profile-media").getPublicUrl(storagePath);

  const { error: updateErr } = await profileDb
    .from("user_profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", ctx.userId);

  if (updateErr) {
    await storageDb.storage.from("profile-media").remove([storagePath]).catch(() => null);
    console.error("[POST /api/account/avatar] Profile update failed:", updateErr.message);
    return NextResponse.json(
      { error: "Uploaded photo could not be linked to your account." },
      { status: 500 }
    );
  }

  if (typeof sessionClient.auth?.updateUser === "function") {
    await sessionClient.auth
      .updateUser({ data: { avatar_url: publicUrl } })
      .catch(() => null);
  }

  if (previousPath && previousPath !== storagePath) {
    await storageDb.storage.from("profile-media").remove([previousPath]).catch(() => null);
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.roles[0] ?? "contributor",
    action: "account.avatar.updated",
    entityType: "user_profiles",
    entityId: ctx.userId,
    details: { storagePath },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true, avatarUrl: publicUrl });
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`account:avatar:del:${ctx.userId}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many avatar update requests. Please wait." },
      { status: 429 }
    );
  }

  const { storageDb, profileDb, sessionClient } = await getAvatarClients();
  const previousPath = extractOwnedAvatarStoragePath(ctx.profile?.avatar_url, ctx.userId);

  const { error: updateErr } = await profileDb
    .from("user_profiles")
    .update({ avatar_url: null })
    .eq("id", ctx.userId);

  if (updateErr) {
    console.error("[DELETE /api/account/avatar] Profile clear failed:", updateErr.message);
    return NextResponse.json(
      { error: "Unable to restore default avatar right now." },
      { status: 500 }
    );
  }

  if (typeof sessionClient.auth?.updateUser === "function") {
    await sessionClient.auth
      .updateUser({ data: { avatar_url: null } })
      .catch(() => null);
  }

  if (previousPath) {
    await storageDb.storage.from("profile-media").remove([previousPath]).catch(() => null);
  }

  await logAuditEvent({
    actorId: ctx.userId,
    actorRole: ctx.roles[0] ?? "contributor",
    action: "account.avatar.removed",
    entityType: "user_profiles",
    entityId: ctx.userId,
    details: { removedPath: previousPath },
    ipAddress: ip,
  });

  return NextResponse.json({ ok: true, avatarUrl: null });
}
