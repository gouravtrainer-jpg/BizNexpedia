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
import { POST as adminProfileActionPost } from "@/app/api/admin/profiles/[id]/action/route";
import { IndividualProfileForm } from "@/components/forms/individual-profile-form";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import { PublicProfileView } from "@/components/public/profile-view";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import {
  INDIVIDUAL_PROFESSIONAL_CATEGORIES,
  extractIndividualViewData,
  normalizeIndividualFieldValues,
  validateIndividualSubmission,
} from "@/lib/profiles/individual";
import { mergeUpsertInputIntoSnapshot } from "@/lib/profiles/edit-requests";
import type { Category, CategoryField, Profile, ProfileFieldValue, ProfileStagedSnapshot } from "@/types/database";

const IND_CAT_UUID = "11111111-1111-4111-8111-111111111101";
const BIZ_CAT_UUID = "22222222-2222-4222-8222-222222222202";
const PROFILE_UUID = "550e8400-e29b-41d4-a716-446655440999";
const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";

const IND_CATEGORY: Category = {
  id: IND_CAT_UUID,
  slug: "individual",
  name: "Individuals",
  singular_name: "Individual",
  description: "Founders, executives, trainers, teachers, speakers, and specialists.",
  icon: "UserCheck",
  id_prefix: "IND",
  is_paid_required: false,
  default_plan_amount_paise: 0,
  validity_days: 365,
  sort_order: 1,
  is_active: true,
};

const BIZ_CATEGORY: Category = {
  id: BIZ_CAT_UUID,
  slug: "business",
  name: "Businesses",
  singular_name: "Business",
  description: "Enterprises and service providers.",
  icon: "Building2",
  id_prefix: "BIZ",
  is_paid_required: true,
  default_plan_amount_paise: 199900,
  validity_days: 365,
  sort_order: 2,
  is_active: true,
};

function makeFieldValueRow(
  key: string,
  val: unknown
): ProfileFieldValue & { field: CategoryField } {
  const isJson = Array.isArray(val);
  return {
    id: `fv-${key}`,
    profile_id: PROFILE_UUID,
    field_id: `cf-${key}`,
    value_text: !isJson && val !== null && val !== undefined ? String(val) : null,
    value_json: isJson ? val : null,
    field: {
      id: `cf-${key}`,
      category_id: IND_CAT_UUID,
      field_key: key,
      label: key,
      field_type: isJson ? "tags" : "text",
      placeholder: null,
      help_text: null,
      options_json: [],
      validation_rules: {},
      is_required: false,
      is_searchable: true,
      is_public: true,
      section_group: "details",
      sort_order: 1,
    },
  };
}

