import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const {
  mockGetCurrentUserContext,
  mockCreateClient,
  mockCreateAdminClient,
  mockCheckRateLimit,
  mockDispatchNotification,
  mockLogAuditEvent,
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockLogAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/profiles/new",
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

import { POST as profilesPost } from "@/app/api/profiles/route";
import { PATCH as profilePatch } from "@/app/api/profiles/[id]/route";
import { POST as profileSubmitPost } from "@/app/api/profiles/[id]/submit/route";
import { BrandProfileForm } from "@/components/forms/brand-profile-form";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import { PublicProfileView } from "@/components/public/profile-view";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import {
  BRAND_CATEGORIES,
  BRAND_DISTRIBUTION_CHANNELS,
  BRAND_MARKET_PRESENCE_OPTIONS,
  BRAND_OWNERSHIP_TYPES,
  extractBrandViewData,
  normalizeBrandFieldValues,
  validateBrandSubmission,
} from "@/lib/profiles/brand";
import type { Category, CategoryField, Profile, ProfileFieldValue } from "@/types/database";

const BRD_CAT_UUID = "33333333-3333-4333-8333-333333333303";
const PROFILE_UUID = "dd3c403f-d1e9-4782-ada9-1373c70d3544";
const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";

const BRD_CATEGORY: Category = {
  id: BRD_CAT_UUID,
  slug: "brand",
  name: "Brands",
  singular_name: "Brand",
  description: "Consumer brands, product lines, and D2C labels",
  icon: "Sparkles",
  id_prefix: "BRD",
  is_paid_required: true,
  default_plan_amount_paise: 49900,
  validity_days: 365,
  sort_order: 3,
  is_active: true,
};

const BRD_FIELDS: CategoryField[] = [
  "parent_company",
  "brand_category",
  "flagship_offerings",
  "origin_story",
  "distribution_channels",
  "brand_origin_city",
  "brand_origin_state",
  "brand_origin_country",
  "legal_company_name",
  "ownership_type",
  "founders_list",
  "leadership_list",
  "products_list",
  "services_list",
  "brand_usp",
  "target_audience",
  "customer_segment",
  "industry_segment",
  "market_presence",
  "distribution_channels_other",
  "operational_locations",
  "awards_recognition",
  "brand_certifications",
  "brand_milestones",
  "strategic_partnerships",
  "available_for_franchise",
  "available_for_dealership",
  "franchise_inquiry_link",
  "csr_initiatives",
  "official_references",
  "seo_keywords",
  "canonical_url",
  "og_image_url",
].map((field_key, idx) => ({
  id: `field-${idx + 1}`,
  category_id: BRD_CAT_UUID,
  field_key,
  label: field_key,
  field_type: "text",
  placeholder: null,
  help_text: null,
  options_json: [],
  validation_rules: {},
  is_required: false,
  is_searchable: true,
  is_public: true,
  section_group: "general",
  sort_order: idx + 1,
}));

function buildSampleBrandProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: PROFILE_UUID,
    biznex_id: "BZN-BRD-00001",
    slug: "shridha-brandlift-technologies",
    owner_user_id: OWNER_UUID,
    category_id: BRD_CAT_UUID,
    display_name: "Shridha BrandLift Technologies",
    tagline: "Building Brands. Creating Impact.",
    overview: "Digital Marketing, Brand Development, Media Production & Content Marketing brand.",
    description: "Founded to help regional enterprises establish resilient digital identities.",
    primary_industry_or_role: "Media & Publishing",
    established_year: 2022,
    address_line1: "Plot 12, Civil Lines",
    address_line2: "",
    city: "Gondia",
    district: "Gondia",
    state: "Maharashtra",
    pin_code: "441601",
    country: "India",
    public_email: "hello@brandlift.example.com",
    public_phone_country_code: "+91",
    public_phone: "9876543210",
    website_url: "https://brandlift.example.com",
    social_links: { linkedin: "https://linkedin.com/company/brandlift" },
    logo_url: "",
    cover_url: "",
    editorial_status: "approved",
    publication_status: "published",
    verification_status: "verified",
    subscription_status: "active",
    payment_status: "paid",
    is_featured: false,
    featured_rank: null,
    view_count: 15,
    contact_click_count: 2,
    published_by: OWNER_UUID,
    rejected_reason: null,
    suspended_reason: null,
    published_at: "2026-12-20T00:00:00Z",
    seo_title: "Shridha BrandLift Technologies | BizNexpedia",
    seo_description: "Building Brands. Creating Impact.",
    deleted_at: null,
    created_at: "2026-12-19T00:00:00Z",
    updated_at: "2026-12-20T00:00:00Z",
    ...overrides,
  };
}

