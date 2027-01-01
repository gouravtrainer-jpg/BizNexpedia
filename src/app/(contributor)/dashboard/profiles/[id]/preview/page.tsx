import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Globe, Lock } from "lucide-react";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import {
  buildPublicProfileUrl,
  getConfiguredAppUrl,
  isProfileEligibleForPublicSharing,
} from "@/lib/profiles/sharing";
import { createClient } from "@/lib/supabase/server";
import {
  getLatestProfileVerifiedDate,
  getPublicProfileEntitlementStatus,
  redactPublicProfileForEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import { PublicProfileView } from "@/components/public/profile-view";
import { ProfileShareDialog } from "@/components/shared/profile-share-dialog";
import { EditorialStatusBadge, PublicationStatusBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  BrandRegistrationRecord,
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";
import { toPublicBrandRegistration } from "@/lib/profiles/brand-registrations";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const ctx = await requireAuthenticatedUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, tagline, overview, seo_title, seo_description, owner_user_id, category:categories(singular_name)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile || (profile.owner_user_id !== ctx.userId && !ctx.isEditorialStaff)) {
    return {
      title: "Profile Preview",
      robots: { index: false, follow: false },
    };
  }

  const cat = Array.isArray(profile.category) ? profile.category[0] : profile.category;
  const catName = (cat as { singular_name?: string } | null)?.singular_name || "Profile";
  const resolvedTitle = profile.seo_title || `${profile.display_name} (${catName})`;
  const resolvedDescription =
    profile.seo_description ||
    profile.tagline ||
    profile.overview?.slice(0, 155) ||
    `${profile.display_name} preview on BizNexpedia`;

  return {
    title: `Preview: ${resolvedTitle}`,
    description: resolvedDescription,
    robots: { index: false, follow: false },
  };
}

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

  const [{ data: fieldValues }, { data: sections }, { data: media }, { data: regRows }] = await Promise.all([
    supabase
      .from("profile_field_values")
      .select("*, field:category_fields(*)")
      .eq("profile_id", id),
    supabase.from("profile_sections").select("*").eq("profile_id", id).order("sort_order"),
    supabase.from("profile_media").select("*").eq("profile_id", id).order("sort_order"),
    supabase.from("brand_registrations").select("*").eq("brand_profile_id", id).order("sort_order"),
  ]);

  const cat = (Array.isArray(profile.category) ? profile.category[0] : profile.category) as Category;
  const [entitlement, lastVerifiedDate] = await Promise.all([
    getPublicProfileEntitlementStatus({
      profileId: id,
      categorySlug: cat?.slug,
      ownerUserId: profile.owner_user_id,
      db: supabase,
    }),
    getLatestProfileVerifiedDate(id, profile.verification_status),
  ]);
  const previewProfile = redactPublicProfileForEntitlement(
    profile as Profile,
    entitlement.canDisplayPremiumContact
  );

  const shareEligible = isProfileEligibleForPublicSharing(previewProfile);
  const configuredAppUrl = getConfiguredAppUrl();
  const canonicalPreviewUrl = previewProfile.slug
    ? buildPublicProfileUrl(previewProfile.slug, configuredAppUrl)
    : `${configuredAppUrl}/profiles/...`;

  const resolvedSeoTitle =
    previewProfile.seo_title ||
    `${previewProfile.display_name} (${cat?.singular_name || "Profile"})`;
  const resolvedSeoDescription =
    previewProfile.seo_description ||
    previewProfile.tagline ||
    previewProfile.overview?.slice(0, 155) ||
    `${previewProfile.display_name} on BizNexpedia`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/profiles">
              <ArrowLeft className="h-4 w-4" /> My Profiles
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/profiles/${id}/edit`}>Back to Editor</Link>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <EditorialStatusBadge status={previewProfile.editorial_status} />
          <PublicationStatusBadge status={previewProfile.publication_status} />

          {shareEligible ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/profiles/${previewProfile.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Globe className="h-3.5 w-3.5" />
                  View Profile
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </Link>
              </Button>
              <ProfileShareDialog
                displayName={previewProfile.display_name}
                slug={previewProfile.slug}
                tagline={previewProfile.tagline}
                logoUrl={previewProfile.logo_url}
                biznexId={previewProfile.biznex_id}
                categoryName={cat?.singular_name}
                accountType={entitlement.accountType}
                isPremiumActive={entitlement.isPremiumActive}
                editorialStatus={previewProfile.editorial_status}
                publicationStatus={previewProfile.publication_status}
                appUrl={configuredAppUrl}
                buttonVariant="royal"
                buttonLabel="Share Profile"
              />
            </>
          ) : (
            <Badge variant="neutral" className="gap-1">
              <Lock className="h-3 w-3" />
              Private Preview Only
            </Badge>
          )}
        </div>
      </div>

      <div className="overflow-x-clip rounded-xl border border-slate-200 bg-white shadow-sm">
        <PublicProfileView
          profile={previewProfile}
          category={cat}
          fieldValues={(fieldValues as Array<ProfileFieldValue & { field?: CategoryField }>) ?? []}
          sections={(sections as ProfileSection[]) ?? []}
          media={(media as ProfileMedia[]) ?? []}
          brandRegistrations={((regRows as BrandRegistrationRecord[]) ?? [])
            .filter((r) => r.verification_status !== "rejected" && Boolean(r.registration_number?.trim()))
            .map(toPublicBrandRegistration)}
          canDisplayPremiumContact={entitlement.canDisplayPremiumContact}
          accountType={entitlement.accountType}
          isPremiumActive={entitlement.isPremiumActive}
          lastVerifiedDate={lastVerifiedDate}
          isPreview
        />
      </div>

      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-navy-900">
            Search &amp; SEO Metadata Preview
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          <p className="font-mono text-xs text-emerald-700">{canonicalPreviewUrl}</p>
          <p className="font-medium text-royal-700">{resolvedSeoTitle}</p>
          <p className="text-xs leading-relaxed text-slate-600">
            {resolvedSeoDescription}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
