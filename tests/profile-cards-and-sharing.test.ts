import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/dashboard/profiles",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

import {
  buildProfileShareLinks,
  buildPublicProfileUrl,
  getConfiguredAppUrl,
  isProfileEligibleForPublicSharing,
} from "@/lib/profiles/sharing";
import {
  ContributorProfileCard,
  type ContributorProfileCardData,
} from "@/components/dashboard/contributor-profile-card";
import { PublicProfileView } from "@/components/public/profile-view";
import { ProfileShareDialog } from "@/components/shared/profile-share-dialog";
import type { Category, Profile, ProfileEditRequestRecord } from "@/types/database";

const BASE_CATEGORY: Category = {
  id: "cat-ind",
  slug: "individual",
  name: "Individuals",
  singular_name: "Individual",
  description: "Individual profiles",
  icon: "User",
  id_prefix: "IND",
  is_paid_required: false,
  default_plan_amount_paise: 0,
  validity_days: 365,
  sort_order: 1,
  is_active: true,
};

function makeCardData(
  overrides: Partial<ContributorProfileCardData> = {}
): ContributorProfileCardData {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "dr-ananya-deshmukh",
    biznex_id: "BNP-IND-2026-001001",
    display_name: "Dr. Ananya Deshmukh",
    tagline: "AI Governance Researcher & Public Policy Advisor",
    primary_industry_or_role: "Technology Policy",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    logo_url: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/logo.jpg",
    cover_url: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/cover.jpg",
    editorial_status: "approved",
    publication_status: "published",
    payment_status: "not_required",
    verification_status: "verified",
    subscription_status: "active",
    updated_at: "2026-12-22T06:00:00Z",
    category: { singular_name: "Individual", slug: "individual" },
    ...overrides,
  };
}

function makeFullProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    biznex_id: "BNP-IND-2026-001001",
    slug: "dr-ananya-deshmukh",
    owner_user_id: "owner-1",
    category_id: "cat-ind",
    display_name: "Dr. Ananya Deshmukh",
    tagline: "AI Governance Researcher & Public Policy Advisor",
    overview: "Dr. Ananya Deshmukh advises Indian technology institutions on responsible AI standards.",
    description: "She has authored foundational regulatory frameworks across fintech and public infrastructure.",
    primary_industry_or_role: "Technology Policy",
    established_year: 2018,
    address_line1: "",
    address_line2: "",
    city: "Pune",
    district: "Pune",
    state: "Maharashtra",
    pin_code: "",
    country: "India",
    public_email: "ananya@example.in",
    public_phone_country_code: "+91",
    public_phone: "9876543210",
    website_url: "https://example.in",
    social_links: { linkedin: "https://linkedin.com/in/ananya" },
    logo_url: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/logo.jpg",
    cover_url: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/cover.jpg",
    editorial_status: "approved",
    publication_status: "published",
    payment_status: "not_required",
    verification_status: "verified",
    subscription_status: "active",
    is_featured: false,
    featured_rank: null,
    published_at: "2026-12-20T06:00:00Z",
    published_by: "admin-1",
    rejected_reason: null,
    suspended_reason: null,
    view_count: 42,
    contact_click_count: 5,
    seo_title: "",
    seo_description: "",
    deleted_at: null,
    created_at: "2026-12-18T06:00:00Z",
    updated_at: "2026-12-22T06:00:00Z",
    ...overrides,
  };
}

