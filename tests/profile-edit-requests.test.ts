import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeProfileDiffs,
  resolveContributorProfileEditStatus,
} from "@/lib/profiles/edit-requests";
import type { ProfileStagedSnapshot } from "@/types/database";

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockDispatchNotification = vi.fn().mockResolvedValue(undefined);
const mockAuditLog = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
    requireStaffApi: async () => {
      const ctx = await mockCtx();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isEditorialStaff) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
    requireAdminApi: async () => {
      const ctx = await mockCtx();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockAuditLog(...args),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 29, retryAfterSeconds: 0 }),
  getClientIp: () => "127.0.0.1",
}));

import { POST as createEditRequestPost } from "@/app/api/profiles/[id]/edit-requests/route";
import { POST as adminEditRequestActionPost } from "@/app/api/admin/profile-edit-requests/[requestId]/route";
import { GET as adminEditRequestsListGet } from "@/app/api/admin/profile-edit-requests/route";
import { PATCH as profilePatch } from "@/app/api/profiles/[id]/route";
import { POST as profileSubmitPost } from "@/app/api/profiles/[id]/submit/route";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_USER_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const EDITOR_ID = "55555555-5555-4555-8555-555555555555";
const REQ_ID = "66666666-6666-4666-8666-666666666666";
const CAT_ID = "77777777-7777-4777-8777-777777777777";

function baseSnapshot(overrides: Partial<ProfileStagedSnapshot["profile"]> = {}): ProfileStagedSnapshot {
  return {
    profile: {
      category_id: CAT_ID,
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
      ...overrides,
    },
    fieldValues: { cin: "U12345" },
    sections: [],
    media: [],
  };
}

