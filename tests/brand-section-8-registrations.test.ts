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
  mockStorageRemove,
  mockCreateSignedUrl,
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockLogAuditEvent: vi.fn().mockResolvedValue(undefined),
  mockStorageRemove: vi.fn().mockResolvedValue({ data: [], error: null }),
  mockCreateSignedUrl: vi.fn(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
    requireAdminApi: async () => {
      const ctx = await mockGetCurrentUserContext();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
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

import {
  GET as regsGet,
  PUT as regsPut,
  POST as regsPost,
  DELETE as regsDelete,
} from "@/app/api/profiles/[id]/registrations/route";
import { GET as regDocGet } from "@/app/api/profiles/[id]/registrations/document/route";
import { POST as adminRegVerifyPost } from "@/app/api/admin/profiles/[id]/registrations/[regId]/route";
import { AdminBrandRegistrationsReview } from "@/components/admin/admin-brand-registrations-review";
import { BrandProfileForm } from "@/components/forms/brand-profile-form";
import { BrandSection8Registrations } from "@/components/forms/brand-section-8-registrations";
import { PublicProfileView } from "@/components/public/profile-view";
import {
  BRAND_ADDITIONAL_REGISTRATION_OPTIONS,
  BRAND_MAIN_REGISTRATIONS,
  toPublicBrandRegistration,
  validateAndNormalizeBrandRegistrations,
  validateRegistrationDocumentFile,
} from "@/lib/profiles/brand-registrations";
import type {
  BrandRegistrationRecord,
  Category,
  Profile,
} from "@/types/database";

const PROFILE_ID = "dd3c403f-d1e9-4782-ada9-1373c70d3544";
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
const REG_ID_1 = "44444444-4444-4444-8444-444444444401";
const REG_ID_2 = "44444444-4444-4444-8444-444444444402";

const BRAND_CAT: Category = {
  id: "33333333-3333-4333-8333-333333333303",
  slug: "brand",
  name: "Brands",
  singular_name: "Brand",
  description: "Consumer & commercial brands",
  icon: "Sparkles",
  id_prefix: "BRD",
  is_paid_required: true,
  default_plan_amount_paise: 299900,
  validity_days: 365,
  sort_order: 3,
  is_active: true,
};

const BASE_BRAND_PROFILE: Profile = {
  id: PROFILE_ID,
  biznex_id: "BNP-BRD-2027-001",
  slug: "veritas-botanicals",
  owner_user_id: OWNER_ID,
  category_id: BRAND_CAT.id,
  display_name: "Veritas Botanicals",
  tagline: "Science-backed personal care",
  overview: "Certified Indian personal care brand operating nationwide.",
  description: "",
  primary_industry_or_role: "Personal Care & Wellness",
  established_year: 2020,
  address_line1: "",
  address_line2: "",
  city: "Pune",
  district: "Pune",
  state: "Maharashtra",
  pin_code: "411001",
  country: "India",
  public_email: "",
  public_phone_country_code: "+91",
  public_phone: "",
  website_url: "https://veritasbotanicals.example",
  social_links: {},
  logo_url: "",
  cover_url: "",
  editorial_status: "draft",
  publication_status: "unpublished",
  payment_status: "pending",
  verification_status: "not_requested",
  subscription_status: "not_applicable",
  is_featured: false,
  featured_rank: null,
  published_at: null,
  published_by: null,
  rejected_reason: null,
  suspended_reason: null,
  view_count: 0,
  contact_click_count: 0,
  seo_title: "Veritas Botanicals",
  seo_description: "Science-backed personal care",
  deleted_at: null,
  created_at: "2027-01-01T00:00:00Z",
  updated_at: "2027-01-01T00:00:00Z",
};

function createRegistrationsDb(params?: {
  categorySlug?: string;
  editorialStatus?: string;
  initialRows?: BrandRegistrationRecord[];
}) {
  const rows: BrandRegistrationRecord[] = [...(params?.initialRows ?? [])];
  const correctionNotes: Array<Record<string, unknown>> = [];
  let seq = 10;

  const profileRow = {
    id: PROFILE_ID,
    owner_user_id: OWNER_ID,
    display_name: BASE_BRAND_PROFILE.display_name,
    editorial_status: params?.editorialStatus ?? "draft",
    category: { slug: params?.categorySlug ?? "brand" },
    owner: { email: "founder@veritas.example" },
    deleted_at: null,
  };

  const client = {
    storage: {
      from: () => ({
        remove: mockStorageRemove,
        createSignedUrl: mockCreateSignedUrl,
      }),
    },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              is: () => ({
                maybeSingle: async () => ({
                  data: val === PROFILE_ID ? profileRow : null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }

      if (table === "correction_notes") {
        return {
          insert: async (row: Record<string, unknown>) => {
            correctionNotes.push(row);
            return { error: null };
          },
        };
      }

      if (table === "brand_registrations") {
        return {
          select: () => {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq: (col: string, val: unknown) => {
                filters[col] = val;
                return chain;
              },
              maybeSingle: async () => {
                const match =
                  rows.find((r) =>
                    Object.entries(filters).every(
                      ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v
                    )
                  ) ?? null;
                return { data: match, error: null };
              },
              then: (res: (v: { data: BrandRegistrationRecord[]; error: null }) => void) => {
                const filtered = rows.filter((r) =>
                  Object.entries(filters).every(
                    ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v
                  )
                );
                return Promise.resolve({ data: filtered, error: null }).then(res);
              },
            };
            return chain;
          },
          insert: (payload: Record<string, unknown> | Array<Record<string, unknown>>) => {
            const list = Array.isArray(payload) ? payload : [payload];
            const createdList: BrandRegistrationRecord[] = [];
            for (const item of list) {
              seq += 1;
              const duplicate = rows.some(
                (r) =>
                  r.brand_profile_id === item.brand_profile_id &&
                  r.registration_type === item.registration_type &&
                  r.registration_name.toLowerCase() === String(item.registration_name).toLowerCase() &&
                  r.registration_number.toLowerCase() === String(item.registration_number).toLowerCase()
              );
              if (duplicate) {
                return {
                  select: () => ({
                    single: async () => ({ data: null, error: { code: "23505" } }),
                  }),
                  then: (res: (v: { error: { code: string } }) => void) =>
                    Promise.resolve({ error: { code: "23505" } }).then(res),
                };
              }
              const row: BrandRegistrationRecord = {
                id: `44444444-4444-4444-8444-4444444444${String(seq).padStart(2, "0")}`,
                brand_profile_id: String(item.brand_profile_id),
                owner_user_id: String(item.owner_user_id),
                registration_group: item.registration_group as "main" | "additional",
                registration_type: item.registration_type as BrandRegistrationRecord["registration_type"],
                registration_name: String(item.registration_name),
                registration_number: String(item.registration_number),
                registration_year: (item.registration_year as number | null) ?? null,
                issuing_authority: String(item.issuing_authority ?? ""),
                valid_from: (item.valid_from as string | null) ?? null,
                valid_until: (item.valid_until as string | null) ?? null,
                supporting_document_bucket: "verification-documents",
                supporting_document_path: String(item.supporting_document_path ?? ""),
                supporting_document_name: String(item.supporting_document_name ?? ""),
                supporting_document_mime: String(item.supporting_document_mime ?? ""),
                supporting_document_size_bytes: Number(item.supporting_document_size_bytes ?? 0),
                additional_information: String(item.additional_information ?? ""),
                verification_status: "pending",
                verification_notes: "",
                verified_by: null,
                verified_at: null,
                sort_order: Number(item.sort_order ?? 0),
                created_at: "2027-01-01T00:00:00Z",
                updated_at: "2027-01-01T00:00:00Z",
              };
              rows.push(row);
              createdList.push(row);
            }
            return {
              select: () => ({
                single: async () => ({ data: createdList[0], error: null }),
              }),
              then: (res: (v: { error: null }) => void) =>
                Promise.resolve({ error: null }).then(res),
            };
          },
          update: (upd: Record<string, unknown>) => {
            const filters: Record<string, unknown> = {};
            const updChain = {
              eq: (col: string, val: unknown) => {
                filters[col] = val;
                return updChain;
              },
              select: () => ({
                single: async () => {
                  const found = rows.find((r) =>
                    Object.entries(filters).every(
                      ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v
                    )
                  );
                  if (!found) return { data: null, error: { message: "Not found" } };
                  Object.assign(found, upd, { updated_at: "2027-01-01T01:00:00Z" });
                  return { data: found, error: null };
                },
              }),
              then: (res: (v: { error: null }) => void) => {
                for (const r of rows) {
                  if (
                    Object.entries(filters).every(
                      ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v
                    )
                  ) {
                    Object.assign(r, upd, { updated_at: "2027-01-01T01:00:00Z" });
                  }
                }
                return Promise.resolve({ error: null }).then(res);
              },
            };
            return updChain;
          },
          delete: () => {
            const eqFilters: Record<string, unknown> = {};
            let inIds: string[] | null = null;
            const delChain = {
              eq: (col: string, val: unknown) => {
                eqFilters[col] = val;
                return delChain;
              },
              in: (_col: string, vals: string[]) => {
                inIds = vals;
                return delChain;
              },
              then: (res: (v: { error: null }) => void) => {
                for (let i = rows.length - 1; i >= 0; i -= 1) {
                  const r = rows[i] as unknown as Record<string, unknown>;
                  const eqMatch = Object.entries(eqFilters).every(([k, v]) => r[k] === v);
                  const inMatch = !inIds || inIds.includes(String(r.id));
                  if (eqMatch && inMatch) {
                    rows.splice(i, 1);
                  }
                }
                return Promise.resolve({ error: null }).then(res);
              },
            };
            return delChain;
          },
        };
      }

      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      };
    },
  };

  return { rows, correctionNotes, client };
}

describe("Brand Profile Section 8 — Business Registrations & Certifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 10, retryAfterSeconds: 0 });
    mockCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.supabase.local/doc.pdf" },
      error: null,
    });
  });

  it("renders Section 8 immediately after Section 7 with the 4 fixed main registrations and + Add Registration", () => {
    const html = renderToStaticMarkup(
      React.createElement(BrandProfileForm, {
        categories: [BRAND_CAT],
        brandCategoryId: BRAND_CAT.id,
        enhancementFieldsInDb: true,
        onSelectCategoryId: () => undefined,
      })
    );

    expect(html).toContain("Section 8 — Business Registrations &amp; Certifications");
    expect(html).toContain(
      "Add your official business registrations, government recognitions, statutory licences and industry certifications to establish business credibility and transparency."
    );
    expect(html).toContain("GST Registration");
    expect(html).toContain("Udyam Registration (MSME)");
    expect(html).toContain("Gomasta / Shop &amp; Establishment");
    expect(html).toContain("Startup India / DPIIT Registration");
    expect(html).toContain("+ Add Registration");

    // Declaration checkbox sits inside Section 8 (bottom), NOT Section 7
    const sec8Idx = html.indexOf('id="brand-sec-8"');
    const declIdx = html.indexOf("I confirm that the brand details, media, and official references provided are accurate");
    expect(sec8Idx).toBeGreaterThan(-1);
    expect(declIdx).toBeGreaterThan(sec8Idx);

    const addSectionHtml = renderToStaticMarkup(
      React.createElement(BrandSection8Registrations, {
        profileId: PROFILE_ID,
        canEdit: true,
        mainSlots: BRAND_MAIN_REGISTRATIONS.map((m) => ({
          registration_type: m.type,
          registration_number: "",
          registration_year: "",
        })),
        additionalEntries: [],
        onMainSlotsChange: () => undefined,
        onAdditionalEntriesChange: () => undefined,
        onSaveIndependently: async () => undefined,
        onUploadDocument: async () => ({
          storagePath: `${OWNER_ID}/${PROFILE_ID}/verification/test.pdf`,
          fileName: "test.pdf",
          mimeType: "application/pdf",
          fileSizeBytes: 1024,
        }),
      })
    );
    expect(addSectionHtml).toContain("Save Registrations");
    expect(BRAND_MAIN_REGISTRATIONS).toHaveLength(4);
    expect(BRAND_ADDITIONAL_REGISTRATION_OPTIONS).toHaveLength(13);
    expect(BRAND_ADDITIONAL_REGISTRATION_OPTIONS.map((o) => o.label)).toEqual([
      "Trademark Registration",
      "FSSAI Registration",
      "ISO Certification",
      "CIN (Corporate Identification Number)",
      "LLPIN (Limited Liability Partnership Identification Number)",
      "Import Export Code (IEC)",
      "BIS Certification",
      "NSIC Registration",
      "GeM Registration",
      "RERA Registration",
      "Drug License",
      "Pollution Control Registration",
      "Other Industry Registrations",
    ]);
  });

  it("validates Indian formats, allows blank main entries, rejects whitespace/backwards dates/bad docs/duplicates", () => {
    const valid = validateAndNormalizeBrandRegistrations({
      items: [
        { registration_group: "main", registration_type: "gst", registration_number: "27AABCU9603R1ZM", registration_year: "2020" },
        { registration_group: "main", registration_type: "udyam", registration_number: "UDYAM-MH-26-0012345", registration_year: 2021 },
        { registration_group: "main", registration_type: "gomasta", registration_number: "", registration_year: null },
        { registration_group: "main", registration_type: "startup_india", registration_number: "DIPP123456", registration_year: "2022" },
        {
          registration_group: "additional",
          registration_type: "iso",
          registration_name: "ISO 9001:2015",
          registration_number: "ISO-IN/9001-2024",
          registration_year: "2024",
          valid_from: "2024-01-15",
          valid_until: "2027-01-14",
        },
        {
          registration_group: "additional",
          registration_type: "iso",
          registration_name: "ISO 14001:2015",
          registration_number: "ISO-IN/14001-2025",
          registration_year: "2025",
        },
        {
          registration_group: "additional",
          registration_type: "other",
          registration_name: "Cruelty-Free PETA Certification",
          registration_number: "CF-2025/88",
        },
      ],
    });
    expect(valid.ok).toBe(true);
    expect(valid.items).toHaveLength(6);

    const ws = validateAndNormalizeBrandRegistrations({
      items: [{ registration_group: "main", registration_type: "gst", registration_number: "   " }],
    });
    expect(ws.ok).toBe(false);
    expect(ws.errors[0]).toContain("whitespace");

    const badDate = validateAndNormalizeBrandRegistrations({
      items: [
        {
          registration_group: "additional",
          registration_type: "fssai",
          registration_name: "FSSAI Registration",
          registration_number: "11521001000123",
          valid_from: "2026-06-01",
          valid_until: "2025-06-01",
        },
      ],
    });
    expect(badDate.ok).toBe(false);
    expect(badDate.errors[0]).toContain("precede");

    const emptyOther = validateAndNormalizeBrandRegistrations({
      items: [
        {
          registration_group: "additional",
          registration_type: "other",
          registration_name: " ",
          registration_number: "REG-99",
        },
      ],
    });
    expect(emptyOther.ok).toBe(false);

    const dupAdd = validateAndNormalizeBrandRegistrations({
      items: [
        {
          registration_group: "additional",
          registration_type: "trademark",
          registration_name: "Trademark Registration",
          registration_number: "TM-4912304",
        },
        {
          registration_group: "additional",
          registration_type: "trademark",
          registration_name: "Trademark Registration",
          registration_number: "tm-4912304",
        },
      ],
    });
    expect(dupAdd.ok).toBe(false);
    expect(dupAdd.errors[0]).toContain("Duplicate");

    const badFile = new File(["test"], "doc.webp", { type: "image/webp" });
    expect(validateRegistrationDocumentFile(badFile)).toContain("PDF, JPG, JPEG, or PNG");
    const okPdf = new File(["%PDF-1.4"], "gst.pdf", { type: "application/pdf" });
    expect(validateRegistrationDocumentFile(okPdf)).toBeNull();
  });

  it("supports API CRUD, prevents cross-user/non-brand mutations, deduplicates, cleans replaced docs, and resets verification on owner edit", async () => {
    const db = createRegistrationsDb({
      initialRows: [
        {
          id: REG_ID_1,
          brand_profile_id: PROFILE_ID,
          owner_user_id: OWNER_ID,
          registration_group: "main",
          registration_type: "gst",
          registration_name: "GST Registration",
          registration_number: "27AABCU9603R1ZM",
          registration_year: 2020,
          issuing_authority: "",
          valid_from: null,
          valid_until: null,
          supporting_document_bucket: "verification-documents",
          supporting_document_path: `${OWNER_ID}/${PROFILE_ID}/verification/old-gst.pdf`,
          supporting_document_name: "old-gst.pdf",
          supporting_document_mime: "application/pdf",
          supporting_document_size_bytes: 2000,
          additional_information: "",
          verification_status: "verified",
          verification_notes: "Verified against portal",
          verified_by: ADMIN_ID,
          verified_at: "2027-01-01T00:00:00Z",
          sort_order: 0,
          created_at: "2027-01-01T00:00:00Z",
          updated_at: "2027-01-01T00:00:00Z",
        },
        {
          id: REG_ID_2,
          brand_profile_id: PROFILE_ID,
          owner_user_id: OWNER_ID,
          registration_group: "additional",
          registration_type: "iso",
          registration_name: "ISO Certification",
          registration_number: "ISO-OLD-1",
          registration_year: 2022,
          issuing_authority: "BSI",
          valid_from: null,
          valid_until: null,
          supporting_document_bucket: "verification-documents",
          supporting_document_path: `${OWNER_ID}/${PROFILE_ID}/verification/old-iso.pdf`,
          supporting_document_name: "old-iso.pdf",
          supporting_document_mime: "application/pdf",
          supporting_document_size_bytes: 2048,
          additional_information: "",
          verification_status: "pending",
          verification_notes: "",
          verified_by: null,
          verified_at: null,
          sort_order: 1,
          created_at: "2027-01-01T00:00:00Z",
          updated_at: "2027-01-01T00:00:00Z",
        },
      ],
    });
    mockCreateAdminClient.mockReturnValue(db.client);

    // Other user blocked with 403
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OTHER_ID,
      email: "other@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const unauthPut = await regsPut(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/registrations`, {
        method: "PUT",
        body: JSON.stringify({ registrations: [] }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(unauthPut.status).toBe(403);

    // Owner syncs: edits verified GST number (resets to pending!), adds IEC, removes old ISO (cleans storage!)
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_ID,
      email: "founder@veritas.example",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const syncRes = await regsPut(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/registrations`, {
        method: "PUT",
        body: JSON.stringify({
          registrations: [
            {
              id: REG_ID_1,
              registration_group: "main",
              registration_type: "gst",
              registration_number: "27AABCU9603R1ZN",
              registration_year: "2021",
            },
            {
              registration_group: "additional",
              registration_type: "iec",
              registration_name: "Import Export Code (IEC)",
              registration_number: "AABCU9603R",
              registration_year: "2023",
              supporting_document_path: `${OWNER_ID}/${PROFILE_ID}/verification/iec.pdf`,
              supporting_document_name: "iec.pdf",
              supporting_document_mime: "application/pdf",
              supporting_document_size_bytes: 4096,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.registrations).toHaveLength(2);
    expect(syncJson.registrations[0].verification_status).toBe("pending");
    expect(mockStorageRemove).toHaveBeenCalledWith(
      expect.arrayContaining([
        `${OWNER_ID}/${PROFILE_ID}/verification/old-gst.pdf`,
        `${OWNER_ID}/${PROFILE_ID}/verification/old-iso.pdf`,
      ])
    );

    // Signed URL endpoint blocks other users and allows owner
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OTHER_ID,
      email: "other@example.com",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const docDenied = await regDocGet(
      new Request(
        `http://localhost/api/profiles/${PROFILE_ID}/registrations/document?path=${encodeURIComponent(
          `${OWNER_ID}/${PROFILE_ID}/verification/iec.pdf`
        )}`
      ),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(docDenied.status).toBe(403);

    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_ID,
      email: "founder@veritas.example",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const docOk = await regDocGet(
      new Request(
        `http://localhost/api/profiles/${PROFILE_ID}/registrations/document?path=${encodeURIComponent(
          `${OWNER_ID}/${PROFILE_ID}/verification/iec.pdf`
        )}`
      ),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(docOk.status).toBe(307);

    // Non-Brand categories rejected cleanly
    const indDb = createRegistrationsDb({ categorySlug: "individual" });
    mockCreateAdminClient.mockReturnValue(indDb.client);
    const nonBrandGet = await regsGet(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/registrations`),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(nonBrandGet.status).toBe(400);

    // POST + DELETE independent operations
    mockCreateAdminClient.mockReturnValue(db.client);
    const addRes = await regsPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/registrations`, {
        method: "POST",
        body: JSON.stringify({
          registration_group: "additional",
          registration_type: "bis",
          registration_name: "BIS Certification",
          registration_number: "CM/L-889911",
          registration_year: "2024",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(addRes.status).toBe(201);
    const createdId = (await addRes.json()).registration.id;

    const delRes = await regsDelete(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/registrations?regId=${createdId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(delRes.status).toBe(200);
  });

  it("enforces admin verification workflow and renders public Brand registrations cleanly without private doc leakage", async () => {
    const sampleRecord: BrandRegistrationRecord = {
      id: REG_ID_1,
      brand_profile_id: PROFILE_ID,
      owner_user_id: OWNER_ID,
      registration_group: "main",
      registration_type: "gst",
      registration_name: "GST Registration",
      registration_number: "27AABCU9603R1ZM",
      registration_year: 2020,
      issuing_authority: "",
      valid_from: null,
      valid_until: null,
      supporting_document_bucket: "verification-documents",
      supporting_document_path: `${OWNER_ID}/${PROFILE_ID}/verification/secret-gst-cert.pdf`,
      supporting_document_name: "secret-gst-cert.pdf",
      supporting_document_mime: "application/pdf",
      supporting_document_size_bytes: 5000,
      additional_information: "",
      verification_status: "pending",
      verification_notes: "",
      verified_by: null,
      verified_at: null,
      sort_order: 0,
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };

    const db = createRegistrationsDb({ initialRows: [sampleRecord] });
    mockCreateAdminClient.mockReturnValue(db.client);

    // Contributor cannot self-verify
    mockGetCurrentUserContext.mockResolvedValue({
      userId: OWNER_ID,
      email: "founder@veritas.example",
      roles: ["contributor"],
      isAdmin: false,
      isEditorialStaff: false,
    });
    const nonAdminVerify = await adminRegVerifyPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_ID}/registrations/${REG_ID_1}`, {
        method: "POST",
        body: JSON.stringify({ decision: "verified" }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID, regId: REG_ID_1 }) }
    );
    expect(nonAdminVerify.status).toBe(403);

    // Admin verifies registration and records internal notes + notification + audit log
    mockGetCurrentUserContext.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznexpedia.com",
      roles: ["admin"],
      isAdmin: true,
      isEditorialStaff: true,
    });
    const adminVerify = await adminRegVerifyPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_ID}/registrations/${REG_ID_1}`, {
        method: "POST",
        body: JSON.stringify({
          decision: "verified",
          verificationNotes: "GSTIN verified on GST portal",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID, regId: REG_ID_1 }) }
    );
    expect(adminVerify.status).toBe(200);
    expect(db.rows[0].verification_status).toBe("verified");
    expect(mockDispatchNotification).toHaveBeenCalled();
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.brand_registration.verified" })
    );

    // Requesting correction inserts correction note cleanly
    const adminCorr = await adminRegVerifyPost(
      new Request(`http://localhost/api/admin/profiles/${PROFILE_ID}/registrations/${REG_ID_1}`, {
        method: "POST",
        body: JSON.stringify({
          decision: "more_info_required",
          verificationNotes: "Re-upload clearer scan",
          correctionNote: "Please upload clear GST certificate PDF.",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID, regId: REG_ID_1 }) }
    );
    expect(adminCorr.status).toBe(200);
    expect(db.correctionNotes).toHaveLength(1);

    // Public view renders Verified ONLY for verified entries, Self-Declared for pending, and NEVER exposes private doc paths/notes
    const publicHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: { ...BASE_BRAND_PROFILE, editorial_status: "approved", publication_status: "published" },
        category: BRAND_CAT,
        fieldValues: [],
        sections: [],
        media: [],
        brandRegistrations: [
          toPublicBrandRegistration({ ...sampleRecord, verification_status: "verified" }),
          toPublicBrandRegistration({
            ...sampleRecord,
            id: REG_ID_2,
            registration_group: "additional",
            registration_type: "fssai",
            registration_name: "FSSAI Registration",
            registration_number: "11521001000123",
            verification_status: "pending",
          }),
        ],
      })
    );

    expect(publicHtml).toContain("Business Registrations &amp; Certifications");
    expect(publicHtml).toContain("27AABCU9603R1ZM");
    expect(publicHtml).toContain("11521001000123");
    expect(publicHtml).toContain("Verified");
    expect(publicHtml).toContain("Self-Declared");
    expect(publicHtml).not.toContain("secret-gst-cert.pdf");
    expect(publicHtml).not.toContain("verification-documents");
    expect(publicHtml).not.toContain("GSTIN verified on GST portal");

    // Admin review console renders private doc download link safely for admin
    const adminReviewHtml = renderToStaticMarkup(
      React.createElement(AdminBrandRegistrationsReview, {
        profileId: PROFILE_ID,
        registrations: [sampleRecord],
        isAdmin: true,
      })
    );
    expect(adminReviewHtml).toContain("secret-gst-cert.pdf");
    expect(adminReviewHtml).toContain("Mark Verified");
  });

  it("verifies database migration defines table constraints, triggers, RLS, and privacy-safe public RPC", () => {
    const sqlPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "202701010001_brand_business_registrations.sql"
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.brand_registrations");
    expect(sql).toContain("guard_brand_registration_privileged_columns");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("get_public_brand_registrations");
    expect(sql).toContain("br.verification_status <> 'rejected'");
  });
});
