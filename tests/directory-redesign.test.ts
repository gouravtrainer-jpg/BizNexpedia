import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const { mockSearchProfiles, mockGetCategoryCounts } = vi.hoisted(() => ({
  mockSearchProfiles: vi.fn(),
  mockGetCategoryCounts: vi.fn(),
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

vi.mock("@/lib/data/public-profiles", () => ({
  searchPublishedProfiles: (...args: unknown[]) => mockSearchProfiles(...args),
  getPublishedCategoryCountsMap: () => mockGetCategoryCounts(),
}));

import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import { PublicProfileCard } from "@/components/public/profile-card";
import { PublicProfileView } from "@/components/public/profile-view";
import ExplorePage from "@/app/(public)/explore/page";
import CategoryPage from "@/app/(public)/categories/[slug]/page";
import type { Category, CategorySlug, Profile, PublicProfileSummary } from "@/types/database";

function makeSummary(
  slugKey: CategorySlug,
  overrides: Partial<PublicProfileSummary> = {}
): PublicProfileSummary {
  return {
    id: `prof-${slugKey}`,
    biznex_id: `BNP-${slugKey.toUpperCase()}-001`,
    slug: `sample-${slugKey}`,
    category_id: `cat-${slugKey}`,
    display_name: `Sample ${slugKey} Entry`,
    tagline: `Leading ${slugKey} presence in India`,
    overview: `Verified knowledge entry for ${slugKey}`,
    primary_industry_or_role: `${slugKey} Specialist`,
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    logo_url: "",
    cover_url: "",
    verification_status: "verified",
    is_featured: true,
    published_at: "2026-12-20T00:00:00Z",
    view_count: 142,
    category: {
      id: `cat-${slugKey}`,
      slug: slugKey,
      name: `${slugKey}s`,
      singular_name: slugKey.toUpperCase(),
      icon: "Building2",
      id_prefix: slugKey.slice(0, 3).toUpperCase(),
    },
    ...overrides,
  };
}

describe("Premium Profile Discovery & Directory UI Redesign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCategoryCounts.mockResolvedValue({
      individual: 2,
      business: 1,
      brand: 1,
      organisation: 0,
      institution: 0,
      doctor: 1,
    });
    mockSearchProfiles.mockResolvedValue({
      items: [makeSummary("individual"), makeSummary("brand"), makeSummary("doctor")],
      total: 3,
      page: 1,
      pageSize: 12,
    });
  });

  it("provides cohesive distinct visual themes across all 6 categories", () => {
    const slugs = [
      "individual",
      "business",
      "brand",
      "organisation",
      "institution",
      "doctor",
    ] as const;
    const codes = slugs.map((s) => getCategoryVisualTheme(s).code);
    expect(codes).toEqual(["IND", "BIZ", "BRD", "ORG", "INS", "DOC"]);
    for (const s of slugs) {
      const t = getCategoryVisualTheme(s);
      expect(t.coverGradient).toContain("from-");
      expect(t.pillClasses).toContain("border-");
      expect(t.Icon).toBeTruthy();
    }
  });

  it("renders redesigned PublicProfileCard with cover fallback, View Profile & Reviews buttons, and genuine-only Verified badge", () => {
    const verifiedHtml = renderToStaticMarkup(
      React.createElement(PublicProfileCard, { profile: makeSummary("doctor") })
    );
    expect(verifiedHtml).toContain("Sample doctor Entry");
    expect(verifiedHtml).toContain("View Profile");
    expect(verifiedHtml).toContain('href="/profiles/sample-doctor"');
    expect(verifiedHtml).toContain('href="/profiles/sample-doctor#reviews"');
    expect(verifiedHtml).toContain("Verified");
    expect(verifiedHtml).toContain("Featured");
    expect(verifiedHtml).toContain("142");

    const unverifiedHtml = renderToStaticMarkup(
      React.createElement(PublicProfileCard, {
        profile: makeSummary("business", {
          verification_status: "not_requested",
          is_featured: false,
          view_count: 0,
        }),
      })
    );
    expect(unverifiedHtml).not.toContain("Verified");
    expect(unverifiedHtml).not.toContain("Featured");
  });

  it("renders redesigned ExplorePage with hero headline, category pills with real counts, and sort options", async () => {
    const html = renderToStaticMarkup(
      await ExplorePage({
        searchParams: Promise.resolve({ category: "doctor", sort: "recent" }),
      })
    );
    expect(html).toContain("Discover People, Businesses &amp; Professional Brands");
    expect(html).toContain("All Categories");
    expect(html).toContain("Individuals");
    expect(html).toContain("Doctors");
    expect(html).toContain('name="sort"');
    expect(html).toContain("Clear all filters");
    expect(html).toContain("Sample doctor Entry");
  });

  it("renders themed CategoryPage across individual, brand, and doctor directories", async () => {
    for (const slug of ["individual", "business", "brand", "organisation", "institution", "doctor"]) {
      const html = renderToStaticMarkup(
        await CategoryPage({
          params: Promise.resolve({ slug }),
          searchParams: Promise.resolve({}),
        })
      );
      expect(html).toContain(`/explore?category=${slug}`);
      expect(html).toContain(`/dashboard/profiles/new?category=${slug}`);
    }
  });

  it("renders Related Profiles cleanly on PublicProfileView without leaking restricted Free contact fields", () => {
    const category: Category = {
      id: "cat-doc",
      slug: "doctor",
      name: "Doctors",
      singular_name: "Doctor",
      description: "Doctors",
      icon: "Stethoscope",
      id_prefix: "DOC",
      is_paid_required: false,
      default_plan_amount_paise: 0,
      validity_days: 365,
      sort_order: 6,
      is_active: true,
    };
    const profile: Profile = {
      id: "doc-1",
      biznex_id: "BNP-DOC-001",
      slug: "dr-test",
      owner_user_id: "u1",
      category_id: "cat-doc",
      display_name: "Dr. Test Clinician",
      tagline: "Cardiologist",
      overview: "Experienced specialist.",
      description: "Detailed bio.",
      primary_industry_or_role: "Cardiology",
      established_year: null,
      address_line1: "",
      address_line2: "",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pin_code: "",
      country: "India",
      public_email: "hidden-check@example.com",
      public_phone_country_code: "+91",
      public_phone: "9999999999",
      website_url: "https://example.in",
      social_links: {},
      logo_url: "",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "verified",
      subscription_status: "active",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-20T00:00:00Z",
      published_by: "admin-1",
      rejected_reason: null,
      suspended_reason: null,
      view_count: 10,
      contact_click_count: 0,
      seo_title: "",
      seo_description: "",
      deleted_at: null,
      created_at: "2026-12-20T00:00:00Z",
      updated_at: "2026-12-20T00:00:00Z",
    };

    const html = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile,
        category,
        fieldValues: [],
        sections: [],
        media: [],
        canDisplayPremiumContact: false,
        relatedProfiles: [makeSummary("doctor")],
      })
    );
    expect(html).toContain("Related Doctors");
    expect(html).toContain("Sample doctor Entry");
    expect(html).toContain('data-default-banner="dark-navy"');
    expect(html).toContain('data-cover-border="gold-all-sides"');
    expect(html).toContain("border-[3px] border-[#D4AF37]");
    expect(html).toContain('data-identity-border="gold-all-sides"');
    expect(html).toContain("sm:h-[120px] sm:w-[120px]");
    expect(html).toContain('data-avatar-frame="gold-square"');
    expect(html).not.toContain("hidden-check@example.com");
    expect(html).not.toContain("9999999999");
  });

  it("renders unified dark navy #102B59 default cover banners, square gold-framed 104x104 avatars, uploaded cover overrides, and separated name/role blocks across all 6 categories", () => {
    const categories = [
      "individual",
      "business",
      "brand",
      "organisation",
      "institution",
      "doctor",
    ] as const;

    for (const slug of categories) {
      const noCoverHtml = renderToStaticMarkup(
        React.createElement(PublicProfileCard, {
          profile: makeSummary(slug, {
            cover_url: "",
            logo_url: "",
            display_name: "Dr. Rajesh Suryakant Kulkarni Deshmukh",
            primary_industry_or_role:
              "Senior Consultant Interventional Cardiologist & Structural Heart Specialist",
            tagline: "Leading tertiary cardiac care across Maharashtra.",
          }),
        })
      );

      // Consistent #102B59 dark navy default banner + gold square 104x104 avatar + initials fallback
      expect(noCoverHtml).toContain('data-default-banner="dark-navy"');
      expect(noCoverHtml).toContain("#102B59");
      expect(noCoverHtml).toContain('data-avatar-frame="gold-square"');
      expect(noCoverHtml).toContain("h-[104px] w-[104px]");
      expect(noCoverHtml).toContain("#D4AF37");
      expect(noCoverHtml).toContain("DR");

      // Separate block-level h3 name and separate p designation (never merged inline)
      expect(noCoverHtml).toMatch(/<h3[^>]*>.*Dr\. Rajesh Suryakant Kulkarni Deshmukh.*<\/h3>/);
      expect(noCoverHtml).toMatch(
        /<p[^>]*>Senior Consultant Interventional Cardiologist &amp; Structural Heart Specialist<\/p>/
      );
    }

    // Uploaded cover banner + uploaded square profile photo preserve true colors on bg-white with no dark overlay
    const uploadedHtml = renderToStaticMarkup(
      React.createElement(PublicProfileCard, {
        profile: makeSummary("brand", {
          cover_url: "https://cdn.example.com/brand-cover.jpg",
          logo_url: "https://cdn.example.com/brand-logo.png",
          display_name: "Shridha BrandLift Technologies",
          primary_industry_or_role: "Digital Marketing & Brand Architecture",
        }),
      })
    );
    expect(uploadedHtml).toContain('src="https://cdn.example.com/brand-cover.jpg"');
    expect(uploadedHtml).toContain('src="https://cdn.example.com/brand-logo.png"');
    expect(uploadedHtml).toContain("object-cover");
    expect(uploadedHtml).toContain("rounded-[9px] bg-white");
    expect(uploadedHtml).not.toContain('data-default-banner="dark-navy"');
    expect(uploadedHtml).not.toContain("rounded-[9px] bg-[#102B59]");
  });
});
