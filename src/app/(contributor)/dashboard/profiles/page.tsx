import Link from "next/link";
import { PlusCircle } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { createClient } from "@/lib/supabase/server";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EditorialStatusBadge,
  PaymentStatusBadge,
  PublicationStatusBadge,
  SubscriptionStatusBadge,
  VerificationStatusBadge,
} from "@/components/shared/status-badges";
import type { ProfileEditRequestRecord, ProfileWithCategory } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorProfilesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter } = await searchParams;
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  let query = supabase
    .from("profiles")
    .select(
      "id, biznex_id, display_name, editorial_status, publication_status, payment_status, verification_status, subscription_status, updated_at, category:categories(singular_name, slug)"
    )
    .eq("owner_user_id", ctx.userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (filter && filter !== "all") {
    query = query.eq("editorial_status", filter);
  }

  const [{ data }, { data: editReqRows }] = await Promise.all([
    query,
    supabase
      .from("profile_edit_requests")
      .select("*")
      .eq("contributor_id", ctx.userId)
      .order("created_at", { ascending: false }),
  ]);

  const profiles = ((data ?? []) as unknown as ProfileWithCategory[]).map((p) => ({
    ...p,
    category: Array.isArray(p.category) ? p.category[0] : p.category,
  }));

  const latestReqByProfile = new Map<string, ProfileEditRequestRecord>();
  for (const r of (editReqRows as ProfileEditRequestRecord[] | null) ?? []) {
    if (!latestReqByProfile.has(r.profile_id)) {
      latestReqByProfile.set(r.profile_id, r);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">My Profiles</h1>
          <p className="text-sm text-slate-600">
            Create, edit, submit, and monitor multiple profiles across all five categories.
          </p>
        </div>
        <Button asChild variant="royal">
          <Link href="/dashboard/profiles/new">
            <PlusCircle className="h-4 w-4" />
            New Profile
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: "All" },
          { key: "draft", label: "Drafts" },
          { key: "submitted", label: "Submitted" },
          { key: "under_review", label: "Under Review" },
          { key: "changes_requested", label: "Changes Requested" },
          { key: "approved", label: "Approved" },
        ].map((tab) => (
          <Link
            key={tab.key}
            href={`/dashboard/profiles${tab.key === "all" ? "" : `?filter=${tab.key}`}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              (filter || "all") === tab.key
                ? "bg-navy-800 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{profiles.length} Profile(s)</CardTitle>
        </CardHeader>
        <CardContent>
          {profiles.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No profiles match this filter.
            </p>
          ) : (
            <div className="space-y-4">
              {profiles.map((p) => {
                const latestEditReq = latestReqByProfile.get(p.id) ?? null;
                const editStatus = resolveContributorProfileEditStatus(
                  p.editorial_status,
                  latestEditReq
                );
                return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-lg font-semibold text-navy-900">
                        {p.display_name}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                        {p.biznex_id}
                      </span>
                      <span className="text-xs font-medium text-royal-600">
                        {p.category?.singular_name}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <EditorialStatusBadge status={p.editorial_status} />
                      <PublicationStatusBadge status={p.publication_status} />
                      <PaymentStatusBadge status={p.payment_status} />
                      <VerificationStatusBadge status={p.verification_status} />
                      <SubscriptionStatusBadge status={p.subscription_status} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <ProfileEditRequestControls
                      profileId={p.id}
                      displayName={p.display_name}
                      biznexId={p.biznex_id}
                      editorialStatus={p.editorial_status}
                      latestRequest={latestEditReq}
                      compact
                    />
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/profiles/${p.id}/preview`}>Preview</Link>
                    </Button>
                    <Button asChild variant="royal" size="sm">
                      <Link href={`/dashboard/profiles/${p.id}/edit`}>
                        {editStatus.isStagedEdit
                          ? "Edit Updated Profile"
                          : ["draft", "changes_requested"].includes(p.editorial_status)
                          ? "Edit & Submit"
                          : "View Status"}
                      </Link>
                    </Button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