describe("Brand (BRD) Profile Enhancement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 10, resetAt: Date.now() + 60000 });
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  it("1. Normalizes all 7 sections, preserves legacy Brand fields, and rejects unsafe URLs or invalid years", () => {
    expect(BRAND_CATEGORIES.length).toBeGreaterThanOrEqual(9);
    expect(BRAND_OWNERSHIP_TYPES).toContain("Private Limited");
    expect(BRAND_MARKET_PRESENCE_OPTIONS).toEqual([
      "Local",
      "Regional",
      "National",
      "International",
      "Global",
    ]);
    expect(BRAND_DISTRIBUTION_CHANNELS).toContain("E-commerce Platforms");

    const validNorm = normalizeBrandFieldValues({
      parent_company: "Shridha Group",
      brand_category: "Media & Publishing",
      flagship_offerings: "Brand Strategy\nMedia Production",
      origin_story: "Started in Gondia in 2022.",
      distribution_channels: ["Online Store", "Digital service delivery and partner network"],
      brand_origin_city: "Gondia",
      brand_origin_state: "Maharashtra",
      brand_origin_country: "India",
      legal_company_name: "Shridha BrandLift Technologies LLP",
      ownership_type: "LLP",
      founders_list: [{ name: "Vaibhav Gadhave", role: "Founder" }],
      leadership_list: [{ name: "Aarti Sharma", role: "Brand Head" }],
      products_list: [{ name: "BrandKit Pro", description: "Identity kit", category: "SaaS" }],
      services_list: [{ name: "Brand Audit", description: "360 positioning review" }],
      brand_usp: "Hyperlocal multilingual execution",
      target_audience: "MSME founders",
      customer_segment: "B2B",
      industry_segment: "Brand Consulting",
      market_presence: "National",
      operational_locations: [{ city: "Pune", state: "Maharashtra", country: "India" }],
      awards_recognition: [{ name: "Best Emerging Brand", organization: "MSME Forum", year: "2025" }],
      brand_certifications: [{ name: "ISO 9001", authority: "BSI", year: "2024" }],
      brand_milestones: [{ title: "100 Clients", description: "Crossed 100 brands", year: "2025" }],
      strategic_partnerships: [
        { name: "Partner One", description: "Co-marketing", website: "https://partner.example.com" },
      ],
      available_for_franchise: true,
      available_for_dealership: false,
      franchise_inquiry_link: "https://brandlift.example.com/franchise",
      csr_initiatives: [
        { name: "Youth Design Grant", description: "Free branding workshops", link: "https://brandlift.example.com/csr" },
      ],
      official_references: ["https://news.example.com/brandlift"],
      seo_keywords: "brandlift, gondia, branding, gondia",
      canonical_url: "https://biznexpedia.com/profiles/shridha-brandlift-technologies",
      og_image_url: "https://brandlift.example.com/og.png",
    });

    expect(validNorm.error).toBeUndefined();
    expect(validNorm.fieldValues.distribution_channels).toEqual([
      "Online Store",
      "Digital service delivery and partner network",
    ]);
    expect(validNorm.fieldValues.seo_keywords).toEqual(["brandlift", "gondia", "branding"]);

    const unsafePartner = normalizeBrandFieldValues({
      strategic_partnerships: [{ name: "Bad", description: "Test", website: "javascript:alert(1)" }],
    });
    expect(unsafePartner.error).toMatch(/http\(s\) URL/i);

    const badYear = normalizeBrandFieldValues({
      awards_recognition: [{ name: "Award", organization: "Org", year: "1700" }],
    });
    expect(badYear.error).toMatch(/year/i);

    const unsafeRef = normalizeBrandFieldValues({
      official_references: ["ftp://insecure.example.com"],
    });
    expect(unsafeRef.error).toMatch(/http\(s\) URL/i);
  });

  it("2. Validates submission cleanly without requiring turnover, employees, GST, or PAN", () => {
    const missing = validateBrandSubmission({
      displayName: "A",
      overview: "Short",
      city: "",
      state: "",
      fieldValues: {},
      requireDeclaration: true,
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors.length).toBeGreaterThanOrEqual(5);

    const valid = validateBrandSubmission({
      displayName: "Shridha BrandLift",
      overview: "Full brand encyclopedia entry describing offerings and market history.",
      city: "Gondia",
      state: "Maharashtra",
      fieldValues: {
        brand_category: "Media & Publishing",
        products_list: [{ name: "Identity Suite", description: "Rebrand kit", category: "Service" }],
        brand_declaration_accepted: true,
      },
      requireDeclaration: true,
    });
    expect(valid.ok).toBe(true);
    expect(valid.errors).toEqual([]);
  });

  it("3. Renders 7-section BrandProfileForm and routes Brand inside DynamicProfileEditor without merging Business", () => {
    const html = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: DEFAULT_CATEGORIES.map((c, i) => ({
          ...c,
          id: c.slug === "brand" ? BRD_CAT_UUID : `cat-${i}`,
          created_at: "2026-01-01T00:00:00Z",
        })),
        categoryFields: BRD_FIELDS,
        initialCategorySlug: "brand",
      })
    );

    expect(html).toContain("Create Brand Profile");
    expect(html).toContain("Section 1 — Core Brand Identity");
    expect(html).toContain("Section 2 — Ownership &amp; Leadership");
    expect(html).toContain("Section 3 — Products, Services &amp; Market Presence");
    expect(html).toContain("Section 4 — Brand Authority, Recognition &amp; Expansion");
    expect(html).toContain("Section 5 — Headquarters &amp; Public Contact Information");
    expect(html).toContain("Section 6 — Media &amp; Brand Gallery");
    expect(html).toContain("Section 7 — Verification, Official Sources &amp; SEO");
    expect(html).toContain("Section 8 — Business Registrations &amp; Certifications");
    expect(html).toContain("GST Registration");
    expect(html).toContain("1600 × 400 px");
    expect(html).toContain("Save Draft");
    expect(html).toContain("Preview Profile");
    expect(html).toContain("Submit for Review");
    expect(html).not.toContain("Annual Turnover");
    expect(html).not.toContain("PAN Number");

    const businessHtml = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: DEFAULT_CATEGORIES.map((c, i) => ({
          ...c,
          id: `cat-${i}`,
          created_at: "2026-01-01T00:00:00Z",
        })),
        categoryFields: [],
        initialCategorySlug: "business",
      })
    );
    expect(businessHtml).toContain("1600 × 400 px");

    const pendingNoticeHtml = renderToStaticMarkup(
      React.createElement(BrandProfileForm, {
        categories: [BRD_CATEGORY],
        brandCategoryId: BRD_CAT_UUID,
        enhancementFieldsInDb: false,
        onSelectCategoryId: vi.fn(),
      })
    );
    expect(pendingNoticeHtml).toContain("202612280001_brand_profile_enhancement.sql");
  });

  it("4. Renders PublicProfileView with structured Brand cards, legacy compatibility, and verified date visibility", () => {
    const brandFields: Array<ProfileFieldValue & { field?: CategoryField | null }> = [
      {
        id: "fv-1",
        profile_id: PROFILE_UUID,
        field_id: "field-2",
        value_text: "Media & Publishing",
        value_json: null,
        field: BRD_FIELDS.find((f) => f.field_key === "brand_category"),
      },
      {
        id: "fv-2",
        profile_id: PROFILE_UUID,
        field_id: "field-4",
        value_text: "Started in Gondia to elevate regional brands.",
        value_json: null,
        field: BRD_FIELDS.find((f) => f.field_key === "origin_story"),
      },
      {
        id: "fv-3",
        profile_id: PROFILE_UUID,
        field_id: "field-13",
        value_text: null,
        value_json: [{ name: "BrandLift Studio", description: "Brand design platform", category: "SaaS" }],
        field: BRD_FIELDS.find((f) => f.field_key === "products_list"),
      },
      {
        id: "fv-4",
        profile_id: PROFILE_UUID,
        field_id: "field-15",
        value_text: "Hyperlocal Brand Positioning",
        value_json: null,
        field: BRD_FIELDS.find((f) => f.field_key === "brand_usp"),
      },
    ];

    const verifiedHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: buildSampleBrandProfile(),
        category: BRD_CATEGORY,
        fieldValues: brandFields,
        sections: [],
        media: [],
        canDisplayPremiumContact: true,
        isPremiumActive: true,
        lastVerifiedDate: "2026-12-27T10:00:00.000Z",
      })
    );

    expect(verifiedHtml).toContain("Shridha BrandLift Technologies");
    expect(verifiedHtml).toContain("Media &amp; Publishing");
    expect(verifiedHtml).toContain("BrandLift Studio");
    expect(verifiedHtml).toContain("Hyperlocal Brand Positioning");
    expect(verifiedHtml).toContain("Last Verified");
    expect(verifiedHtml).not.toContain("Brand Milestones"); // hidden when empty

    const unverifiedHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: buildSampleBrandProfile({ verification_status: "not_requested" }),
        category: BRD_CATEGORY,
        fieldValues: brandFields,
        sections: [],
        media: [],
        lastVerifiedDate: "2026-12-27T10:00:00.000Z",
      })
    );
    expect(unverifiedHtml).not.toContain("Last Verified");
  });

  it("5. Allows incomplete Brand draft creation (POST), enforces owner check on PATCH, and validates submit", async () => {
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_UUID,
      email: "owner@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
      accountType: "business",
    });

    const insertMock = vi.fn().mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: PROFILE_UUID, slug: "my-new-brand" }, error: null }),
      }),
    });

    mockCreateClient.mockReturnValue({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: { id: BRD_CAT_UUID, slug: "brand", is_paid_required: true }, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "profiles") {
          return { insert: insertMock };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: BRD_FIELDS, error: null }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return {
            upsert: () => Promise.resolve({ error: null }),
            insert: () => Promise.resolve({ error: null }),
          };
        }
        if (table === "submission_events") {
          return { insert: () => Promise.resolve({ error: null }) };
        }
        return {};
      },
    });
    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        insert: () => Promise.resolve({ error: null }),
      }),
    });

    const draftReq = new Request("http://localhost/api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryId: BRD_CAT_UUID,
        displayName: "Minimal Draft Brand",
        tagline: "",
        overview: "",
        fieldValues: {
          brand_category: "D2C & Retail",
          founders_list: [{ name: "Rohan Mehta", role: "Founder" }],
        },
      }),
    });

    const draftRes = await profilesPost(draftReq);
    expect(draftRes.status).toBe(201);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        primary_industry_or_role: "D2C & Retail",
      })
    );

    // Non-owner PATCH returns 403
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OTHER_UUID,
      email: "other@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
      accountType: "business",
    });

    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    id: PROFILE_UUID,
                    owner_user_id: OWNER_UUID,
                    editorial_status: "draft",
                    category: { slug: "brand" },
                  },
                  error: null,
                }),
            }),
          }),
        }),
      }),
    });

    const patchRes = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: BRD_CAT_UUID, displayName: "Hack Brand" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(patchRes.status).toBe(403);

    // Submit blocks incomplete Brand profile (missing overview / offerings / HQ)
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_UUID,
      email: "owner@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
      accountType: "business",
    });
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profile_edit_requests") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => Promise.resolve({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      },
    });
    mockCreateClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: PROFILE_UUID,
                        owner_user_id: OWNER_UUID,
                        display_name: "Draft Brand",
                        overview: "",
                        city: "",
                        state: "",
                        category: { slug: "brand" },
                        field_values: [],
                      },
                      error: null,
                    }),
                }),
              }),
            }),
          };
        }
        return {};
      },
    });

    const badSubmitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(badSubmitRes.status).toBe(400);
    const badSubmitJson = await badSubmitRes.json();
    expect(badSubmitJson.error).toMatch(/overview/i);
  });

  it("6. Verifies Brand enhancement migration SQL & seed parity preserve existing fields and categories", () => {
    const migPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "202612280001_brand_profile_enhancement.sql"
    );
    const seedPath = path.join(process.cwd(), "supabase", "seed.sql");

    const migSql = fs.readFileSync(migPath, "utf8");
    const seedSql = fs.readFileSync(seedPath, "utf8");

    expect(migSql).toContain("WHERE slug = 'brand'");
    expect(migSql).toContain("ON CONFLICT (category_id, field_key) DO UPDATE");
    expect(migSql).toContain("founders_list");
    expect(migSql).toContain("leadership_list");
    expect(migSql).toContain("products_list");
    expect(migSql).toContain("services_list");
    expect(migSql).toContain("brand_usp");
    expect(migSql).toContain("official_references");
    expect(migSql).toContain("CREATE OR REPLACE FUNCTION public.get_public_profiles");
    expect(migSql).toContain("GRANT EXECUTE ON FUNCTION public.get_public_profiles");
    expect(migSql).not.toContain("DROP TABLE");
    expect(migSql).not.toContain("DELETE FROM public.profiles");

    expect(seedSql).toContain("legal_company_name");
    expect(seedSql).toContain("brand_milestones");
    expect(seedSql).toContain("canonical_url");

    // Preserve all 8 categories in registry
    expect(DEFAULT_CATEGORIES.map((c) => c.slug)).toEqual([
      "individual",
      "business",
      "brand",
      "organisation",
      "institution",
      "doctor",
      "iac",
      "wka",
    ]);

    // Ensure extractBrandViewData tolerates minimal profile + empty fieldValues
    const emptyExtracted = extractBrandViewData(buildSampleBrandProfile(), []);
    expect(emptyExtracted.defaultSeoTitle).toContain("Shridha BrandLift Technologies");
  });
});