describe("Profile Sharing Eligibility, URLs, Justified Biography & Cards", () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
  });

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
  });

  it("allows public sharing ONLY for approved and published profiles with a slug", () => {
    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "approved",
        publication_status: "published",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(true);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "draft",
        publication_status: "unpublished",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(false);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "submitted",
        publication_status: "unpublished",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(false);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "under_review",
        publication_status: "unpublished",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(false);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "rejected",
        publication_status: "unpublished",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(false);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "approved",
        publication_status: "unpublished",
        slug: "dr-ananya-deshmukh",
      })
    ).toBe(false);

    expect(
      isProfileEligibleForPublicSharing({
        editorial_status: "approved",
        publication_status: "published",
        slug: "   ",
      })
    ).toBe(false);
  });

  it("builds canonical public URLs and social share links from configured app URL without UUIDs", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getConfiguredAppUrl()).toBe("https://biznexpedia.com");

    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com/";
    const publicUrl = buildPublicProfileUrl("dr-ananya-deshmukh");
    expect(publicUrl).toBe("https://biznexpedia.com/profiles/dr-ananya-deshmukh");

    const links = buildProfileShareLinks({
      displayName: "Dr. Ananya Deshmukh",
      slug: "dr-ananya-deshmukh",
      tagline: "AI Governance Researcher",
    });

    expect(links.publicUrl).toBe("https://biznexpedia.com/profiles/dr-ananya-deshmukh");
    expect(links.whatsappUrl).toContain("https://api.whatsapp.com/send?text=");
    expect(links.whatsappUrl).toContain(encodeURIComponent(links.publicUrl));
    expect(links.linkedinUrl).toBe(
      `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(links.publicUrl)}`
    );
    expect(links.facebookUrl).toBe(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(links.publicUrl)}`
    );
  });

  it("applies justified alignment to Biography & Overview while preserving preview indicator", () => {
    const html = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: makeFullProfile({
          editorial_status: "draft",
          publication_status: "unpublished",
        }),
        category: BASE_CATEGORY,
        fieldValues: [],
        sections: [
          {
            id: "sec-1",
            profile_id: "11111111-1111-4111-8111-111111111111",
            section_type: "biography",
            title: "Notable Contributions",
            content: "Led multi-state digital identity consultations across India.",
            metadata_json: {},
            sort_order: 1,
            is_visible: true,
          },
        ],
        media: [],
        isPreview: true,
      })
    );

    expect(html).toContain("Biography &amp; Overview");
    expect(html).toContain("text-justify");
    expect(html).toContain("Preview Mode (draft)");
  });

  it("hides ProfileShareDialog completely for unpublished/draft/rejected profiles", () => {
    const unpublishedHtml = renderToStaticMarkup(
      React.createElement(ProfileShareDialog, {
        displayName: "Draft Org",
        slug: "draft-org",
        editorialStatus: "draft",
        publicationStatus: "unpublished",
      })
    );
    expect(unpublishedHtml).toBe("");

    const approvedUnpublishedHtml = renderToStaticMarkup(
      React.createElement(ProfileShareDialog, {
        displayName: "Approved Unpublished",
        slug: "approved-unpublished",
        editorialStatus: "approved",
        publicationStatus: "unpublished",
      })
    );
    expect(approvedUnpublishedHtml).toBe("");

    const publishedHtml = renderToStaticMarkup(
      React.createElement(ProfileShareDialog, {
        displayName: "Published Entry",
        slug: "published-entry",
        editorialStatus: "approved",
        publicationStatus: "published",
      })
    );
    expect(publishedHtml).toContain("Share Profile");
  });

  it("renders ContributorProfileCard with View Profile & Share only for published profiles, and preserves missing media fallbacks & edit requests", () => {
    const publishedHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        profile: makeCardData(),
        latestEditReq: null,
        isAccountPremium: true,
        appUrl: "https://biznexpedia.com",
      })
    );
    expect(publishedHtml).toContain("BNP-IND-2026-001001");
    expect(publishedHtml).toContain("Dr. Ananya Deshmukh");
    expect(publishedHtml).toContain("Pune, Maharashtra, India");
    expect(publishedHtml).toContain("Technology Policy");
    expect(publishedHtml).toContain("Premium");
    expect(publishedHtml).toContain("Verified Profile");
    expect(publishedHtml).toContain("View Profile");
    expect(publishedHtml).toContain("/profiles/dr-ananya-deshmukh");
    expect(publishedHtml).toContain("Request Profile Edit");
    expect(publishedHtml).toContain("Share");

    const draftNoMediaHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        profile: makeCardData({
          editorial_status: "draft",
          publication_status: "unpublished",
          verification_status: "not_requested",
          subscription_status: "not_applicable",
          cover_url: "",
          logo_url: "",
        }),
        latestEditReq: null,
        isAccountPremium: false,
      })
    );
    expect(draftNoMediaHtml).toContain("Free");
    expect(draftNoMediaHtml).toContain("Edit Profile");
    expect(draftNoMediaHtml).toContain("Preview");
    expect(draftNoMediaHtml).not.toContain("View Profile");
    expect(draftNoMediaHtml).not.toContain("/profiles/dr-ananya-deshmukh");
    expect(draftNoMediaHtml).not.toContain("Share");

    const stagedEditReq: ProfileEditRequestRecord = {
      id: "req-1",
      profile_id: "11111111-1111-4111-8111-111111111111",
      contributor_id: "owner-1",
      request_reason: "Update annual achievements",
      requested_changes: "Overview and section 1",
      status: "approved",
      previous_approval_at: null,
      reviewed_by: "admin-1",
      reviewed_at: "2026-12-21T10:00:00Z",
      rejection_reason: "",
      approved_at: "2026-12-21T10:00:00Z",
      submitted_at: null,
      reapproved_by: null,
      reapproved_at: null,
      revision_id: null,
      staged_snapshot_json: null,
      created_at: "2026-12-21T09:00:00Z",
      updated_at: "2026-12-21T10:00:00Z",
    };

    const stagedHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        profile: makeCardData(),
        latestEditReq: stagedEditReq,
        isAccountPremium: false,
      })
    );
    expect(stagedHtml).toContain("Edit Updated Profile");
    expect(stagedHtml).toContain("Edit Request Approved");
  });
});
