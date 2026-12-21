import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { validateImageMagicBytes } from "@/lib/articles/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const ALLOWED_PROOF_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function isPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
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
  const rl = await checkRateLimit(`sub:proof:${ctx.userId}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Upload rate limit exceeded." }, { status: 429 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Payment proof file is required." }, { status: 400 });
  }

  if (!ALLOWED_PROOF_MIMES.has(file.type)) {
    return NextResponse.json(
      { error: "Unsupported format. Upload PNG, JPEG, WebP, or PDF." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_PROOF_BYTES) {
    return NextResponse.json(
      { error: "Payment proof must be smaller than 5 MB." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.type === "application/pdf") {
    if (!isPdfMagicBytes(bytes)) {
      return NextResponse.json({ error: "Invalid PDF file signature." }, { status: 400 });
    }
  } else {
    const check = validateImageMagicBytes(bytes, file.type);
    if (!check.valid) {
      return NextResponse.json(
        { error: check.reason || "Invalid payment proof image signature." },
        { status: 400 }
      );
    }
  }

  let storageDb;
  try {
    storageDb = createAdminClient();
  } catch {
    storageDb = await createClient();
  }

  const ext = MIME_TO_EXT[file.type] ?? "bin";
  const safeName = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const storagePath = `${ctx.userId}/payment-proof/${safeName}`;

  const { error: uploadErr } = await storageDb.storage
    .from("verification-documents")
    .upload(storagePath, Buffer.from(bytes), {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    console.error("[POST /api/subscription-requests/proof] Upload failed:", uploadErr.message);
    return NextResponse.json(
      { error: "Failed to upload payment proof to private storage." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    storagePath,
    fileName: file.name,
  });
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const storagePath = (searchParams.get("path") ?? "").trim();

  if (
    !storagePath ||
    storagePath.includes("..") ||
    storagePath.startsWith("/") ||
    !storagePath.includes("/payment-proof/")
  ) {
    return NextResponse.json({ error: "Invalid proof storage path." }, { status: 400 });
  }

  const ownerPrefix = `${ctx.userId}/payment-proof/`;
  if (!ctx.isAdmin && !storagePath.startsWith(ownerPrefix)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let storageDb;
  try {
    storageDb = createAdminClient();
  } catch {
    storageDb = await createClient();
  }

  const { data, error } = await storageDb.storage
    .from("verification-documents")
    .createSignedUrl(storagePath, 120);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Unable to create signed proof URL." }, { status: 404 });
  }

  return NextResponse.json({ signedUrl: data.signedUrl });
}
