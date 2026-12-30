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
import { DoctorProfileForm } from "@/components/forms/doctor-profile-form";
import { PublicProfileView } from "@/components/public/profile-view";
import { DEFAULT_CATEGORIES, getCategoryMetaBySlug } from "@/lib/data/categories";
import {
  DOCTOR_DECLARATION_TEXT,
  normalizeDoctorFieldValues,
  sanitizeDoctorPublications,
  validateDoctorSubmission,
} from "@/lib/profiles/doctor";
import {
  getUserAccountEntitlement,
  inferAccountTypeFromCategorySlug,
} from "@/lib/subscriptions/account-entitlements";
import type { Category, CategoryField, Profile, ProfileFieldValue } from "@/types/database";

const DOC_CAT_UUID = "66666666-6666-4666-8666-666666666666";
const PROFILE_UUID = "550e8400-e29b-41d4-a716-446655440555";
const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";

const DOC_CATEGORY: Category = {
  id: DOC_CAT_UUID,
  slug: "doctor",
  name: "Doctors & Medical Professionals",
  singular_name: "Doctor / Medical Professional",
  description: "Licensed medical specialists across India.",
  icon: "Stethoscope",
  id_prefix: "DOC",
  is_paid_required: false,
  default_plan_amount_paise: 0,
  validity_days: 365,
  sort_order: 6,
  is_active: true,
};

function makeFieldValueRow(
  key: string,
  val: unknown,
  opts: { isPublic?: boolean; fieldType?: CategoryField["field_type"] } = {}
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
      category_id: DOC_CAT_UUID,
      field_key: key,
      label: key,
      field_type: opts.fieldType ?? "text",
      placeholder: null,
      help_text: null,
      options_json: [],
      validation_rules: {},
      is_required: false,
      is_searchable: true,
      is_public: opts.isPublic ?? true,
      section_group: "professional",
      sort_order: 1,
    },
  };
}

