import Link from "next/link";
import { PlusCircle } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getConfiguredAppUrl } from "@/lib/profiles/sharing";
import {
  getUserAccountEntitlement,
  isProfileEntitledToPremiumBadge,
} from "@/lib/subscriptions/account-entitlements";
import { createClient } from "@/lib/supabase/server";
import {
  ContributorProfileCard,
  type ContributorProfileCardData,
} from "@/components/dashboard/contributor-profile-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ProfileEditRequestRecord, SubscriptionRecord } from "@/types/database";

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
      "id, slug, biznex_id, display_name, tagline, primary_industry_or_role, city, state, country, logo_url, cover_url, editorial_status, publication_status, payment_status, verification_status, subscription_status, updated_at, category:categories(singular_name, slug)"
    )
    .eq("owner_user_id", ctx.userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (filter && filter !== "all") {
    query = query.eq("editorial_status", filter);
  }

  const [{ data }, { data: editReqRows }, { data: legacySubsRows }, entitlement] =
    await Promise.all([
      query,
      supabase
        .from("profile_edit_requests")
        .select("*")
        .eq("contributor_id", ctx.userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("subscriptions")
        .select("profile_id, status, ends_at")
        .eq("user_id", ctx.userId)
        .order("ends_at", { ascending: false }),
      getUserAccountEntitlement(ctx.userId, {
        client: supabase,
        isEditorialStaff: ctx.isEditorialStaff,
        isAdmin: ctx.isAdmin,
      }),
    ]);

  const profiles = ((data ?? []) as unknown as ContributorProfileCardData[]).map(
    (p) => ({
      ...p,
      category: Array.isArray(p.category) ? p.category[0] : p.category,
    })
  );

  const latestReqByProfile = new Map<string, ProfileEditRequestRecord>();
  for (const r of (editReqRows as ProfileEditRequestRecord[] | null) ?? []) {
    if (!latestReqByProfile.has(r.profile_id)) {
      latestReqByProfile.set(r.profile_id, r);
    }
  }

  const subsByProfile = new Map<string, Array<Pick<SubscriptionRecord, "status" | "ends_at">>>();
  for (const sub of (legacySubsRows as Array<Pick<SubscriptionRecord, "profile_id" | "status" | "ends_at">> | null) ?? []) {
    if (!sub.profile_id) continue;
    const list = subsByProfile.get(sub.profile_id) ?? [];
    list.push({ status: sub.status, ends_at: sub.ends_at });
    subsByProfile.set(sub.profile_id, list);
  }

  const configuredAppUrl = getConfiguredAppUrl();

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            My Profiles
          </h1>
          <p className="text-sm text-slate-600">
            Preview, manage, track editorial status, and share your published BizNexpedia profiles.
          </p>
        </div>
        <Button asChild variant="royal">
          <Link href="/dashboard/profiles/new">
            <PlusCircle className="h-4 w-4" />
            New Profile
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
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

        <span className="text-xs font-medium text-slate-500">
          Showing {profiles.length} {profiles.length === 1 ? "profile" : "profiles"}
        </span>
      </div>

      {profiles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No profiles match this filter yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Create a new Individual, Business, Brand, Organisation, or Institution profile to get started.
            </p>
            <Button asChild variant="royal" size="sm" className="mt-4">
              <Link href="/dashboard/profiles/new">
                <PlusCircle className="h-4 w-4" />
                Create Profile
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {profiles.map((profile) => {
            const isPremiumCard = isProfileEntitledToPremiumBadge({
              accountIsPremiumActive: entitlement.isPremiumActive,
              profileSubscriptions: subsByProfile.get(profile.id),
            });

            return (
              <ContributorProfileCard
                key={profile.id}
                profile={profile}
                latestEditReq={latestReqByProfile.get(profile.id) ?? null}
                isAccountPremium={isPremiumCard}
                appUrl={configuredAppUrl}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
