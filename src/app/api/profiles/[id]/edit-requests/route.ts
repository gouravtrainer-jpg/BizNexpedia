import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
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

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  return NextResponse.json(
    {
      error:
        "Direct profile editing is enabled. Administrator approval of an edit request is no longer required.",
    },
    { status: 410 }
  );
}
