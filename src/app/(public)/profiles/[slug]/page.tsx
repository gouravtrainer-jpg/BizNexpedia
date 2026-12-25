import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getPublicProfileEntitlementStatus,
  redactPublicProfileForEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import { isSupabaseConfigured } from "@/lib/utils";
import { PublicProfileView } from "@/components/public/profile-view";
import { ProfileViewTracker } from "@/components/public/profile-view-tracker";
import type {
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
} from "@/types/database";

export const dynamic = "force-dynamic";

async function fetchPublishedProfileBySlug(slug: string) {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data: rpcRows, error: rpcErr } = await supabase.rpc(
    "get_public_profile_by_slug",
    { p_slug: slug }
  );

  const rawRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
  if (rpcErr || !rawRow) return null;

  const { category_json: categoryObj, ...profileData } = rawRow as Record<string, unknown> & {
    id: string;
    category_json?: Category;
  };

  const [{ data: fieldValues }, { data: sections }, { data: media }] = await Promise.all([
    supabase
      .from("profile_field_values")
      .select("*, field:category_fields(*)")
      .eq("profile_id", profileData.id),
    supabase
      .from("profile_sections")
      .select("*")
      .eq("profile_id", profileData.id)
      .eq("is_visible", true)
      .order("sort_order"),
    supabase
      .from("profile_media")
      .select("*")
      .eq("profile_id", profileData.id)
      .order("sort_order"),
  ]);

  return {
    profile: profileData as unknown as Profile,
    category: (categoryObj ?? null) as Category,
    fieldValues: (fieldValues as unknown as Array<ProfileFieldValue & { field?: CategoryField }>) ?? [],
    sections: (sections as ProfileSection[]) ?? [],
    media: (media as ProfileMedia[]) ?? [],
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await fetchPublishedProfileBySlug(slug);
  if (!data) {
    return { title: "Profile Not Found" };
  }

  const { profile, category } = data;
  const title = profile.seo_title || `${profile.display_name} (${category?.singular_name || "Profile"})`;
  const description =
    profile.seo_description ||
    profile.tagline ||
    profile.overview.slice(0, 155) ||
    `${profile.display_name} on BizNexpedia`;

  return {
    title,
    description,
    alternates: {
      canonical: `/profiles/${profile.slug}`,
    },
    openGraph: {
      title,
      description,
      type: "profile",
      url: `/profiles/${profile.slug}`,
      images: profile.cover_url
        ? [{ url: profile.cover_url }]
        : profile.logo_url
        ? [{ url: profile.logo_url }]
        : undefined,
    },
  };
}

export default async function PublicProfileDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await fetchPublishedProfileBySlug(slug);

  if (!data) {
    notFound();
  }

  const { profile, category, fieldValues, sections, media } = data;
  const entitlement = await getPublicProfileEntitlementStatus({
    profileId: profile.id,
    categorySlug: category?.slug,
  });
  const displayProfile = redactPublicProfileForEntitlement(
    profile,
    entitlement.canDisplayPremiumContact
  );

  const schemaType =
    category?.slug === "doctor"
      ? "Physician"
      : category?.slug === "individual"
      ? "Person"
      : category?.slug === "institution"
      ? "EducationalOrganization"
      : "Organization";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": schemaType,
    name: displayProfile.display_name,
    description: displayProfile.overview || displayProfile.tagline,
    identifier: displayProfile.biznex_id,
    url: entitlement.canDisplayPremiumContact ? displayProfile.website_url || undefined : undefined,
    address: {
      "@type": "PostalAddress",
      addressLocality: displayProfile.city,
      addressRegion: displayProfile.state,
      postalCode: entitlement.canDisplayPremiumContact
        ? displayProfile.pin_code || undefined
        : undefined,
      addressCountry: displayProfile.country || "India",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ProfileViewTracker profileId={profile.id} />
      <PublicProfileView
        profile={displayProfile}
        category={category}
        fieldValues={fieldValues}
        sections={sections}
        media={media}
        canDisplayPremiumContact={entitlement.canDisplayPremiumContact}
        accountType={entitlement.accountType}
        isPremiumActive={entitlement.isPremiumActive}
      />
    </>
  );
}
