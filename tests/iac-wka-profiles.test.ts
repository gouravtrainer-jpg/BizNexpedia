import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { React?: typeof React }).React = React;

const {
  mockGetCurrentUserContext,
  mockCheckRateLimit,
  mockLogAuditEvent,
  mockDispatchNotification,
  mockCreateClient,
  mockCreateAdminClient,
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: mockGetCurrentUserContext,
    requireAdminApi: async () => {
      const ctx = await mockGetCurrentUserContext();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
  };
});

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: mockLogAuditEvent,
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: mockDispatchNotification,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mockCreateAdminClient,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/dashboard/profiles/new",
}));

import { POST as profilesPost } from "@/app/api/profiles/route";
import { PATCH as profilePatch } from "@/app/api/profiles/[id]/route";
import { POST as profileSubmitPost } from "@/app/api/profiles/[id]/submit/route";
import { POST as uploadPost } from "@/app/api/upload/route";
import { POST as adminSubcatPost } from "@/app/api/admin/subcategories/route";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import { PublicProfileView } from "@/components/public/profile-view";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { getCategoryVisualTheme } from "@/lib/data/category-themes";
import {
  IAC_PROFESSIONAL_CATEGORY_OPTIONS,
  extractIacViewData,
  normalizeIacFieldValues,
  validateIacSubmission,
} from "@/lib/profiles/iac";
import {
  WKA_GUARDIAN_RELATIONSHIPS,
  WKA_TALENT_CATEGORY_OPTIONS,
  extractWkaPrivateGuardianData,
  extractWkaPublicViewData,
  getWkaBirthYearOptions,
  normalizeWkaFieldValues,
  validateWkaSubmission,
} from "@/lib/profiles/wka";
import { inferAccountTypeFromCategorySlug } from "@/lib/subscriptions/account-entitlements";
import type { Category, CategoryField, Profile, ProfileFieldValue, ProfileSection } from "@/types/database";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const IAC_CAT_ID = "33333333-3333-4333-8333-333333333333";
const WKA_CAT_ID = "44444444-4444-4444-8444-444444444444";
const PROFILE_ID = "550e8400-e29b-41d4-a716-446655440077";

function makeCategory(slug: "iac" | "wka"): Category {
  const base = DEFAULT_CATEGORIES.find((c) => c.slug === slug)!;
  return {
    id: slug === "iac" ? IAC_CAT_ID : WKA_CAT_ID,
    ...base,
  };
}

function makeField(
  categoryId: string,
  fieldKey: string,
  label: string,
  isPublic = true
): CategoryField {
  return {
    id: `cf-${fieldKey}`,
    category_id: categoryId,
    field_key: fieldKey,
    label,
    field_type: "text",
    placeholder: null,
    help_text: null,
    options_json: [],
    validation_rules: {},
    is_required: false,
    is_searchable: isPublic,
    is_public: isPublic,
    section_group: isPublic ? "details" : "private",
    sort_order: 1,
  };
}