describe("Doctor / Medical Professional Profile — Separate Workflow, Validation, Security & Public View", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 20, retryAfterSeconds: 60 });
  });

  it("keeps Doctor / Medical Professional separate from IND/BIZ/BRD/ORG/INS and Trainer/Teacher", () => {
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
    const docMeta = getCategoryMetaBySlug("doctor");
    expect(docMeta?.id_prefix).toBe("DOC");
    expect(docMeta?.singular_name).toBe("Doctor / Medical Professional");
    expect(inferAccountTypeFromCategorySlug("doctor")).toBe("individual");
  });

  it("validates conditional collaboration fields, repeatable publication URLs, and submission rules", () => {
    // 1. Collaboration 'No' automatically clears collaboration_types
    const normalizedNoCollab = normalizeDoctorFieldValues({
      medical_qualification: "MBBS, MD",
      specialization: "Cardiology",
      available_for_collaboration: false,
      collaboration_types: ["Guest Lecture", "Podcast"],
      books_publications: [
        { name: "Heart Health Guide", link: "https://www.amazon.in/dp/B000123" },
      ],
    });
    expect(normalizedNoCollab.error).toBeUndefined();
    expect(normalizedNoCollab.fieldValues.available_for_collaboration).toBe(false);
    expect(normalizedNoCollab.fieldValues.collaboration_types).toEqual([]);
    expect(normalizedNoCollab.fieldValues.books_publications).toEqual([
      { name: "Heart Health Guide", link: "https://www.amazon.in/dp/B000123" },
    ]);

    // 2. Collaboration 'Yes' preserves valid multi-select collaboration choices only
    const normalizedYesCollab = normalizeDoctorFieldValues({
      available_for_collaboration: true,
      collaboration_types: ["Podcast", "Health Camp", "InvalidType"],
    });
    expect(normalizedYesCollab.fieldValues.collaboration_types).toEqual([
      "Podcast",
      "Health Camp",
    ]);

    // 3. Rejects javascript: XSS links in books_publications
    const xssPub = sanitizeDoctorPublications([
      { name: "Bad Book", link: "javascript:alert(1)" },
    ]);
    expect(xssPub.error).toContain("invalid Amazon or website URL");

    // 4. Rejects submission without declaration_accepted or required Doctor fields
    const missingDecl = validateDoctorSubmission({
      displayName: "Dr. Ananya Deshmukh",
      overview: "Consultant cardiologist with 12 years of experience.",
      city: "Nagpur",
      state: "Maharashtra",
      fieldValues: {
        medical_qualification: "MBBS, MD",
        specialization: "Cardiology",
        medical_registration_number: "MMC-2016/04/1234",
        medical_registration_council: "Maharashtra Medical Council",
        hospital_clinic_name: "Care Heart Hospital",
        consultation_mode: "Both",
        declaration_accepted: false,
      },
    });
    expect(missingDecl.ok).toBe(false);
    expect(missingDecl.errors.join(" ")).toContain("declaration");

    const validSub = validateDoctorSubmission({
      displayName: "Dr. Ananya Deshmukh",
      overview: "Consultant cardiologist with 12 years of experience.",
      city: "Nagpur",
      state: "Maharashtra",
      fieldValues: {
        medical_qualification: "MBBS, MD",
        specialization: "Cardiology",
        medical_registration_number: "MMC-2016/04/1234",
        medical_registration_council: "Maharashtra Medical Council",
        hospital_clinic_name: "Care Heart Hospital",
        consultation_mode: "Both",
        declaration_accepted: true,
      },
    });
    expect(validSub.ok).toBe(true);
  });

  it("supports incomplete draft creation, rejects malicious publication URLs, enforces ownership on PATCH, and blocks incomplete submission server-side", async () => {
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_UUID,
      email: "dr.ananya@hospital.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: null,
    });

    const insertedProfiles: Array<Record<string, unknown>> = [];
    const upsertedFields: Array<Array<Record<string, unknown>>> = [];

    mockCreateClient.mockResolvedValue({
      from: (table: string) => {
        if (table === "categories") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: DOC_CATEGORY, error: null }),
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
                      biznex_id: "BNP-DOC-2026-001050",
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
                  { id: "cf-spec", field_key: "specialization" },
                  { id: "cf-qual", field_key: "medical_qualification" },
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

    // 1. Save incomplete Doctor draft (missing bio/registration/city/declaration) -> 201 Created
    const draftRes = await profilesPost(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: DOC_CAT_UUID,
          displayName: "Dr. Ananya Deshmukh",
          fieldValues: {
            specialization: "Cardiology",
            medical_qualification: "MBBS, MD",
            declaration_accepted: false,
          },
        }),
      })
    );
    expect(draftRes.status).toBe(201);
    expect(insertedProfiles[0]?.primary_industry_or_role).toBe("Cardiology");
    expect(upsertedFields[0]).toHaveLength(2);

    // 2. Reject invalid publication URL server-side -> 400
    const badPubRes = await profilesPost(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: DOC_CAT_UUID,
          displayName: "Dr. Ananya Deshmukh",
          fieldValues: {
            books_publications: [{ name: "Bad", link: "javascript:alert(1)" }],
          },
        }),
      })
    );
    expect(badPubRes.status).toBe(400);

    // 3. Non-owner PATCH -> 403 Forbidden
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OTHER_UUID,
      email: "intruder@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: null,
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
                  category: DOC_CATEGORY,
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
        body: JSON.stringify({
          categoryId: DOC_CAT_UUID,
          displayName: "Tampered Doctor",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(forbiddenPatch.status).toBe(403);

    // 4. Submit incomplete Doctor profile without declaration -> 400
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: {
                  display_name: "Dr. Ananya Deshmukh",
                  overview: "Cardiologist bio",
                  city: "Nagpur",
                  state: "Maharashtra",
                  owner_user_id: OWNER_UUID,
                  category: DOC_CATEGORY,
                  field_values: [
                    { value_text: "MBBS", field: { field_key: "medical_qualification" } },
                    { value_text: "false", field: { field_key: "declaration_accepted" } },
                  ],
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
      rpc: vi.fn(),
    });
    const badSubmitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/submit`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(badSubmitRes.status).toBe(400);
  });

  it("renders all 8 Doctor sections in order cleanly and preserves separation from Verified badge on public profile", () => {
    const formHtml = renderToStaticMarkup(
      React.createElement(DoctorProfileForm, {
        categories: [DOC_CATEGORY],
        doctorCategoryId: DOC_CAT_UUID,
        doctorCategoryInDb: true,
        onSelectCategoryId: () => undefined,
      })
    );

    const expectedSectionOrder = [
      "Section 1: Basic &amp; Personal Details",
      "Section 2: Professional Details",
      "Section 3: Hospital / Clinic Details",
      "Section 4: Achievements",
      "Section 5: Books / Publications",
      "Section 6: Available for Collaboration",
      "Section 7: Public Contact &amp; Social Links",
      "Section 8: Declaration &amp; Submission",
    ];
    let prevPos = -1;
    for (const heading of expectedSectionOrder) {
      const idx = formHtml.indexOf(heading);
      expect(idx).toBeGreaterThan(prevPos);
      prevPos = idx;
    }
    expect(formHtml).toContain(DOCTOR_DECLARATION_TEXT.replace(/&/g, "&amp;"));
    expect(formHtml).toContain("Save Draft");
    expect(formHtml).toContain("Preview Profile");
    expect(formHtml).toContain("Submit for Review");
    expect(formHtml).not.toContain("Date of Birth");
    expect(formHtml).not.toContain("Trainer");
    expect(formHtml).not.toContain("Teacher");

    // Public Doctor view with medical registration entered, NOT formally verified -> NO Verified Profile badge, NO public reg number leak
    const doctorProfile: Profile = {
      id: PROFILE_UUID,
      biznex_id: "BNP-DOC-2026-001050",
      slug: "dr-ananya-deshmukh-doc",
      owner_user_id: OWNER_UUID,
      category_id: DOC_CAT_UUID,
      display_name: "Dr. Ananya Deshmukh",
      tagline: "Senior Consultant Cardiologist",
      overview: "Interventional cardiologist serving Vidarbha patients for 12 years.",
      description: "",
      primary_industry_or_role: "Cardiology",
      established_year: null,
      address_line1: "210 Dhantoli Medical Square",
      address_line2: "",
      city: "Nagpur",
      district: "Nagpur",
      state: "Maharashtra",
      pin_code: "440012",
      country: "India",
      public_email: "ananya@careheart.in",
      public_phone_country_code: "+91",
      public_phone: "9876543210",
      website_url: "https://careheart.in",
      social_links: { linkedin: "https://linkedin.com/in/ananya" },
      logo_url: "",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "not_requested",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-25T10:00:00.000Z",
      published_by: null,
      rejected_reason: null,
      suspended_reason: null,
      deleted_at: null,
      view_count: 10,
      contact_click_count: 2,
      seo_title: "",
      seo_description: "",
      created_at: "2026-12-25T09:00:00.000Z",
      updated_at: "2026-12-25T10:00:00.000Z",
    };

    const docFields = [
      makeFieldValueRow("languages_known", ["English", "Hindi", "Marathi"]),
      makeFieldValueRow("medical_qualification", "MBBS, MD, DM (Cardiology)"),
      makeFieldValueRow("specialization", "Cardiology"),
      makeFieldValueRow("total_experience_years", "12"),
      makeFieldValueRow("medical_registration_number", "MMC-SECRET-998877", {
        isPublic: false,
      }),
      makeFieldValueRow("medical_registration_council", "Maharashtra Medical Council", {
        isPublic: false,
      }),
      makeFieldValueRow("hospital_clinic_name", "Care Heart Hospital"),
      makeFieldValueRow("current_designation", "Senior Consultant Cardiologist"),
      makeFieldValueRow("practice_city", "Nagpur"),
      makeFieldValueRow("consultation_mode", "Both"),
      makeFieldValueRow("achievements_summary", "Best Young Cardiologist Award 2024"),
      makeFieldValueRow("books_publications", [
        { name: "Preventive Heart Care", link: "https://www.amazon.in/dp/B001" },
      ]),
      makeFieldValueRow("available_for_collaboration", "true"),
      makeFieldValueRow("collaboration_types", ["Podcast", "Health Camp"]),
    ];

    const unverifiedPublicHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: doctorProfile,
        category: DOC_CATEGORY,
        fieldValues: docFields,
        sections: [],
        media: [],
        canDisplayPremiumContact: true,
        accountType: "individual",
        isPremiumActive: true,
      })
    );
    expect(unverifiedPublicHtml).toContain("Dr. Ananya Deshmukh");
    expect(unverifiedPublicHtml).toContain("MBBS, MD, DM (Cardiology)");
    expect(unverifiedPublicHtml).toContain("Care Heart Hospital");
    expect(unverifiedPublicHtml).toContain("Preventive Heart Care");
    expect(unverifiedPublicHtml).toContain("Health Camp");
    expect(unverifiedPublicHtml).not.toContain("Verified Profile");
    expect(unverifiedPublicHtml).not.toContain("MMC-SECRET-998877");

    // Once formally verified by Admin, Verified Profile badge appears
    const verifiedPublicHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: { ...doctorProfile, verification_status: "verified" },
        category: DOC_CATEGORY,
        fieldValues: docFields,
        sections: [],
        media: [],
        canDisplayPremiumContact: true,
        accountType: "individual",
        isPremiumActive: true,
      })
    );
    expect(verifiedPublicHtml).toContain("Verified Profile");
  });

  it("verifies Doctor migration SQL and search RPC security invariants", () => {
    const migrationPath = path.join(
      process.cwd(),
      "supabase/migrations/202612250001_doctor_profile_category.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain("'doctor'");
    expect(sql).toContain("'DOC'");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_public_profiles");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = ''");
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_public_profiles(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;"
    );
  });

  it("infers individual account_type fallback for Doctor-only owners when account metadata is absent", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";

    try {
      const mockDb = {
        from: (table: string) => {
          if (table === "admin_settings") {
            return { select: () => ({ in: async () => ({ data: [] }) }) };
          }
          if (table === "user_profiles" || table === "article_authors") {
            return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
          }
          if (table === "article_subscriptions" || table === "subscriptions") {
            return {
              select: () => ({
                eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }),
              }),
            };
          }
          if (table === "article_media") {
            return { select: () => ({ eq: () => ({ eq: async () => ({ data: [] }) }) }) };
          }
          if (table === "profiles") {
            return {
              select: () => ({
                eq: () => ({
                  is: () => ({
                    limit: async () => ({ data: [{ category: { slug: "doctor" } }] }),
                  }),
                }),
              }),
            };
          }
          return {};
        },
        auth: {
          getUser: async () => ({ data: { user: null } }),
        },
      };

      const entitlement = await getUserAccountEntitlement(OWNER_UUID, {
        client: mockDb as unknown as Parameters<typeof getUserAccountEntitlement>[1] extends infer T
          ? T extends { client?: infer C }
            ? C
            : never
          : never,
      });
      expect(entitlement.accountType).toBe("individual");
      expect(entitlement.planCode).toBe("individual_free");
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });
});