describe("Admin-Authorized Profile Editing & Reapproval Workflow (13 Verification Cases)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  });

  function createWorkflowDb() {
    const state = {
      liveProfile: {
        id: PROFILE_ID,
        biznex_id: "BNP-BIZ-00001",
        slug: "acme-approved-corp",
        owner_user_id: OWNER_ID,
        category_id: CAT_ID,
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
        editorial_status: "approved",
        publication_status: "published",
        updated_at: "2026-12-20T00:00:00.000Z",
        deleted_at: null,
      },
      editRequests: [] as Array<Record<string, unknown>>,
      revisions: [] as Array<Record<string, unknown>>,
      events: [] as Array<Record<string, unknown>>,
      correctionNotes: [] as Array<Record<string, unknown>>,
    };

    const client = {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: (_c: string, val: string) => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: val === PROFILE_ID ? state.liveProfile : null,
                  }),
                }),
                maybeSingle: async () => ({
                  data: val === PROFILE_ID ? state.liveProfile : null,
                }),
              }),
            }),
            update: (upd: Record<string, unknown>) => ({
              eq: () => ({
                is: async () => {
                  state.liveProfile = { ...state.liveProfile, ...upd };
                  return { error: null };
                },
                select: () => ({
                  maybeSingle: async () => {
                    throw new Error("Live profile MUST NOT be directly mutated by contributor staged edits");
                  },
                }),
              }),
            }),
          };
        }
        if (table === "profile_edit_requests") {
          return {
            select: () => ({
              eq: (_col: string, val: string) => ({
                in: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data:
                          state.editRequests.find(
                            (r) =>
                              (r.profile_id === val || r.id === val) &&
                              ["pending", "approved", "submitted", "under_review", "changes_requested"].includes(
                                String(r.status)
                              )
                          ) ?? null,
                      }),
                    }),
                  }),
                }),
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: state.editRequests[0] ?? null,
                    }),
                  }),
                }),
                maybeSingle: async () => {
                  const found = state.editRequests.find((r) => r.id === val);
                  return {
                    data: found
                      ? {
                          ...found,
                          profile: state.liveProfile,
                          contributor: {
                            id: OWNER_ID,
                            email: "owner@acme.in",
                            full_name: "Acme Owner",
                          },
                        }
                      : null,
                    error: null,
                  };
                },
              }),
              order: () => ({
                limit: async () => ({
                  data: state.editRequests.map((r) => ({
                    ...r,
                    profile: state.liveProfile,
                    contributor: { id: OWNER_ID, email: "owner@acme.in", full_name: "Acme Owner" },
                  })),
                  error: null,
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: async () => {
                  const dup = state.editRequests.find(
                    (r) =>
                      r.profile_id === row.profile_id &&
                      ["pending", "approved", "submitted", "under_review", "changes_requested"].includes(
                        String(r.status)
                      )
                  );
                  if (dup) {
                    return { data: null, error: { code: "23505" } };
                  }
                  const created = {
                    id: REQ_ID,
                    rejection_reason: "",
                    approved_at: null,
                    submitted_at: null,
                    created_at: "2026-12-21T00:00:00.000Z",
                    updated_at: "2026-12-21T00:00:00.000Z",
                    ...row,
                  };
                  state.editRequests.unshift(created);
                  return { data: created, error: null };
                },
              }),
            }),
            update: (upd: Record<string, unknown>) => {
              const applyChain = {
                eq: () => applyChain,
                in: () => applyChain,
                select: () => ({
                  maybeSingle: async () => {
                    if (!state.editRequests[0]) return { data: null, error: null };
                    state.editRequests[0] = { ...state.editRequests[0], ...upd };
                    return { data: state.editRequests[0], error: null };
                  },
                }),
              };
              return applyChain;
            },
          };
        }
        if (table === "submission_events") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { created_at: "2026-12-19T10:00:00.000Z" },
                      }),
                    }),
                  }),
                }),
              }),
            }),
            insert: async (ev: Record<string, unknown>) => {
              state.events.push(ev);
              return { error: null };
            },
          };
        }
        if (table === "user_roles") {
          return {
            select: () => ({
              in: () => ({
                limit: async () => ({ data: [{ user_id: ADMIN_ID }] }),
              }),
            }),
          };
        }
        if (table === "profile_revisions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: state.revisions.map((r) => ({ revision_number: r.revision_number })),
                  }),
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => {
              const rev = { id: `rev-${state.revisions.length + 1}`, ...row };
              state.revisions.push(rev);
              return {
                select: () => ({
                  single: async () => ({ data: rev, error: null }),
                }),
              };
            },
          };
        }
        if (table === "correction_notes") {
          return {
            insert: async (row: Record<string, unknown>) => {
              state.correctionNotes.push(row);
              return { error: null };
            },
            update: () => ({
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            }),
          };
        }
        if (table === "profile_sections" || table === "profile_field_values" || table === "profile_media") {
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({ data: [] }),
                order: async () => ({ data: [] }),
                then: (resolve: (v: { data: unknown[] }) => unknown) => resolve({ data: [] }),
              }),
            }),
            delete: () => ({
              eq: () => ({ eq: async () => ({ error: null }) }),
              in: async () => ({ error: null }),
              then: (resolve: (v: { error: null }) => unknown) => resolve({ error: null }),
            }),
            upsert: async () => ({ error: null }),
            insert: async () => ({ error: null }),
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

  it("cases 1-4: contributor requests own profile edit, blocks cross-user, blocks duplicates, locks direct PATCH", async () => {
    const { client } = createWorkflowDb();
    mockAdminClient.mockReturnValue(client);

    // Case 4 (before authorization): contributor cannot PATCH approved profile directly (409)
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const lockedPatch = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Unauthorized Hack",
          city: "Mumbai",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(lockedPatch.status).toBe(409);

    // Case 2: another user CANNOT request editing someone else's profile (403)
    mockCtx.mockResolvedValue({
      userId: OTHER_USER_ID,
      email: "stranger@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const crossUserReq = await createEditRequestPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/edit-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestReason: "Trying to hijack profile" }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(crossUserReq.status).toBe(403);

    // Case 1: owner CAN request editing their own approved profile (201) + notifies admin & contributor + logs audit
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: { full_name: "Acme Owner" },
    });
    const okReq = await createEditRequestPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/edit-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestReason: "Need to update headquarters city and new website.",
          requestedChanges: "Update city to Pune",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(okReq.status).toBe(201);
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: ADMIN_ID, type: "admin_profile_edit_requested" })
    );
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "profile.edit_request.created" })
    );

    // Still locked while request is pending
    const stillLockedPatch = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Pending Edit",
          city: "Pune",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(stillLockedPatch.status).toBe(409);

    // Case 3: duplicate pending edit request blocked (409)
    const dupReq = await createEditRequestPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/edit-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestReason: "Second duplicate request" }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(dupReq.status).toBe(409);
  });

  it("cases 5-13: RBAC, reject preserves live profile, approve -> stage -> submit locks editing -> reapprove replaces live cleanly", async () => {
    const { state, client } = createWorkflowDb();
    mockAdminClient.mockReturnValue(client);

    // Create pending edit request as owner
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: { full_name: "Acme Owner" },
    });
    await createEditRequestPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/edit-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestReason: "Updating company leadership and city." }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );

    // Case 12: Unauthorized users (contributor / editor-only) CANNOT approve edit requests (403)
    mockCtx.mockResolvedValue({
      userId: EDITOR_ID,
      email: "editor@biznex.in",
      roles: ["editor"],
      isEditorialStaff: true,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const editorApproveRes = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_request" }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(editorApproveRes.status).toBe(403);

    // Editor CAN read queue stats cleanly
    const queueRes = await adminEditRequestsListGet(
      new Request("http://localhost/api/admin/profile-edit-requests?status=pending")
    );
    expect(queueRes.status).toBe(200);
    const queueJson = await queueRes.json();
    expect(queueJson.stats.pendingEditRequests).toBe(1);

    // Case 6: Admin rejects edit request -> requires reason, keeps profile locked & published
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznex.in",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });
    const badReject = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject_request", reason: "no" }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(badReject.status).toBe(400);

    const rejectRes = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject_request",
          reason: "Provide official MCA supporting URL.",
        }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(rejectRes.status).toBe(200);
    expect(state.editRequests[0]?.status).toBe("rejected");
    expect(state.liveProfile.editorial_status).toBe("approved");
    expect(state.liveProfile.publication_status).toBe("published");

    // Contributor submits a fresh edit request -> Case 5: Admin approves request
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: { full_name: "Acme Owner" },
    });
    await createEditRequestPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/edit-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestReason: "Verified MCA link ready for profile update." }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );

    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznex.in",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });
    const approveReqRes = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_request" }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(approveReqRes.status).toBe(200);
    expect(state.editRequests[0]?.status).toBe("approved");
    expect(mockDispatchNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        userId: OWNER_ID,
        type: "profile_edit_request_approved",
        message: expect.stringContaining("Your profile edit request has been approved"),
      })
    );

    // Case 7, 9, 10: Contributor edits AFTER authorization -> staged safely, live public profile UNCHANGED!
    mockCtx.mockResolvedValue({
      userId: OWNER_ID,
      email: "owner@acme.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const stagedPatch = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Acme Updated V2",
          tagline: "Updated Tagline V2",
          overview: "Updated overview content awaiting Admin reapproval.",
          city: "Pune",
          state: "Maharashtra",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(stagedPatch.status).toBe(200);
    const stagedJson = await stagedPatch.json();
    expect(stagedJson.staged).toBe(true);
    // Live profile MUST remain untouched at V1!
    expect(state.liveProfile.display_name).toBe("Acme Approved Corp");
    expect(state.liveProfile.city).toBe("Mumbai");
    expect(state.liveProfile.publication_status).toBe("published");

    // Verify diff helper captures changed fields accurately
    const diffs = computeProfileDiffs(
      baseSnapshot(),
      state.editRequests[0]?.staged_snapshot_json as ProfileStagedSnapshot
    );
    expect(diffs.some((d) => d.field === "display_name" && d.updatedValue === "Acme Updated V2")).toBe(true);
    expect(diffs.some((d) => d.field === "city" && d.updatedValue === "Pune")).toBe(true);

    // Submit updated profile -> Case 8: Locks editing immediately while live stays V1!
    const submitRes = await profileSubmitPost(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}/submit`, { method: "POST" }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(submitRes.status).toBe(200);
    expect(state.editRequests[0]?.status).toBe("submitted");
    expect(state.revisions.length).toBeGreaterThanOrEqual(1);
    expect(state.liveProfile.display_name).toBe("Acme Approved Corp");

    const lockedAfterSubmit = await profilePatch(
      new Request(`http://localhost/api/profiles/${PROFILE_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: CAT_ID,
          displayName: "Sneaky Edit",
          city: "Delhi",
          state: "Delhi",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_ID }) }
    );
    expect(lockedAfterSubmit.status).toBe(409);

    // Case 11: Reject changes preserves last approved live version V1 cleanly!
    mockCtx.mockResolvedValue({
      userId: ADMIN_ID,
      email: "admin@biznex.in",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });
    const rejChanges = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject_changes",
          reason: "Unverified V2 claims.",
        }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(rejChanges.status).toBe(200);
    expect(state.editRequests[0]?.status).toBe("reapproval_rejected");
    expect(state.liveProfile.display_name).toBe("Acme Approved Corp");
    expect(state.liveProfile.city).toBe("Mumbai");

    // Verify all 5 contributor badge labels cleanly
    expect(resolveContributorProfileEditStatus("approved", null).label).toBe("Approved – Editing Locked");
    expect(
      resolveContributorProfileEditStatus("approved", {
        id: REQ_ID,
        status: "pending",
        rejection_reason: "",
        approved_at: null,
        submitted_at: null,
        updated_at: "2026-12-21T00:00:00.000Z",
      }).label
    ).toBe("Edit Request Pending");
    expect(
      resolveContributorProfileEditStatus("approved", {
        id: REQ_ID,
        status: "approved",
        rejection_reason: "",
        approved_at: "2026-12-21T00:00:00.000Z",
        submitted_at: null,
        updated_at: "2026-12-21T00:00:00.000Z",
      }).label
    ).toBe("Edit Request Approved – Editing Unlocked");
    expect(
      resolveContributorProfileEditStatus("approved", {
        id: REQ_ID,
        status: "submitted",
        rejection_reason: "",
        approved_at: "2026-12-21T00:00:00.000Z",
        submitted_at: "2026-12-21T01:00:00.000Z",
        updated_at: "2026-12-21T01:00:00.000Z",
      }).label
    ).toBe("Changes Submitted – Awaiting Review");
    expect(
      resolveContributorProfileEditStatus("approved", {
        id: REQ_ID,
        status: "rejected",
        rejection_reason: "Declined",
        approved_at: null,
        submitted_at: null,
        updated_at: "2026-12-21T00:00:00.000Z",
      }).label
    ).toBe("Edit Request Rejected");

    // Final Admin approval of staged changes -> replaces live profile atomically while keeping original ID & BizNex ID
    state.editRequests[0] = {
      ...state.editRequests[0],
      status: "submitted",
      staged_snapshot_json: baseSnapshot({ display_name: "Acme Reapproved V3", city: "Bengaluru" }),
    };
    const reapproveRes = await adminEditRequestActionPost(
      new Request(`http://localhost/api/admin/profile-edit-requests/${REQ_ID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve_changes" }),
      }),
      { params: Promise.resolve({ requestId: REQ_ID }) }
    );
    expect(reapproveRes.status).toBe(200);
    expect(state.editRequests[0]?.status).toBe("reapproved");
    expect(state.liveProfile.display_name).toBe("Acme Reapproved V3");
    expect(state.liveProfile.city).toBe("Bengaluru");
    expect(state.liveProfile.id).toBe(PROFILE_ID);
    expect(state.liveProfile.biznex_id).toBe("BNP-BIZ-00001");
    expect(mockAuditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "admin.profile_edit.reapproved" })
    );
  });
});
