import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { isValidRegistrationStoragePath } from "@/lib/profiles/brand-registrations";
import { isSupabaseConfigured } from "@/lib/utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Storage not configured" }, { status: 503 });
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid profile ID" }, { status: 400 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const path = String(searchParams.get("path") ?? "").trim();
  if (!path) {
    return NextResponse.json({ error: "Document path is required" }, { status: 400 });
  }

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const { data: profile } = await db
    .from("profiles")
    .select("id, owner_user_id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }

  const isOwner = profile.owner_user_id === ctx.userId;
  if (!isOwner && !ctx.isEditorialStaff) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isValidRegistrationStoragePath(path, profile.owner_user_id, id)) {
    return NextResponse.json({ error: "Invalid supporting document path" }, { status: 400 });
  }

  // Non-owner editorial staff may only access documents attached to saved registration rows
  if (!isOwner) {
    const { data: regRow } = await db
      .from("brand_registrations")
      .select("id")
      .eq("brand_profile_id", id)
      .eq("supporting_document_path", path)
      .maybeSingle();

    if (!regRow) {
      return NextResponse.json({ error: "Supporting document not found" }, { status: 404 });
    }
  }

  const { data, error } = await db.storage
    .from("verification-documents")
    .createSignedUrl(path, 120);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Could not generate signed URL" }, { status: 500 });
  }

  return NextResponse.redirect(data.signedUrl);
}
