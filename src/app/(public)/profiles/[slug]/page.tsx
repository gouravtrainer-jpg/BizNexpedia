import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getRelatedPublishedProfiles } from "@/lib/data/public-profiles";
import {
  getLatestProfileVerifiedDate,
  getPublicProfileEntitlementStatus,
  getViewerProfileReviewEligibility,
  redactPublicProfileForEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import { sanitizeExternalUrl, isSupabaseConfigured } from "@/lib/utils";
import {
  buildBreadcrumbJsonLd,
  buildProfileDescription,
  buildProfileJsonLd,
  normalizePageTitle,
  serializeJsonLd,
} from "@/lib/seo";
import { PublicProfileView } from "@/components/public/profile-view";
import { ProfileViewTracker } from "@/components/public/profile-view-tracker";
import type {
  Category,
  CategoryField,
  Profile,
  ProfileFieldValue,
  ProfileMedia,
  ProfileSection,
  PublicBrandRegistration,
  PublicProfileReview,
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

  const { profile, category, fieldValues } = data;
  const fvMap = new Map<string, string>();
  let keywords: string[] | undefined;
  for (const fv of fieldValues) {
    const k = fv.field?.field_key;
    if (!k) continue;
    if (k === "seo_keywords") {
      if (Array.isArray(fv.value_json)) {
        const list = (fv.value_json as unknown[])
          .map((item) => String(item).trim())
          .filter(Boolean);
        if (list.length > 0) keywords = list;
      } else if (typeof fv.value_text === "string" && fv.value_text.trim()) {
        const list = fv.value_text
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        if (list.length > 0) keywords = list;
      }
      continue;
    }
    if (typeof fv.value_text === "string" && fv.value_text.trim()) {
      fvMap.set(k, fv.value_text.trim());
    }
  }
  const customCanonical = sanitizeExternalUrl(fvMap.get("canonical_url"));
  const customOgImage = sanitizeExternalUrl(fvMap.get("og_image_url"));

  const rawTitle =
    profile.seo_title || `${profile.display_name} (${category?.singular_name || "Profile"})`;
  const title = normalizePageTitle(rawTitle);
  const fullTitle = `${title} | BizNexpedia`;
  const description = buildProfileDescription({
    displayName: profile.display_name,
    categoryName: category?.singular_name,
    tagline: profile.tagline,
    overview: profile.overview,
    city: profile.city,
    state: profile.state,
    seoDescription: profile.seo_description,
  });
  const canonicalUrl = customCanonical || `/profiles/${profile.slug}`;
  const ogImages = customOgImage
    ? [{ url: customOgImage, alt: title }]
    : profile.cover_url
    ? [{ url: profile.cover_url, alt: title }]
    : profile.logo_url
    ? [{ url: profile.logo_url, alt: title }]
    : [{ url: "/opengraph-image", width: 1200, height: 630, alt: fullTitle }];

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: true,
      follow: true,
    },
    openGraph: {
      title: fullTitle,
      description,
      type: "profile",
      locale: "en_IN",
      siteName: "BizNexpedia",
      url: canonicalUrl,
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: ogImages.map((img) => img.url),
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
  const ctx = await getCurrentUserContext();
  const ssrSupabase = await createClient();

  let isOwnProfile = false;
  let canSubmitReview = false;
  let initialReviews: PublicProfileReview[] = [];
  let initialMyReview: PublicProfileReview | null = null;

  try {
    const [{ data: rpcReviews }, ownRowRes] = await Promise.all([
      ssrSupabase.rpc("get_public_reviews", {
        p_profile_id: profile.id,
        p_limit: 50,
        p_offset: 0,
      }),
      ctx?.userId
        ? ssrSupabase
            .from("reviews")
            .select("id, profile_id, rating, title, body, status, created_at, updated_at")
            .eq("profile_id", profile.id)
            .eq("author_user_id", ctx.userId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    initialReviews = ((rpcReviews as PublicProfileReview[] | null) ?? []).map((r) => ({
      ...r,
      rating: Number(r.rating),
    }));
    initialMyReview = (ownRowRes?.data as PublicProfileReview | null) ?? null;

    if (ctx?.userId) {
      const eligibility = await getViewerProfileReviewEligibility({
        profileId: profile.id,
        userId: ctx.userId,
        isEditorialStaff: ctx.isEditorialStaff,
        isAdmin: ctx.isAdmin,
      });
      isOwnProfile = eligibility.isOwnProfile;
      canSubmitReview = eligibility.canSubmitReview;
    }
  } catch {
    initialReviews = [];
  }

  const [entitlement, lastVerifiedDate, relatedProfiles, brandRegsRes] = await Promise.all([
    getPublicProfileEntitlementStatus({
      profileId: profile.id,
      categorySlug: category?.slug,
    }),
    getLatestProfileVerifiedDate(profile.id, profile.verification_status),
    getRelatedPublishedProfiles(category?.slug || "", profile.id, 3),
    category?.slug === "brand"
      ? ssrSupabase.rpc("get_public_brand_registrations", {
          p_profile_id: profile.id,
        })
      : Promise.resolve({ data: [] }),
  ]);
  const brandRegistrations =
    ((brandRegsRes?.data as PublicBrandRegistration[] | null) ?? []);
  const displayProfile = redactPublicProfileForEntitlement(
    profile,
    entitlement.canDisplayPremiumContact
  );

  const canonicalPath = `/profiles/${displayProfile.slug}`;
  const jsonLd = buildProfileJsonLd({
    profile: displayProfile,
    categorySlug: category?.slug,
    categoryName: category?.singular_name,
    canDisplayPremiumContact: entitlement.canDisplayPremiumContact,
    canonicalPath,
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    ...(category?.slug
      ? [{ name: category.name || category.singular_name, path: `/categories/${category.slug}` }]
      : [{ name: "Explore", path: "/explore" }]),
    { name: displayProfile.display_name, path: canonicalPath },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ProfileViewTracker profileId={profile.id} />
      <PublicProfileView
        profile={displayProfile}
        category={category}
        fieldValues={fieldValues}
        sections={sections}
        media={media}
        brandRegistrations={brandRegistrations}
        canDisplayPremiumContact={entitlement.canDisplayPremiumContact}
        accountType={entitlement.accountType}
        isPremiumActive={entitlement.isPremiumActive}
        lastVerifiedDate={lastVerifiedDate}
        relatedProfiles={relatedProfiles}
        profileReviews={{
          isAuthenticated: Boolean(ctx),
          isOwnProfile,
          canSubmitReview,
          initialReviews,
          initialMyReview,
        }}
      />
    </>
  );
}
