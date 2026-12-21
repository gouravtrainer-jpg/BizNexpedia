import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { getMemberAvatarTooltip } from "@/components/shared/member-avatar";
import { computeEntitlementFromState } from "@/lib/subscriptions/account-entitlements";

const {
  mockCreateAdminClient,
  mockCreateClient,
  mockGetCurrentUserContext,
  mockCheckRateLimit,
  mockLogAuditEvent,
} = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockGetCurrentUserContext: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
  };
});

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

import { POST as avatarUploadPost, DELETE as avatarDelete } from "@/app/api/account/avatar/route";

describe("Member Profile Auto-Init, Avatar Upload/Removal & Premium Frames", () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const otherUserId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 19, retryAfterSeconds: 60 });
  });

  it("auto-initializes user_profiles once for new Business/Individual users without duplicating existing profiles", async () => {
    const upserts: Array<{ table: string; row: Record<string, unknown> }> = [];
    const fakeUser = {
      id: userId,
      email: "founder@business.in",
      user_metadata: {
        full_name: "Ananya Deshmukh",
        account_type: "business",
        phone_country_code: "+91",
        phone_number: "9876543210",
      },
    } as never;

    // 1. Missing profile -> creates single row + contributor role
    const supabaseMissing = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        upsert: (row: Record<string, unknown>) => {
          upserts.push({ table, row });
          return {
            select: () => ({
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          };
        },
      }),
    } as never;

    const created = await ensureUserProfile(supabaseMissing, fakeUser, supabaseMissing);
    expect(created?.account_type).toBe("business");
    expect(created?.full_name).toBe("Ananya Deshmukh");
    expect(upserts.some((u) => u.table === "user_profiles")).toBe(true);
    expect(upserts.some((u) => u.table === "user_roles")).toBe(true);

    // 2. Existing user -> returns existing profile immediately without duplicate upsert
    upserts.length = 0;
    const supabaseExisting = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: userId, full_name: "Existing User", account_type: "individual" },
              error: null,
            }),
          }),
        }),
        upsert: () => {
          upserts.push({ table: "should_not_run", row: {} });
          return {};
        },
      }),
    } as never;

    const existing = await ensureUserProfile(supabaseExisting, fakeUser, supabaseExisting);
    expect(existing?.full_name).toBe("Existing User");
    expect(upserts).toHaveLength(0);
  });

  it("blocks unauthenticated uploads (401), invalid/spoofed images (400), and scopes replacement/deletion strictly to user's own avatar", async () => {
    // Unauthenticated
    mockGetCurrentUserContext.mockResolvedValueOnce(null);
    const unauthRes = await avatarUploadPost(new Request("http://localhost/api/account/avatar", { method: "POST" }));
    expect(unauthRes.status).toBe(401);

    mockGetCurrentUserContext.mockResolvedValue({
      userId,
      email: "user@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: {
        id: userId,
        full_name: "Aarav",
        email: "user@biznexpedia.in",
        phone_country_code: "+91",
        phone_number: "",
        city: null,
        state: null,
        timezone: "Asia/Kolkata",
        avatar_url: `https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/${otherUserId}/account-avatar/other.png`,
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    });

    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const updateUserMock = vi.fn().mockResolvedValue({ error: null });
    const dbUpdates: Array<Record<string, unknown>> = [];

    const mockClient = {
      storage: {
        from: () => ({
          upload: uploadMock,
          remove: removeMock,
          getPublicUrl: (p: string) => ({
            data: { publicUrl: `https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/${p}` },
          }),
        }),
      },
      from: () => ({
        update: (vals: Record<string, unknown>) => {
          dbUpdates.push(vals);
          return {
            eq: (_col: string, eqId: string) => {
              expect(eqId).toBe(userId);
              return Promise.resolve({ error: null });
            },
          };
        },
      }),
      auth: { updateUser: updateUserMock },
    };
    mockCreateAdminClient.mockReturnValue(mockClient);
    mockCreateClient.mockReturnValue(mockClient);

    // Reject SVG
    const svgFd = new FormData();
    svgFd.append("file", new File(["<svg/>"], "evil.svg", { type: "image/svg+xml" }));
    const badMimeRes = await avatarUploadPost(new Request("http://localhost/api/account/avatar", { method: "POST", body: svgFd }));
    expect(badMimeRes.status).toBe(400);

    // Reject spoofed PNG magic bytes
    const spoofFd = new FormData();
    spoofFd.append("file", new File(["<script>alert(1)</script>"], "fake.png", { type: "image/png" }));
    const spoofRes = await avatarUploadPost(new Request("http://localhost/api/account/avatar", { method: "POST", body: spoofFd }));
    expect(spoofRes.status).toBe(400);

    // Valid PNG upload -> succeeds under own `${userId}/account-avatar/` and does NOT delete otherUserId's object
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const okFd = new FormData();
    okFd.append("file", new File([validPng], "avatar.png", { type: "image/png" }));
    const okRes = await avatarUploadPost(new Request("http://localhost/api/account/avatar", { method: "POST", body: okFd }));
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.avatarUrl).toContain(`/${userId}/account-avatar/`);
    expect(removeMock).not.toHaveBeenCalled();

    // DELETE own avatar -> cleans up own storage path + clears user_profiles.avatar_url
    mockGetCurrentUserContext.mockResolvedValue({
      userId,
      email: "user@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: {
        id: userId,
        avatar_url: okJson.avatarUrl,
      },
    });
    const delRes = await avatarDelete(new Request("http://localhost/api/account/avatar", { method: "DELETE" }));
    expect(delRes.status).toBe(200);
    expect(removeMock).toHaveBeenCalledWith([
      expect.stringMatching(new RegExp(`^${userId}/account-avatar/`)),
    ]);
    expect(dbUpdates.at(-1)?.avatar_url).toBeNull();
  });

  it("drives Premium avatar frame & tooltips strictly from server entitlements across active, free, expired & revoked states", () => {
    const indFree = computeEntitlementFromState({ userId, accountType: "individual" });
    expect(indFree.isPremiumActive).toBe(false);
    expect(getMemberAvatarTooltip(indFree.accountType, indFree.isPremiumActive)).toBeUndefined();

    const indPrem = computeEntitlementFromState({
      userId,
      accountType: "individual",
      articleSubscriptions: [{ status: "active", ends_at: "2028-01-01T00:00:00Z" }],
    });
    expect(indPrem.isPremiumActive).toBe(true);
    expect(getMemberAvatarTooltip(indPrem.accountType, indPrem.isPremiumActive)).toBe(
      "Premium Member – Active Subscription"
    );

    const bizFree = computeEntitlementFromState({ userId, accountType: "business" });
    expect(bizFree.isPremiumActive).toBe(false);
    expect(getMemberAvatarTooltip(bizFree.accountType, bizFree.isPremiumActive)).toBeUndefined();

    const bizPrem = computeEntitlementFromState({
      userId,
      accountType: "business",
      articleSubscriptions: [{ status: "active", ends_at: "2028-01-01T00:00:00Z" }],
    });
    expect(bizPrem.isPremiumActive).toBe(true);
    expect(getMemberAvatarTooltip(bizPrem.accountType, bizPrem.isPremiumActive)).toBe(
      "Premium Business Member"
    );

    // Expired & Revoked immediately remove Premium badge/frame
    const expired = computeEntitlementFromState({
      userId,
      accountType: "business",
      articleSubscriptions: [{ status: "active", ends_at: "2024-01-01T00:00:00Z" }],
    });
    expect(expired.isPremiumActive).toBe(false);
    expect(getMemberAvatarTooltip(expired.accountType, expired.isPremiumActive)).toBeUndefined();

    const revoked = computeEntitlementFromState({
      userId,
      accountType: "individual",
      articleSubscriptions: [{ status: "cancelled", ends_at: "2028-01-01T00:00:00Z" }],
    });
    expect(revoked.isPremiumActive).toBe(false);
    expect(getMemberAvatarTooltip(revoked.accountType, revoked.isPremiumActive)).toBeUndefined();
  });
});
