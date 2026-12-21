import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import {
  getPublicProfileEntitlementStatus,
  redactPublicProfileForEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import { PublicProfileView } from "@/components/public/profile-view";
import { Button } from "@/components/ui/button";
import type {
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ContributorProfilePreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*, category:categories(*)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || (profile.owner_user_id !== ctx.userId && !ctx.isEditorialStaff)) {
    notFound();
  }

  const [{ data: fieldValues }, { data: sections }, { data: media }] = await Promise.all([
    supabase
      .from("profile_field_values")
      .select("*, field:category_fields(*)")
      .eq("profile_id", id),
    supabase.from("profile_sections").select("*").eq("profile_id", id).order("sort_order"),
    supabase.from("profile_media").select("*").eq("profile_id", id).order("sort_order"),
  ]);

  const cat = (Array.isArray(profile.category) ? profile.category[0] : profile.category) as Category;
  const entitlement = await getPublicProfileEntitlementStatus({
    profileId: id,
    categorySlug: cat?.slug,
    ownerUserId: profile.owner_user_id,
    db: supabase,
  });
  const previewProfile = redactPublicProfileForEntitlement(
    profile as Profile,
    entitlement.canDisplayPremiumContact
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/profiles/${id}/edit`}>
            <ArrowLeft className="h-4 w-4" /> Back to Editor
          </Link>
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <PublicProfileView
          profile={previewProfile}
          category={cat}
          fieldValues={(fieldValues as Array<ProfileFieldValue & { field?: CategoryField }>) ?? []}
          sections={(sections as ProfileSection[]) ?? []}
          media={(media as ProfileMedia[]) ?? []}
          canDisplayPremiumContact={entitlement.canDisplayPremiumContact}
          accountType={entitlement.accountType}
          isPremiumActive={entitlement.isPremiumActive}
          isPreview
        />
      </div>
    </div>
  );
}