describe("IAC & WKA Profile Modules — Complete Blueprint & Corrections Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 10, retryAfterSeconds: 60 });
  });

  it("registers IAC and WKA independently, preserves all 6 prior categories, and enforces corrected IAC options", () => {
    const slugs = DEFAULT_CATEGORIES.map((c) => c.slug);
    expect(slugs).toEqual([
      "individual",
      "business",
      "brand",
      "organisation",
      "institution",
      "doctor",
      "iac",
      "wka",
    ]);

    expect(getCategoryVisualTheme("iac").code).toBe("IAC");
    expect(getCategoryVisualTheme("wka").code).toBe("WKA");
    expect(inferAccountTypeFromCategorySlug("iac")).toBe("individual");
    expect(inferAccountTypeFromCategorySlug("wka")).toBe("individual");

    // Corrected IAC dropdown rules: DJ present, Salon and Makeup Industry present, Makeup Artist & Hair Stylist removed
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS).toHaveLength(18);
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS).toContain("DJ");
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS).toContain("Salon and Makeup Industry");
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS).not.toContain("Makeup Artist");
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS).not.toContain("Hair Stylist");
    expect(IAC_PROFESSIONAL_CATEGORY_OPTIONS[IAC_PROFESSIONAL_CATEGORY_OPTIONS.length - 1]).toBe(
      "Other"
    );

    // WKA dropdown & guardian relationship options
    expect(WKA_TALENT_CATEGORY_OPTIONS).toHaveLength(18);
    expect(WKA_TALENT_CATEGORY_OPTIONS).toContain("National Record Holder");
    expect(WKA_TALENT_CATEGORY_OPTIONS).toContain("World Record Holder");
    expect(WKA_GUARDIAN_RELATIONSHIPS).toEqual([
      "Father",
      "Mother",
      "Legal Guardian",
      "Other",
    ]);
    expect(getWkaBirthYearOptions().length).toBeGreaterThan(15);
  });

  it("allows individual video/reel URLs cleanly while enforcing IAC conditional Other + mandatory fields", () => {
    const videoRes = normalizeIacFieldValues({
      professional_category: "DJ",
      professional_links: {
        youtubeChannel: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
      media_publications: [
        {
          title: "Live Performance Clip",
          link: "https://youtu.be/dQw4w9WgXcQ",
        },
        {
          title: "Instagram Feature Reel",
          link: "https://www.instagram.com/reel/ABC123/",
        },
      ],
      featured_work: [
        {
          title: "Stage Choreography",
          link: "https://www.instagram.com/reel/ABC123/",
        },
      ],
    });
    expect(videoRes.error).toBeUndefined();

    const unsafeUrlRes = normalizeIacFieldValues({
      professional_category: "DJ",
      media_publications: [
        {
          title: "Unsafe",
          link: "javascript:alert(1)",
        },
      ],
    });
    expect(unsafeUrlRes.error).toContain("valid http(s) URL");

    const removedOptRes = normalizeIacFieldValues({
      professional_category: "Makeup Artist",
    });
    expect(removedOptRes.error).toContain("not an active approved category");

    const validIac = normalizeIacFieldValues({
      popular_name: "DJ Horizon",
      professional_category: "Other",
      custom_category: "Sound Architect",
      short_intro: "Renowned electronic music producer and festival headliner.",
      area_of_expertise: "Live Electronic Performance",
      known_for: "Sunburn Mainstage Set",
      professional_journey: "Started touring Asia in 2018.",
      featured_work: [
        {
          title: "Aurora Tour",
          description: "12-city live concert tour",
          imageUrl: "https://cdn.example.in/aurora.jpg",
          link: "https://example.in/aurora",
        },
      ],
      achievements_recognition: [
        {
          title: "Best Electronic Act",
          organization: "India Music Awards",
          year: "2024",
          description: "Annual jury award",
          imageUrl: "https://cdn.example.in/award.jpg",
          link: "https://example.in/award",
        },
      ],
      media_publications: [
        {
          title: "Feature Interview",
          publisher: "Rolling Stone India",
          year: "2025",
          imageUrl: "https://cdn.example.in/press.jpg",
          link: "https://rollingstoneindia.com/feature",
        },
      ],
      professional_links: {
        website: "https://djhorizon.in",
        instagram: "https://instagram.com/djhorizon",
        youtubeChannel: "https://www.youtube.com/@djhorizon",
      },
      declaration_accepted: true,
    });
    expect(validIac.error).toBeUndefined();
    expect(validIac.pendingCustomCategory).toBe("Sound Architect");

    const missingOtherCheck = validateIacSubmission({
      displayName: "Arjun Rao",
      tagline: "DJ & Producer",
      overview: "Electronic artist based in Mumbai.",
      description: "Full biography exceeding twenty characters in length.",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      logoUrl: "https://cdn.example.in/photo.jpg",
      slug: "arjun-rao",
      fieldValues: {
        professional_category: "Other",
        custom_category: "",
        short_intro: "Electronic artist based in Mumbai.",
        area_of_expertise: "Electronic Music",
        declaration_accepted: true,
      },
    });
    expect(missingOtherCheck.ok).toBe(false);
    expect(missingOtherCheck.errors[0]).toContain("Specify Category");
  });

  it("enforces WKA mandatory guardian consent & keeps guardian fields strictly invisible on public views", () => {
    const missingConsent = validateWkaSubmission({
      displayName: "Ananya Deshmukh",
      tagline: "National Robotics Champion",
      overview: "Young robotics prodigy from Pune.",
      description: "Built autonomous flood-rescue prototypes at age 11.",
      city: "Pune",
      state: "Maharashtra",
      country: "India",
      logoUrl: "https://cdn.example.in/ananya.jpg",
      slug: "ananya-deshmukh",
      fieldValues: {
        talent_category: "Coding / Robotics",
        birth_year: "2014",
        short_intro: "Young robotics prodigy from Pune.",
        area_of_excellence: "Autonomous Robotics",
        guardian_name: "Meera Deshmukh",
        guardian_relationship: "Other",
        guardian_relationship_other: "",
        guardian_email: "meera@example.in",
        guardian_mobile: "+919876543210",
        guardian_profile_consent: true,
        guardian_image_consent: false,
        declaration_accepted: true,
      },
    });
    expect(missingConsent.ok).toBe(false);
    expect(missingConsent.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Specify Relationship"),
        expect.stringContaining("Image Publication Consent"),
      ])
    );

    const wkaCategory = makeCategory("wka");
    const wkaProfile: Profile = {
      id: PROFILE_ID,
      biznex_id: "BNP-WKA-2026-001001",
      slug: "ananya-deshmukh",
      owner_user_id: USER_ID,
      category_id: WKA_CAT_ID,
      display_name: "Ananya Deshmukh",
      tagline: "National Robotics Champion",
      overview: "Young robotics prodigy from Pune.",
      description: "Designed solar autonomous rescue rovers recognized nationally.",
      primary_industry_or_role: "Coding / Robotics",
      established_year: null,
      address_line1: "",
      address_line2: "",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pin_code: "",
      country: "India",
      public_email: "",
      public_phone_country_code: "+91",
      public_phone: "",
      website_url: "",
      social_links: {},
      logo_url: "https://cdn.example.in/ananya.jpg",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "verified",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-30T00:00:00Z",
      published_by: ADMIN_ID,
      rejected_reason: null,
      suspended_reason: null,
      view_count: 15,
      contact_click_count: 0,
      seo_title: "Ananya Deshmukh — Young Robotics Prodigy",
      seo_description: "National Robotics Champion from Pune.",
      deleted_at: null,
      created_at: "2026-12-30T00:00:00Z",
      updated_at: "2026-12-30T00:00:00Z",
    };

    const rawWkaFieldValues: Array<ProfileFieldValue & { field?: CategoryField }> = [
      {
        id: "fv-1",
        profile_id: PROFILE_ID,
        field_id: "cf-talent_category",
        value_text: "Other",
        value_json: null,
        field: makeField(WKA_CAT_ID, "talent_category", "Talent Category", true),
      },
      {
        id: "fv-2",
        profile_id: PROFILE_ID,
        field_id: "cf-custom_category",
        value_text: "Autonomous Drone Architect",
        value_json: null,
        field: makeField(WKA_CAT_ID, "custom_category", "Custom Category", false),
      },
      {
        id: "fv-3",
        profile_id: PROFILE_ID,
        field_id: "cf-birth_year",
        value_text: "2014",
        value_json: null,
        field: makeField(WKA_CAT_ID, "birth_year", "Birth Year", true),
      },
      {
        id: "fv-4",
        profile_id: PROFILE_ID,
        field_id: "cf-area_of_excellence",
        value_text: "Autonomous Robotics",
        value_json: null,
        field: makeField(WKA_CAT_ID, "area_of_excellence", "Area of Excellence", true),
      },
      {
        id: "fv-5",
        profile_id: PROFILE_ID,
        field_id: "cf-talent_showcase",
        value_text: null,
        value_json: [
          {
            title: "Solar Flood Rover",
            description: "Prototype rescue robot",
            imageUrl: "https://cdn.example.in/rover.jpg",
            link: "https://example.in/rover",
          },
        ],
        field: makeField(WKA_CAT_ID, "talent_showcase", "Talent Showcase", true),
      },
      {
        id: "fv-g1",
        profile_id: PROFILE_ID,
        field_id: "cf-guardian_name",
        value_text: "Meera Deshmukh",
        value_json: null,
        field: makeField(WKA_CAT_ID, "guardian_name", "Guardian Name", false),
      },
      {
        id: "fv-g2",
        profile_id: PROFILE_ID,
        field_id: "cf-guardian_email",
        value_text: "meera.secret.guardian@example.in",
        value_json: null,
        field: makeField(WKA_CAT_ID, "guardian_email", "Guardian Email", false),
      },
      {
        id: "fv-g3",
        profile_id: PROFILE_ID,
        field_id: "cf-guardian_mobile",
        value_text: "9988776655",
        value_json: null,
        field: makeField(WKA_CAT_ID, "guardian_mobile", "Guardian Mobile", false),
      },
    ];

    const publicExtracted = extractWkaPublicViewData(wkaProfile, rawWkaFieldValues);
    expect(publicExtracted.birthYear).toBe("2014");
    expect(publicExtracted.talentCategoryDisplay).toBe("Wonder Kid & Young Achiever");
    expect(publicExtracted.isUnapprovedCustomCategory).toBe(true);

    const privateGuardian = extractWkaPrivateGuardianData(rawWkaFieldValues);
    expect(privateGuardian.guardianName).toBe("Meera Deshmukh");
    expect(privateGuardian.guardianEmail).toBe("meera.secret.guardian@example.in");
    expect(privateGuardian.guardianMobile).toBe("9988776655");

    const sections: ProfileSection[] = [
      {
        id: "sec-1",
        profile_id: PROFILE_ID,
        section_type: "custom",
        title: "Robotics Mentorship",
        content: "Leads school STEM workshops on weekends.",
        metadata_json: {
          imageUrl: "https://cdn.example.in/stem.jpg",
          link: "https://example.in/stem-club",
        },
        sort_order: 0,
        is_visible: true,
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: wkaProfile,
        category: wkaCategory,
        fieldValues: rawWkaFieldValues,
        sections,
        media: [],
      })
    );

    expect(html).toContain("Born 2014");
    expect(html).toContain("Autonomous Robotics");
    expect(html).toContain("Solar Flood Rover");
    expect(html).toContain("Robotics Mentorship");
    expect(html).toContain("https://example.in/stem-club");
    // Unapproved custom category & ALL guardian details MUST NOT leak to public page
    expect(html).not.toContain("Autonomous Drone Architect");
    expect(html).not.toContain("Meera Deshmukh");
    expect(html).not.toContain("meera.secret.guardian@example.in");
    expect(html).not.toContain("9988776655");

    // Verify exact order of WKA sections in HTML
    const idxAbout = html.indexOf('id="about"');
    const idxExcellence = html.indexOf('id="area-of-excellence"');
    const idxShowcase = html.indexOf('id="talent-showcase"');
    const idxCustom = html.indexOf('id="section-sec-1"');
    expect(idxAbout).toBeGreaterThan(-1);
    expect(idxExcellence).toBeGreaterThan(idxAbout);
    expect(idxShowcase).toBeGreaterThan(idxExcellence);
    expect(idxCustom).toBeGreaterThan(idxShowcase);
  });

  it("renders IAC public sections in exact encyclopedia order & hides unapproved custom category", () => {
    const iacCat = makeCategory("iac");
    const iacProfile: Profile = {
      id: PROFILE_ID,
      biznex_id: "BNP-IAC-2026-001001",
      slug: "kabir-sharma-dj",
      owner_user_id: USER_ID,
      category_id: IAC_CAT_ID,
      display_name: "Kabir Sharma",
      tagline: "International Club DJ & Producer",
      overview: "Mumbai-based DJ and live electronic music curator.",
      description: "Performs across major South Asian electronic festivals since 2017.",
      primary_industry_or_role: "DJ",
      established_year: null,
      address_line1: "",
      address_line2: "",
      city: "Mumbai",
      district: "Mumbai",
      state: "Maharashtra",
      pin_code: "",
      country: "India",
      public_email: "",
      public_phone_country_code: "+91",
      public_phone: "",
      website_url: "",
      social_links: {},
      logo_url: "https://cdn.example.in/kabir.jpg",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "not_requested",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-30T00:00:00Z",
      published_by: ADMIN_ID,
      rejected_reason: null,
      suspended_reason: null,
      view_count: 10,
      contact_click_count: 0,
      seo_title: "Kabir Sharma",
      seo_description: "International DJ",
      deleted_at: null,
      created_at: "2026-12-30T00:00:00Z",
      updated_at: "2026-12-30T00:00:00Z",
    };

    const fvs: Array<ProfileFieldValue & { field?: CategoryField }> = [
      {
        id: "f1",
        profile_id: PROFILE_ID,
        field_id: "cf-professional_category",
        value_text: "DJ",
        value_json: null,
        field: makeField(IAC_CAT_ID, "professional_category", "Professional Category", true),
      },
      {
        id: "f2",
        profile_id: PROFILE_ID,
        field_id: "cf-area_of_expertise",
        value_text: "Progressive Electronic Sets",
        value_json: null,
        field: makeField(IAC_CAT_ID, "area_of_expertise", "Area of Expertise", true),
      },
      {
        id: "f3",
        profile_id: PROFILE_ID,
        field_id: "cf-professional_journey",
        value_text: "Started mixing vinyl at college festivals.",
        value_json: null,
        field: makeField(IAC_CAT_ID, "professional_journey", "Professional Journey", true),
      },
      {
        id: "f4",
        profile_id: PROFILE_ID,
        field_id: "cf-featured_work",
        value_text: null,
        value_json: [{ title: "Sunset Sessions Tour", description: "10 cities", imageUrl: "", link: "https://example.in/tour" }],
        field: makeField(IAC_CAT_ID, "featured_work", "Featured Work", true),
      },
      {
        id: "f5",
        profile_id: PROFILE_ID,
        field_id: "cf-achievements_recognition",
        value_text: null,
        value_json: [{ title: "Top 10 Club DJs India", organization: "Festival Guild", year: "2025", description: "", imageUrl: "", link: "" }],
        field: makeField(IAC_CAT_ID, "achievements_recognition", "Achievements", true),
      },
      {
        id: "f6",
        profile_id: PROFILE_ID,
        field_id: "cf-media_publications",
        value_text: null,
        value_json: [{ title: "Backstage Profile", publisher: "Music Weekly", year: "2025", imageUrl: "", link: "https://example.in/press" }],
        field: makeField(IAC_CAT_ID, "media_publications", "Media", true),
      },
      {
        id: "f7",
        profile_id: PROFILE_ID,
        field_id: "cf-professional_links",
        value_text: null,
        value_json: { youtubeChannel: "https://youtube.com/@kabir", instagram: "https://instagram.com/kabir" },
        field: makeField(IAC_CAT_ID, "professional_links", "Professional Links", true),
      },
    ];

    const iacExtracted = extractIacViewData(iacProfile, fvs);
    expect(iacExtracted.professionalCategoryDisplay).toBe("DJ");

    const html = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: iacProfile,
        category: iacCat,
        fieldValues: fvs,
        sections: [],
        media: [],
      })
    );

    const idxAbout = html.indexOf('id="about"');
    const idxJourney = html.indexOf('id="professional-journey"');
    const idxWork = html.indexOf('id="featured-work"');
    const idxAch = html.indexOf('id="achievements"');
    const idxMedia = html.indexOf('id="media-publications"');
    const idxLinks = html.indexOf('id="professional-links"');

    expect(idxAbout).toBeGreaterThan(-1);
    expect(idxJourney).toBeGreaterThan(idxAbout);
    expect(idxWork).toBeGreaterThan(idxJourney);
    expect(idxAch).toBeGreaterThan(idxWork);
    expect(idxMedia).toBeGreaterThan(idxAch);
    expect(idxLinks).toBeGreaterThan(idxMedia);
  });

  it("renders IAC and WKA options inside Create Profile DynamicProfileEditor and loads dedicated forms cleanly", () => {
    const iacCat = makeCategory("iac");
    const wkaCat = makeCategory("wka");
    const baseCats = DEFAULT_CATEGORIES.map((c, idx) => ({ id: `cat-${idx}`, ...c }));

    const iacEditorHtml = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: baseCats.map((c) => (c.slug === "iac" ? iacCat : c.slug === "wka" ? wkaCat : c)),
        categoryFields: [],
        initialCategorySlug: "iac",
      })
    );
    expect(iacEditorHtml).toContain("Create IAC Profile");
    expect(iacEditorHtml).toContain("IAC – Influencers, Artists &amp; Celebrities");
    expect(iacEditorHtml).toContain("WKA – Wonder Kids &amp; Young Achievers");
    expect(iacEditorHtml).toContain("Section 3 – Featured Work (Repeatable)");
    expect(iacEditorHtml).toContain("Section 6 – Professional Links");

    const wkaEditorHtml = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: baseCats.map((c) => (c.slug === "iac" ? iacCat : c.slug === "wka" ? wkaCat : c)),
        categoryFields: [],
        initialCategorySlug: "wka",
      })
    );
    expect(wkaEditorHtml).toContain("Create WKA Profile");
    expect(wkaEditorHtml).toContain("Section 4 – Talent Showcase (Repeatable)");
    expect(wkaEditorHtml).toContain("Section 7 – Parent / Guardian Consent");
  });

  it("wires API routes (create draft, patch slug, submit validation, section_item upload, and admin custom category approval)", async () => {
    // 1. POST /api/profiles for IAC records custom slug + pending custom subcategory
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: USER_ID,
      email: "creator@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    const insertedSubcats: Array<Record<string, unknown>> = [];
    const createdProfiles: Array<Record<string, unknown>> = [];
    mockCreateClient.mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: makeCategory("iac"), error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "profile_subcategories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    order: async () => ({ data: [], error: null }),
                  }),
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
            insert: async (row: Record<string, unknown>) => {
              insertedSubcats.push(row);
              return { error: null };
            },
          };
        }
        if (table === "profiles") {
          return {
            insert: (row: Record<string, unknown>) => {
              createdProfiles.push(row);
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: PROFILE_ID, biznex_id: "BNP-IAC-2026-001001", ...row },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { id: "cf-1", field_key: "professional_category" },
                  { id: "cf-2", field_key: "custom_category" },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return { upsert: async () => ({ error: null }) };
        }
        return {};
      },
    });
    mockCreateAdminClient.mockReturnValueOnce({
      from: () => ({ insert: async () => ({ error: null }) }),
    });

    const createRes = await profilesPost(
      new Request("https://biznexpedia.com/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: IAC_CAT_ID,
          displayName: "Meera Kapoor",
          tagline: "Classical Dancer",
          overview: "Classical performer and choreographer.",
          description: "Performs Bharatanatyam internationally.",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
          slug: "meera-kapoor-live",
          fieldValues: {
            professional_category: "Other",
            custom_category: "Sand Artist",
            short_intro: "Classical performer and choreographer.",
            area_of_expertise: "Sand & Visual Performance",
          },
        }),
      })
    );
    expect(createRes.status).toBe(201);
    expect(createdProfiles[0]?.slug).toBe("meera-kapoor-live");
    expect(insertedSubcats[0]?.label).toBe("Sand Artist");
    expect(insertedSubcats[0]?.status).toBe("pending");
    expect(insertedSubcats[0]?.is_active).toBe(false);

    // 2. PATCH /api/profiles/[id] allows video/reel links while blocking unsafe non-http(s) schemes
    mockGetCurrentUserContext.mockResolvedValue({
      userId: USER_ID,
      email: "creator@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          const updChain = {
            eq: () => updChain,
            in: () => updChain,
            is: () => updChain,
            select: () => ({
              maybeSingle: async () => ({
                data: { id: PROFILE_ID, slug: "meera-kapoor" },
                error: null,
              }),
            }),
          };
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: PROFILE_ID,
                      owner_user_id: USER_ID,
                      category_id: IAC_CAT_ID,
                      editorial_status: "draft",
                      category: { slug: "iac" },
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: () => updChain,
          };
        }
        if (table === "profile_subcategories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    order: async () => ({ data: [], error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === "profile_sections") {
          return {
            delete: () => ({
              eq: async () => ({ error: null }),
            }),
            insert: async () => ({ error: null }),
          };
        }
        return {
          upsert: async () => ({ error: null }),
        };
      },
    });
    const badPatchRes = await profilePatch(
      new Request(`https://biznexpedia.com/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: IAC_CAT_ID,
          displayName: "Meera Kapoor",
          fieldValues: {
            professional_category: "DJ",
            professional_links: { youtubeChannel: "javascript:alert(1)" },
          },
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(badPatchRes.status).toBe(400);

    const videoPatchRes = await profilePatch(
      new Request(`https://biznexpedia.com/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: IAC_CAT_ID,
          displayName: "Meera Kapoor",
          fieldValues: {
            professional_category: "DJ",
            professional_links: { youtubeChannel: "https://youtu.be/abc123" },
          },
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(videoPatchRes.status).toBe(200);
    mockGetCurrentUserContext.mockReset();
    mockCreateAdminClient.mockReset();

    // 3. POST /api/profiles/[id]/submit blocks incomplete WKA profile missing guardian consent
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: USER_ID,
      email: "creator@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateAdminClient.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      }),
    });
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: {
                  display_name: "Ananya",
                  tagline: "Robotics Kid",
                  overview: "Young inventor from Pune.",
                  description: "Full biography of the young robotics achiever.",
                  city: "Pune",
                  state: "Maharashtra",
                  country: "India",
                  logo_url: "https://cdn.example.in/p.jpg",
                  slug: "ananya",
                  owner_user_id: USER_ID,
                  category: { slug: "wka" },
                  field_values: [
                    { value_text: "Coding / Robotics", field: { field_key: "talent_category" } },
                    { value_text: "2014", field: { field_key: "birth_year" } },
                    { value_text: "Robotics", field: { field_key: "area_of_excellence" } },
                  ],
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
    const submitRes = await profileSubmitPost(
      new Request(`https://biznexpedia.com/api/profiles/${PROFILE_ID}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(submitRes.status).toBe(400);

    // 4. POST /api/upload accepts purpose = "section_item" on Free account
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: USER_ID,
      email: "free@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateAdminClient.mockReturnValueOnce({
      storage: {
        from: () => ({
          upload: async () => ({ data: { path: "p.jpg" }, error: null }),
          getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example.in/${p}` } }),
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: { id: PROFILE_ID, owner_user_id: USER_ID, editorial_status: "draft" },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "work.png", { type: "image/png" }));
    fd.append("purpose", "section_item");
    fd.append("profileId", PROFILE_ID);
    const upRes = await uploadPost(new Request("https://biznexpedia.com/api/upload", { method: "POST", body: fd }));
    expect(upRes.status).toBe(200);
    const upJson = await upRes.json();
    expect(upJson.publicUrl).toContain("/section_item/");

    // 5. Admin approves pending custom subcategory via /api/admin/subcategories
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: ADMIN_ID,
      email: "admin@biznexpedia.com",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const subcatUpdates: Array<Record<string, unknown>> = [];
    const approvedFieldUpserts: Array<Record<string, unknown>> = [];
    mockCreateAdminClient.mockReturnValueOnce({
      from: (table: string) => {
        if (table === "profile_subcategories") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "subcat-1",
                    category_id: IAC_CAT_ID,
                    label: "Sand Artist",
                    status: "pending",
                    requested_profile_id: PROFILE_ID,
                  },
                  error: null,
                }),
              }),
            }),
            update: (patch: Record<string, unknown>) => {
              subcatUpdates.push(patch);
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({ data: { id: "subcat-1", ...patch }, error: null }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: PROFILE_ID, category_id: IAC_CAT_ID, category: { slug: "iac" } },
                  error: null,
                }),
              }),
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { id: "cf-app-cat" }, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return {
            upsert: async (row: Record<string, unknown>) => {
              approvedFieldUpserts.push(row);
              return { error: null };
            },
          };
        }
        return {};
      },
    });
    const appRes = await adminSubcatPost(
      new Request("https://biznexpedia.com/api/admin/subcategories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_request",
          id: "66666666-6666-4666-8666-666666666666",
        }),
      })
    );
    expect(appRes.status).toBe(200);
    expect(subcatUpdates[0]?.status).toBe("approved");
    expect(subcatUpdates[0]?.is_active).toBe(true);
    expect(approvedFieldUpserts[0]?.value_text).toBe("Sand Artist");
  });

  it("ships idempotent PostgreSQL migration with DJ, Salon and Makeup Industry, and private RLS guardian fields", () => {
    const sqlPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "202612300001_iac_wka_profile_modules.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toContain("'iac'");
    expect(sql).toContain("'wka'");
    expect(sql).toContain("DELETE FROM public.profile_subcategories");
    expect(sql).toContain("'makeup-artist', 'hair-stylist'");
    expect(sql).toContain("'Salon and Makeup Industry'");
    expect(sql).toContain("'DJ'");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");

    // Verify all 7 WKA guardian fields are explicitly marked is_public = FALSE, is_searchable = FALSE
    for (const key of [
      "guardian_name",
      "guardian_relationship",
      "guardian_relationship_other",
      "guardian_email",
      "guardian_mobile",
      "guardian_profile_consent",
      "guardian_image_consent",
    ]) {
      expect(sql).toMatch(
        new RegExp(`\\(v_wka,\\s*'${key}'[^\\n]*FALSE,\\s*FALSE,\\s*'guardian_private'`)
      );
    }
  });
});
