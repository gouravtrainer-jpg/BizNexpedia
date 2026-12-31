import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveContributorProfileEditStatus } from "@/lib/profiles/edit-requests";

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 29, retryAfterSeconds: 0 }),
  getClientIp: () => "127.0.0.1",
}));

import { POST as createEditRequestPost } from "@/app/api/profiles/[id]/edit-requests/route";
import { PATCH as profilePatch } from "@/app/api/profiles/[id]/route";
import { POST as profileSubmitPost } from "@/app/api/profiles/[id]/submit/route";
import { DELETE as uploadDelete, POST as uploadPost } from "@/app/api/upload/route";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_USER_ID = "33333333-3333-4333-8333-333333333333";
const CAT_ID = "77777777-7777-4777-8777-777777777777";
const MEDIA_ID = "88888888-8888-4888-8888-888888888888";

describe("Direct Profile Editing Without Admin Edit Request Approval", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  });

  function createDirectEditDb(editorialStatus = "approved") {
    const state = {
      liveProfile: {
        id: PROFILE_ID,
        biznex_id: "BNP-BIZ-00001",
        slug: "acme-approved-corp",
        owner_user_id: OWNER_ID,
        category_id: CAT_ID,
        category: { slug: "business" },
        display_name: "Acme Approved Corp",
        tagline: "Original Approved Tagline",
        overview: "Original approved public overview content.",
        description: "Original description",
        primary_industry_or_role: "FinTech",
        established_year: 2020,
        address_line1: "Plot 1",
        address_line2: "",
        city: "Mumbai",
        district: "Mumbai",
        state: "Maharashtra",
        pin_code: "400001",
        country: "India",
        public_email: "info@acme.in",
        public_phone_country_code: "+91",
        public_phone: "9876543210",
        website_url: "https://acme.in",
        social_links: {},
        logo_url: "https://cdn.example/v1-logo.png",
        cover_url: "",
        seo_title: "Acme Approved Corp",
        seo_description: "Original SEO",
        editorial_status: editorialStatus,
        publication_status: editorialStatus === "approved" ? "published" : "unpublished",
        updated_at: "2026-12-20T00:00:00.000Z",
        deleted_at: null,
      },
      mediaRows: [
        {
          id: MEDIA_ID,
          profile_id: PROFILE_ID,
          media_type: "gallery",
          storage_bucket: "profile-media",
          storage_path: `${OWNER_ID}/${PROFILE_ID}/gallery/old.png`,
          public_url: "https://cdn.example/old.png",
        },
      ],
      removedStoragePaths: [] as string[],
    };

    const client = {
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://cdn.example/${path}` },
          }),
          remove: async (paths: string[]) => {
            state.removedStoragePaths.push(...paths);
            return { error: null };
          },
        }),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: (_col: string, val: string) => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: val === PROFILE_ID ? state.liveProfile : null,
                  }),
                }),
              }),
            }),
            update: (upd: Record<string, unknown>) => {
              let allowed = true;
              const chain = {
                eq: (col: string, val: string) => {
                  if (col === "id" && val !== PROFILE_ID) allowed = false;
                  if (col === "owner_user_id" && val !== state.liveProfile.owner_user_id) {
                    allowed = false;
                  }
                  return chain;
                },
                in: (_col: string, vals: string[]) => {
                  if (!vals.includes(state.liveProfile.editorial_status)) allowed = false;
                  return chain;
                },
                is: () => chain,
                select: () => ({
                  maybeSingle: async () => {
                    if (!allowed) return { data: null, error: null };
                    state.liveProfile = { ...state.liveProfile, ...upd };
                    return { data: state.liveProfile, error: null };
                  },
                }),
              };
              return chain;
            },
          };
        }
        if (table === "category_fields") {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === "profile_field_values") {
          return {
            upsert: async () => ({ error: null }),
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
        if (table === "profile_media") {
          return {
            select: () => ({
              eq: (_c: string, val: string) => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: state.mediaRows.find((m) => m.id === val) ?? null,
                  }),
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: { id: "new-media-id", ...row },
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({ order: async () => ({ data: [] }) }),
          }),
        };
      },
    };

    return { state, client };
  }

  it("unlocks approved profiles for direct editing without Request Profile Edit", () => {
    const approved = resolveContributorProfileEditStatus("approved", null);
    expect(approved.canEdit).toBe(true);
    expect(approved.isStagedEdit).toBe(false);
    expect(approved.canRequestEdit).toBe(false);
    expect(approved.canSubmitUpdate).toBe(false);
    expect(approved.label).toBe("Approved – Editable");

    const draft = resolveContributorProfileEditStatus("draft", null);
    expect(draft.canEdit).toBe(true);
    expect(draft.canRequestEdit).toBe(false);

    const underReview = resolveContributorProfileEditStatus("under_review", null);
    expect(underReview.canEdit).toBe(false);
    expect(underReview.canRequestEdit).toBe(false);
  });

  it("allows owner to directly PATCH an approved profile while preserving approved + published state", async () => {
    const { state, client } = createDirectEditDb("approved");
    mockAdminClient.mockReturnValue(client);

    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const patchRes = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Acme Updated Directly",
          tagline: "Updated Directly Tagline",
          overview: "Updated directly without waiting for admin edit request approval.",
          city: "Pune",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );

    expect(patchRes.status).toBe(200);
    const json = await patchRes.json();
    expect(json.staged).toBeUndefined();
    expect(state.liveProfile.display_name).toBe("Acme Updated Directly");
    expect(state.liveProfile.city).toBe("Pune");
    expect(state.liveProfile.editorial_status).toBe("approved");
    expect(state.liveProfile.publication_status).toBe("published");
  });

  it("blocks cross-user PATCH and keeps submitted/under_review profiles locked", async () => {
    const approvedDb = createDirectEditDb("approved");
    mockAdminClient.mockReturnValue(approvedDb.client);

    mockCtx.mockResolvedValue({
      userId: OTHER_USER_ID,
      email: "stranger@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const crossUserRes = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Unauthorized Edit",
          city: "Delhi",
          state: "Delhi",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(crossUserRes.status).toBe(403);

    const reviewDb = createDirectEditDb("under_review");
    mockAdminClient.mockReturnValue(reviewDb.client);
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const lockedReviewRes = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Edit During Review",
          city: "Mumbai",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(lockedReviewRes.status).toBe(409);
  });

  it("allows owner image upload and media deletion on approved profiles directly", async () => {
    const { state, client } = createDirectEditDb("approved");
    mockAdminClient.mockReturnValue(client);
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "logo.png", { type: "image/png" }));
    fd.append("purpose", "logo");
    fd.append("profileId", PROFILE_ID);

    const upRes = await uploadPost(
      new Request("http://localhost/api/upload", { method: "POST", body: fd })
    );
    expect(upRes.status).toBe(200);
    const upJson = await upRes.json();
    expect(upJson.staged).toBeUndefined();
    expect(typeof upJson.publicUrl).toBe("string");

    const delRes = await uploadDelete(
      new Request(`http://localhost/api/upload?mediaId=${MEDIA_ID}&profileId=${PROFILE_ID}`, {
        method: "DELETE",
      })
    );
    expect(delRes.status).toBe(200);
    expect(state.removedStoragePaths).toContain(`${OWNER_ID}/${PROFILE_ID}/gallery/old.png`);
  });

  it("retires legacy profile edit-request creation and redundant submit on approved profiles", async () => {
    const { client } = createDirectEditDb("approved");
    mockAdminClient.mockReturnValue(client);
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const editReqRes = await createEditRequestPost();
    expect(editReqRes.status).toBe(410);

    const submitApprovedRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(submitApprovedRes.status).toBe(409);
  });
});