describe("Individual (IND) Profile Enhancement — Complete Feature Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 15,
      retryAfterSeconds: 0,
    });
  });

  it("preserves all six categories cleanly and keeps Trainer/Teacher classifications separate from Doctor", () => {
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
    expect(INDIVIDUAL_PROFESSIONAL_CATEGORIES).toContain("Trainer");
    expect(INDIVIDUAL_PROFESSIONAL_CATEGORIES).toContain("Teacher");
    expect(INDIVIDUAL_PROFESSIONAL_CATEGORIES).toContain("Educator");
  });

  it("validates experience years, currentlyWorking, duplicate tags, URLs, services, collaboration, stats & submission", () => {
    // Reject End Year < Start Year
    const badYearRes = normalizeIndividualFieldValues({
      experience_entries: [
        {
          organizationName: "YCCE",
          designation: "Lecturer",
          startYear: "2022",
          endYear: "2019",
          currentlyWorking: false,
          rolesAndResponsibilities: "Teaching",
        },
      ],
    });
    expect(badYearRes.error).toContain("End Year cannot be earlier than Start Year");

    // Currently Working Here clears End Year cleanly
    const curWorkingRes = normalizeIndividualFieldValues({
      experience_entries: [
        {
          organizationName: "YCCE",
          designation: "Trainer",
          startYear: "2020",
          endYear: "2024",
          currentlyWorking: true,
          rolesAndResponsibilities: "Conducting bootcamps",
        },
      ],
    });
    expect(curWorkingRes.error).toBeUndefined();
    expect(
      (curWorkingRes.fieldValues.experience_entries as Array<{ endYear: string }>)[0]?.endYear
    ).toBe("");

    // Negative statistics rejected
    const negStatRes = normalizeIndividualFieldValues({
      total_workshops_conducted: "-5",
    });
    expect(negStatRes.error).toContain("Total Workshops Conducted");

    // Unsafe URLs rejected in Books and Projects
    expect(
      normalizeIndividualFieldValues({
        books_authored: [{ name: "Bad Book", link: "javascript:alert(1)" }],
      }).error
    ).toContain("invalid Amazon or website URL");

    expect(
      normalizeIndividualFieldValues({
        projects_list: [{ name: "Bad Project", description: "Desc", url: "javascript:void(0)" }],
      }).error
    ).toContain("invalid Project URL");

    // Deduplicates Core Skills / Subjects / Certifications & clears collaboration types when No
    const normalized = normalizeIndividualFieldValues({
      professional_category: "Trainer",
      total_experience_years: "8",
      employment_type: "Freelance",
      working_mode: "Both",
      core_skills: ["Python", "python", "Leadership"],
      subjects_topics: ["AI", "ai", "Public Speaking"],
      certifications_list: ["PMP", "pmp"],
      services_offered: ["Corporate Training", "Other"],
      services_offered_other: "Custom L&D Curriculum",
      available_for_collaboration: false,
      collaboration_types: ["Webinar", "Podcast"],
      career_highlights: "Trained 5,000+ engineers across India.",
    });
    expect(normalized.error).toBeUndefined();
    expect(normalized.fieldValues.core_skills).toEqual(["Python", "Leadership"]);
    expect(normalized.fieldValues.expertise_areas).toEqual(["Python", "Leadership"]);
    expect(normalized.fieldValues.subjects_topics).toEqual(["AI", "Public Speaking"]);
    expect(normalized.fieldValues.certifications_list).toEqual(["PMP"]);
    expect(normalized.fieldValues.services_offered_other).toBe("Custom L&D Curriculum");
    expect(normalized.fieldValues.collaboration_types).toEqual([]);

    // Full submission validation blocks missing core fields cleanly
    const incompleteSubmit = validateIndividualSubmission({
      displayName: "Dr. Vikram",
      overview: "",
      city: "Nagpur",
      state: "Maharashtra",
      fieldValues: {},
    });
    expect(incompleteSubmit.ok).toBe(false);
    expect(incompleteSubmit.errors.some((e) => e.includes("Encyclopedia Overview"))).toBe(true);
    expect(incompleteSubmit.errors.some((e) => e.includes("Core Skill"))).toBe(true);
  });

  it("supports IND incomplete draft saving, server normalization, non-owner 403, and staged edit preservation", async () => {
    const insertedProfiles: Array<Record<string, unknown>> = [];
    const upsertedFields: Array<Array<Record<string, unknown>>> = [];

    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_UUID,
      email: "trainer@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: { full_name: "Aarav Mehta" },
    });

    mockCreateClient.mockResolvedValue({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: IND_CATEGORY, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "profiles") {
          return {
            insert: (payload: Record<string, unknown>) => {
              insertedProfiles.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: PROFILE_UUID,
                      biznex_id: "BNP-IND-2026-002100",
                      ...payload,
                    },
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
                  { id: "cf-profcat", field_key: "professional_category" },
                  { id: "cf-qual", field_key: "qualifications_list" },
                  { id: "cf-exp", field_key: "experience_entries" },
                  { id: "cf-books", field_key: "books_authored" },
                  { id: "cf-proj", field_key: "projects_list" },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return {
            upsert: async (rows: Array<Record<string, unknown>>) => {
              upsertedFields.push(rows);
              return { error: null };
            },
          };
        }
        return {};
      },
    });
    mockCreateAdminClient.mockReturnValue({
      from: () => ({ insert: async () => ({ error: null }) }),
    });

    // 1. Save incomplete Individual draft with Facebook, Portfolio & repeatable entries -> 201 Created
    const draftRes = await profilesPost(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: IND_CAT_UUID,
          displayName: "Aarav Mehta",
          websiteUrl: "https://aaravportfolio.in",
          socialLinks: {
            facebook: "https://facebook.com/aaravmehta",
            linkedin: "https://linkedin.com/in/aaravmehta",
          },
          fieldValues: {
            professional_category: "Trainer",
            qualifications_list: [
              {
                qualificationName: "MBA HR",
                universityOrInstitute: "Symbiosis Pune",
                completionYear: "2018",
              },
            ],
            experience_entries: [
              {
                organizationName: "SkillIndia Lab",
                designation: "Lead Facilitator",
                startYear: "2021",
                endYear: "",
                currentlyWorking: true,
                rolesAndResponsibilities: "Delivered nationwide faculty programs",
              },
            ],
            books_authored: [
              { name: "Facilitation Playbook", link: "https://amazon.in/dp/B099" },
            ],
            projects_list: [
              { name: "EdTech Open Kit", description: "Open-source rubric tool", url: "https://edtech.in" },
            ],
          },
        }),
      })
    );
    expect(draftRes.status).toBe(201);
    expect(insertedProfiles[0]?.primary_industry_or_role).toBe("Trainer");
    expect((insertedProfiles[0]?.social_links as { facebook?: string })?.facebook).toBe(
      "https://facebook.com/aaravmehta"
    );
    expect(upsertedFields[0]).toHaveLength(5);

    // 2. Reject invalid Experience End Year < Start Year server-side -> 400
    const badExpRes = await profilesPost(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: IND_CAT_UUID,
          displayName: "Aarav Mehta",
          fieldValues: {
            experience_entries: [
              {
                organizationName: "Org",
                designation: "Coach",
                startYear: "2023",
                endYear: "2020",
                currentlyWorking: false,
              },
            ],
          },
        }),
      })
    );
    expect(badExpRes.status).toBe(400);

    // 3. Non-owner PATCH blocked -> 403 Forbidden
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OTHER_UUID,
      email: "other@biznexpedia.com",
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
              maybeSingle: async () => ({
                data: {
                  id: PROFILE_UUID,
                  owner_user_id: OWNER_UUID,
                  editorial_status: "draft",
                  category: IND_CATEGORY,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
    const forbiddenPatch = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: IND_CAT_UUID, displayName: "Tamper" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(forbiddenPatch.status).toBe(403);

    // 4. Server-side submit check blocks incomplete Individual profile -> 400
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: {
                  display_name: "Aarav Mehta",
                  overview: "Trainer bio",
                  city: "Pune",
                  state: "Maharashtra",
                  owner_user_id: OWNER_UUID,
                  category: IND_CATEGORY,
                  field_values: [],
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
      rpc: vi.fn(),
    });
    const badSubmit = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(badSubmit.status).toBe(400);

    // 5. Post-approval staged edit merge preserves arrays, objects & booleans
    const baseSnapshot: ProfileStagedSnapshot = {
      profile: {
        category_id: IND_CAT_UUID,
        display_name: "Aarav Mehta",
        tagline: "Trainer",
        overview: "Overview",
        description: "",
        primary_industry_or_role: "Trainer",
        established_year: 2018,
        address_line1: "",
        address_line2: "",
        city: "Pune",
        district: "",
        state: "Maharashtra",
        pin_code: "",
        country: "India",
        public_email: "",
        public_phone_country_code: "+91",
        public_phone: "",
        website_url: "https://aaravportfolio.in",
        social_links: { facebook: "https://facebook.com/aaravmehta" },
        logo_url: "",
        cover_url: "",
        seo_title: "",
        seo_description: "",
      },
      fieldValues: { professional_category: "Trainer" },
      sections: [],
      media: [],
    };
    const merged = mergeUpsertInputIntoSnapshot(baseSnapshot, {
      categoryId: IND_CAT_UUID,
      displayName: "Aarav Mehta",
      tagline: "Senior Leadership Trainer",
      overview: "Updated bio",
      description: "",
      primaryIndustryOrRole: "Trainer",
      addressLine1: "",
      addressLine2: "",
      city: "Pune",
      district: "",
      state: "Maharashtra",
      pinCode: "",
      country: "India",
      publicPhoneCountryCode: "+91",
      websiteUrl: "https://aaravportfolio.in",
      socialLinks: { facebook: "https://facebook.com/aaravmehta" },
      fieldValues: {
        available_for_collaboration: true,
        collaboration_types: ["Workshop", "Keynote Speaking"],
        books_authored: [{ name: "New Book", link: "https://amazon.in/dp/B002" }],
      },
      sections: [],
    });
    expect(merged.fieldValues.available_for_collaboration).toBe(true);
    expect(merged.fieldValues.books_authored).toEqual([
      { name: "New Book", link: "https://amazon.in/dp/B002" },
    ]);
  });

  it("renders all 8 enhanced IND sections cleanly, renders public IND sections, preserves legacy profiles, and keeps BIZ untouched", () => {
    const formHtml = renderToStaticMarkup(
      React.createElement(IndividualProfileForm, {
        categories: [IND_CATEGORY, BIZ_CATEGORY],
        individualCategoryId: IND_CAT_UUID,
        enhancementFieldsInDb: true,
        onSelectCategoryId: () => undefined,
      })
    );

    const expectedSectionOrder = [
      "Section 1: Profile Category &amp; Basic Details",
      "Section 2: Professional Details &amp; Specialization",
      "Section 3: Professional Experience",
      "Section 4: Achievements, Recognition &amp; Books",
      "Section 5: Services Offered",
      "Section 6: Social Media &amp; Digital Presence",
      "Section 7: Available for Collaboration",
      "Section 8: Additional Encyclopedia Sections &amp; Projects",
    ];
    let prev = -1;
    for (const heading of expectedSectionOrder) {
      const idx = formHtml.indexOf(heading);
      expect(idx).toBeGreaterThan(prev);
      prev = idx;
    }
    expect(formHtml).toContain("Save Draft");
    expect(formHtml).toContain("Preview Profile");
    expect(formHtml).toContain("Submit for Review");
    expect(formHtml).toContain("Add More Qualifications");
    expect(formHtml).toContain("Add More Experience");
    expect(formHtml).toContain("Add More Books");
    expect(formHtml).toContain("Add More Projects");
    expect(formHtml).toContain("Facebook URL");

    // Edit mode with existing entries renders Currently Working Here, conditional Collaboration options, and Books
    const populatedFormHtml = renderToStaticMarkup(
      React.createElement(IndividualProfileForm, {
        categories: [IND_CATEGORY, BIZ_CATEGORY],
        individualCategoryId: IND_CAT_UUID,
        enhancementFieldsInDb: true,
        onSelectCategoryId: () => undefined,
        initialProfile: {
          id: PROFILE_UUID,
          biznex_id: "BNP-IND-2026-002100",
          slug: "aarav-mehta-ind",
          owner_user_id: OWNER_UUID,
          category_id: IND_CAT_UUID,
          display_name: "Aarav Mehta",
          tagline: "Trainer",
          overview: "Educator & trainer",
          description: "",
          primary_industry_or_role: "Trainer",
          established_year: 2018,
          address_line1: "",
          address_line2: "",
          city: "Pune",
          district: "Pune",
          state: "Maharashtra",
          pin_code: "411001",
          country: "India",
          public_email: "aarav@mehta.in",
          public_phone_country_code: "+91",
          public_phone: "9876543210",
          website_url: "https://aaravportfolio.in",
          social_links: { facebook: "https://facebook.com/aaravmehta" },
          logo_url: "",
          cover_url: "",
          editorial_status: "draft",
          publication_status: "unpublished",
          payment_status: "not_required",
          verification_status: "not_requested",
          subscription_status: "not_applicable",
          is_featured: false,
          featured_rank: null,
          published_at: null,
          published_by: null,
          rejected_reason: null,
          suspended_reason: null,
          deleted_at: null,
          view_count: 0,
          contact_click_count: 0,
          seo_title: "",
          seo_description: "",
          created_at: "2026-12-27T00:30:00.000Z",
          updated_at: "2026-12-27T01:00:00.000Z",
        },
        initialFieldValues: {
          experience_entries: [
            {
              organizationName: "EduCraft",
              designation: "Trainer",
              startYear: "2021",
              endYear: "",
              currentlyWorking: true,
              rolesAndResponsibilities: "Delivered workshops",
            },
          ],
          available_for_collaboration: true,
          collaboration_types: ["Workshop"],
        },
      })
    );
    expect(populatedFormHtml).toContain("EduCraft");
    expect(populatedFormHtml).toContain("Present");
    expect(populatedFormHtml).toContain("Edit");
    expect(populatedFormHtml).toContain("Collaboration Options");

    // Inline experience editor renders End Year suppression + "Currently Working Here" checkbox
    const activeExpFormHtml = renderToStaticMarkup(
      React.createElement(IndividualProfileForm, {
        categories: [IND_CATEGORY, BIZ_CATEGORY],
        individualCategoryId: IND_CAT_UUID,
        enhancementFieldsInDb: true,
        onSelectCategoryId: () => undefined,
        initialFieldValues: {
          experience_entries: [
            {
              organizationName: "EduCraft",
              designation: "Trainer",
              startYear: "2021",
              endYear: "",
              currentlyWorking: true,
              rolesAndResponsibilities: "Delivered workshops",
            },
          ],
        },
      })
    );
    expect(activeExpFormHtml).toContain("Currently Working Here");

    // Existing BIZ category continues rendering standard DynamicProfileEditor cleanly
    const bizEditorHtml = renderToStaticMarkup(
      React.createElement(DynamicProfileEditor, {
        categories: [IND_CATEGORY, BIZ_CATEGORY],
        categoryFields: [],
        initialCategorySlug: "business",
      })
    );
    expect(bizEditorHtml).toContain("2. Core Identity &amp; Encyclopedia Summary");
    expect(bizEditorHtml).not.toContain("Total Workshops Conducted");

    // Public Individual profile view hides empty sections while displaying all populated enhancements & Facebook link
    const indProfile: Profile = {
      id: PROFILE_UUID,
      biznex_id: "BNP-IND-2026-002100",
      slug: "aarav-mehta-ind",
      owner_user_id: OWNER_UUID,
      category_id: IND_CAT_UUID,
      display_name: "Aarav Mehta",
      tagline: "Executive Coach & Technical Trainer",
      overview: "Educator and trainer empowering enterprise engineering teams across India.",
      description: "",
      primary_industry_or_role: "Trainer",
      established_year: 2018,
      address_line1: "",
      address_line2: "",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pin_code: "411001",
      country: "India",
      public_email: "aarav@mehta.in",
      public_phone_country_code: "+91",
      public_phone: "9876543210",
      website_url: "https://aaravportfolio.in",
      social_links: {
        linkedin: "https://linkedin.com/in/aaravmehta",
        facebook: "https://facebook.com/aaravmehta",
      },
      logo_url: "",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "not_requested",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-27T01:00:00.000Z",
      published_by: null,
      rejected_reason: null,
      suspended_reason: null,
      deleted_at: null,
      view_count: 15,
      contact_click_count: 3,
      seo_title: "",
      seo_description: "",
      created_at: "2026-12-27T00:30:00.000Z",
      updated_at: "2026-12-27T01:00:00.000Z",
    };

    const fullFields = [
      makeFieldValueRow("professional_category", "Trainer"),
      makeFieldValueRow("total_experience_years", "9"),
      makeFieldValueRow("employment_type", "Freelance"),
      makeFieldValueRow("working_mode", "Both"),
      makeFieldValueRow("specialization", ["Corporate Training & L&D"]),
      makeFieldValueRow("core_skills", ["System Design", "Coaching"]),
      makeFieldValueRow("subjects_topics", ["Cloud Architecture"]),
      makeFieldValueRow("qualifications_list", [
        { qualificationName: "M.Tech", universityOrInstitute: "IIT Bombay", completionYear: "2017" },
      ]),
      makeFieldValueRow("certifications_list", ["AWS Certified Architect"]),
      makeFieldValueRow("experience_entries", [
        {
          organizationName: "EduCraft India",
          designation: "Principal Trainer",
          startYear: "2020",
          endYear: "",
          currentlyWorking: true,
          rolesAndResponsibilities: "Mentored 1,500+ engineers",
        },
      ]),
      makeFieldValueRow("total_workshops_conducted", "140"),
      makeFieldValueRow("total_participants_trained", "4200"),
      makeFieldValueRow("total_organizations_served", "32"),
      makeFieldValueRow("notable_achievements", "National Educator Award 2024"),
      makeFieldValueRow("speaking_engagements", ["GIDS Bengaluru 2025"]),
      makeFieldValueRow("books_authored", [
        { name: "Architecture Mindset", link: "https://www.amazon.in/dp/B00123" },
      ]),
      makeFieldValueRow("services_offered", ["Corporate Training", "Other"]),
      makeFieldValueRow("services_offered_other", "Custom Bootcamp Design"),
      makeFieldValueRow("available_for_collaboration", "true"),
      makeFieldValueRow("collaboration_types", ["Workshop", "Webinar"]),
      makeFieldValueRow("career_highlights", "Built India's largest cloud coaching guild."),
      makeFieldValueRow("projects_list", [
        { name: "OpenLab", description: "Interactive lab toolkit", url: "https://openlab.in" },
      ]),
    ];

    const publicHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: indProfile,
        category: IND_CATEGORY,
        fieldValues: fullFields,
        sections: [],
        media: [],
        canDisplayPremiumContact: true,
        accountType: "individual",
        isPremiumActive: true,
      })
    );
    expect(publicHtml).toContain("Corporate Training &amp; L&amp;D");
    expect(publicHtml).toContain("System Design");
    expect(publicHtml).toContain("IIT Bombay");
    expect(publicHtml).toContain("AWS Certified Architect");
    expect(publicHtml).toContain("Principal Trainer — EduCraft India");
    expect(publicHtml).toContain("140");
    expect(publicHtml).toContain("4200");
    expect(publicHtml).toContain("Custom Bootcamp Design");
    expect(publicHtml).toContain("Architecture Mindset");
    expect(publicHtml).toContain("OpenLab");
    expect(publicHtml).toContain("Website / Portfolio");
    expect(publicHtml).toContain("facebook");

    // Legacy IND profile (only old fields like expertise_areas & education_summary) preserves cleanly and hides empty new sections
    const legacyFields = [
      makeFieldValueRow("current_role_title", "Software Engineer"),
      makeFieldValueRow("affiliated_organisation", "YCCE Nagpur"),
      makeFieldValueRow("expertise_areas", ["Python", "SQL"]),
      makeFieldValueRow("education_summary", "B.Tech in Computer Technology"),
    ];
    const legacyView = extractIndividualViewData(indProfile, legacyFields);
    expect(legacyView.coreSkills).toEqual(["Python", "SQL"]);
    expect(legacyView.legacyEducationSummary).toBe("B.Tech in Computer Technology");

    const legacyHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: indProfile,
        category: IND_CATEGORY,
        fieldValues: legacyFields,
        sections: [],
        media: [],
        canDisplayPremiumContact: false,
        accountType: "individual",
        isPremiumActive: false,
      })
    );
    expect(legacyHtml).toContain("Software Engineer");
    expect(legacyHtml).toContain("Python");
    expect(legacyHtml).toContain("B.Tech in Computer Technology");
    expect(legacyHtml).not.toContain("Books Authored");
    expect(legacyHtml).not.toContain("Services Offered");
    expect(legacyHtml).not.toContain("facebook");
  });

  it("verifies Individual migration SQL preserves existing categories and grants public search RPC safely", () => {
    const migrationPath = path.join(
      process.cwd(),
      "supabase/migrations/202612270001_individual_profile_enhancement.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain("WHERE slug = 'individual'");
    expect(sql).toContain("'professional_category'");
    expect(sql).toContain("'qualifications_list'");
    expect(sql).toContain("'experience_entries'");
    expect(sql).toContain("'books_authored'");
    expect(sql).toContain("'projects_list'");
    expect(sql).toContain("'services_offered'");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_public_profiles");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;");
  });

  it("enforces private IND field filtering, preview save-failure abort contract, and Admin moderation RBAC/actions", async () => {
    // 1. Preview guard ensures unsaved edits are persisted first and failed saves never navigate to preview
    const formSource = fs.readFileSync(
      path.join(process.cwd(), "src/components/forms/individual-profile-form.tsx"),
      "utf8"
    );
    expect(formSource).toContain("const savedId = await saveDraft({ skipRedirect: true });");
    expect(formSource).toContain("if (!savedId) return;");
    expect(formSource).toContain("router.push(`/dashboard/profiles/${savedId}/preview`)");

    // 2. Non-public IND fields (is_public: false) never leak into PublicProfileView
    const baseProfile: Profile = {
      id: PROFILE_UUID,
      biznex_id: "BNP-IND-2026-002100",
      slug: "aarav-mehta-ind",
      owner_user_id: OWNER_UUID,
      category_id: IND_CAT_UUID,
      display_name: "Aarav Mehta",
      tagline: "Leadership Coach",
      overview: "Executive leadership coach.",
      description: "",
      primary_industry_or_role: "Coach",
      established_year: 2020,
      address_line1: "",
      address_line2: "",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pin_code: "411001",
      country: "India",
      public_email: "aarav@mehta.in",
      public_phone_country_code: "+91",
      public_phone: "9876543210",
      website_url: "https://aaravportfolio.in",
      social_links: { facebook: "https://facebook.com/aaravmehta" },
      logo_url: "",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "not_requested",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-27T01:00:00.000Z",
      published_by: null,
      rejected_reason: null,
      suspended_reason: null,
      deleted_at: null,
      view_count: 0,
      contact_click_count: 0,
      seo_title: "",
      seo_description: "",
      created_at: "2026-12-27T00:30:00.000Z",
      updated_at: "2026-12-27T01:00:00.000Z",
    };
    const hiddenField = makeFieldValueRow("career_highlights", "PRIVATE_INTERNAL_NOTE_DO_NOT_SHOW");
    hiddenField.field.is_public = false;
    const publicHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: baseProfile,
        category: IND_CATEGORY,
        fieldValues: [hiddenField, makeFieldValueRow("professional_category", "Coach")],
        sections: [],
        media: [],
        canDisplayPremiumContact: false,
        accountType: "individual",
        isPremiumActive: false,
      })
    );
    expect(publicHtml).toContain("Coach");
    expect(publicHtml).not.toContain("PRIVATE_INTERNAL_NOTE_DO_NOT_SHOW");
    expect(publicHtml).not.toContain("9876543210");

    // 3. Non-staff contributor cannot execute Admin moderation actions -> 403 (via real requireStaffApi)
    mockCreateClient.mockResolvedValueOnce({
      auth: {
        getUser: async () => ({
          data: { user: { id: OWNER_UUID, email: "user@biznexpedia.com" } },
          error: null,
        }),
      },
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: OWNER_UUID, full_name: "Normal User" }, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: async () => ({ data: [{ role: "contributor" }], error: null }),
          }),
        };
      },
    });
    const forbiddenAdmin = await adminProfileActionPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_UUID}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(forbiddenAdmin.status).toBe(403);

    // 4. Admin can approve and request corrections on submitted IND profile
    const correctionInserts: Array<Record<string, unknown>> = [];
    const profileUpdates: Array<Record<string, unknown>> = [];
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: async () => ({
          data: { user: { id: "99999999-9999-4999-8999-999999999999", email: "admin@biznexpedia.com" } },
          error: null,
        }),
      },
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "99999999-9999-4999-8999-999999999999", full_name: "Admin Reviewer" },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: async () => ({ data: [{ role: "admin" }], error: null }),
          }),
        };
      },
    });
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    ...baseProfile,
                    editorial_status: "submitted",
                    publication_status: "unpublished",
                    category: IND_CATEGORY,
                    owner: { email: "aarav@mehta.in", full_name: "Aarav Mehta" },
                  },
                  error: null,
                }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              profileUpdates.push(payload);
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: { ...baseProfile, ...payload },
                      error: null,
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "correction_notes") {
          return {
            insert: async (payload: Record<string, unknown>) => {
              correctionInserts.push(payload);
              return { error: null };
            },
          };
        }
        if (table === "submissions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: { id: "sub-1" }, error: null }),
                  }),
                }),
              }),
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        return { insert: async () => ({ error: null }) };
      },
    });

    const approveRes = await adminProfileActionPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_UUID}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", note: "IND credentials verified cleanly." }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(approveRes.status).toBe(200);
    expect(profileUpdates[0]?.editorial_status).toBe("approved");

    const correctionRes = await adminProfileActionPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_UUID}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_changes",
          fieldKey: "qualifications_list",
          note: "Please include completion year for your postgraduate diploma.",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(correctionRes.status).toBe(200);
    expect(profileUpdates[1]?.editorial_status).toBe("changes_requested");
    expect(correctionInserts).toHaveLength(1);
    expect(correctionInserts[0]?.field_key).toBe("qualifications_list");
  });
});
