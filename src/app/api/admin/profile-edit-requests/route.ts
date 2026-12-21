import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaffApi } from "@/lib/auth/rbac";
import { isSupabaseConfigured } from "@/lib/utils";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const auth = await requireStaffApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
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

  const { data, error } = await admin
    .from("profile_edit_requests")
    .select(
      "*, profile:profiles!profile_edit_requests_profile_id_fkey(id, biznex_id, slug, display_name, editorial_status, publication_status, updated_at, category:categories(singular_name, slug)), contributor:user_profiles!profile_edit_requests_contributor_id_fkey(id, full_name, email)"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.error("[GET /api/admin/profile-edit-requests] Query error:", error);
    return NextResponse.json({ error: "Failed to load profile edit requests." }, { status: 500 });
  }

  const rows = data ?? [];
  const stats = {
    pendingEditRequests: rows.filter((r) => r.status === "pending").length,
    approvedEditRequests: rows.filter((r) => r.status === "approved").length,
    rejectedEditRequests: rows.filter((r) => r.status === "rejected" || r.status === "reapproval_rejected").length,
    awaitingReapproval: rows.filter((r) => r.status === "submitted" || r.status === "under_review").length,
  };

  const url = new URL(request.url);
  const statusFilter = (url.searchParams.get("status") ?? "").trim();
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (statusFilter === "awaiting_reapproval") {
      if (r.status !== "submitted" && r.status !== "under_review") return false;
    } else if (statusFilter && r.status !== statusFilter) {
      return false;
    }

    if (q) {
      const prof = Array.isArray(r.profile) ? r.profile[0] : r.profile;
      const contrib = Array.isArray(r.contributor) ? r.contributor[0] : r.contributor;
      const hay = [
        (prof as { display_name?: string } | null)?.display_name ?? "",
        (prof as { biznex_id?: string } | null)?.biznex_id ?? "",
        (contrib as { full_name?: string } | null)?.full_name ?? "",
        (contrib as { email?: string } | null)?.email ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return NextResponse.json({ requests: filtered, stats });
}
