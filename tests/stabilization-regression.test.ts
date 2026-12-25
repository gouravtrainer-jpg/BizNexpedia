import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateAdminClient,
  mockCreateClient,
  mockGetCurrentUserContext,
  mockCheckRateLimit,
  mockLogAuditEvent,
  mockGetUserAccountEntitlement,
} = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockGetCurrentUserContext: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn().mockResolvedValue(undefined),
  mockGetUserAccountEntitlement: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: () => mockGetCurrentUserContext(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("@/lib/subscriptions/account-entitlements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/subscriptions/account-entitlements")>();
  return {
    ...actual,
    getUserAccountEntitlement: (...args: unknown[]) => mockGetUserAccountEntitlement(...args),
  };
});

import { PATCH as accountPatch } from "@/app/api/account/route";
import { POST as signoutPost } from "@/app/api/auth/signout/route";
import { POST as restoreRevisionPost } from "@/app/api/admin/articles/[id]/revisions/restore/route";
import { POST as commentReportPost } from "@/app/api/articles/comments/[commentId]/report/route";
import { GET as healthGet } from "@/app/api/health/route";

const USER_ID = "550e8400-e29b-41d4-a716-446655440010";
const OTHER_ID = "550e8400-e29b-41d4-a716-446655440099";
const ARTICLE_ID = "660e8400-e29b-41d4-a716-446655440020";
const REVISION_ID = "770e8400-e29b-41d4-a716-446655440030";
const COMMENT_ID = "880e8400-e29b-41d4-a716-446655440040";

describe("Production Stabilization Regression Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 20, retryAfterSeconds: 60 });
    mockGetCurrentUserContext.mockResolvedValue({
      userId: USER_ID,
      email: "user@biznexpedia.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: {
        id: USER_ID,
        full_name: "Aarav Kulkarni",
        email: "user@biznexpedia.in",
        account_type: "individual",
        phone_country_code: "+91",
        phone_number: "9876543210",
      },
    });
  });

  it("BUG-01: blocks non-admin account_type self-escalation on PATCH /api/account without breaking normal updates", async () => {
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    const updateFn = vi.fn().mockReturnValue({
      eq: () => ({
        select: () => ({
          maybeSingle: async () => ({
            data: { id: USER_ID, full_name: "Aarav K.", account_type: "individual" },
            error: null,
          }),
        }),
      }),
    });

    mockCreateClient.mockResolvedValue({
      from: () => ({ update: updateFn }),
      auth: { updateUser },
    });

    const escalateRes = await accountPatch(
      new Request("https://biznexpedia.com/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "profile",
          fullName: "Aarav K.",
          phoneCountryCode: "+91",
          accountType: "business",
        }),
      })
    );
    expect(escalateRes.status).toBe(403);
    expect(updateFn).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();

    const okRes = await accountPatch(
      new Request("https://biznexpedia.com/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "profile",
          fullName: "Aarav K.",
          phoneCountryCode: "+91",
          accountType: "individual",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(updateFn).toHaveBeenCalledWith({
      full_name: "Aarav K.",
      phone_country_code: "+91",
      phone_number: "",
    });
  });

  it("BUG-02: resolves safe production origin on POST /api/auth/signout behind 0.0.0.0 reverse proxy and blocks spoofed host", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({ auth: { signOut } });

    const proxyRes = await signoutPost(
      new Request("http://0.0.0.0:3000/api/auth/signout", {
        method: "POST",
        headers: { "x-forwarded-host": "biznexpedia.com", "x-forwarded-proto": "https" },
      })
    );
    expect(proxyRes.status).toBe(302);
    expect(proxyRes.headers.get("location")).toBe("https://biznexpedia.com/auth/login");

    const spoofRes = await signoutPost(
      new Request("http://0.0.0.0:3000/api/auth/signout", {
        method: "POST",
        headers: { "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" },
      })
    );
    expect(spoofRes.status).toBe(302);
    expect(spoofRes.headers.get("location")).toBe("https://biznexpedia.com/auth/login");
  });

  it("BUG-03: allows non-approved contributors with draft entitlement to restore revisions on their own draft articles", async () => {
    mockGetUserAccountEntitlement.mockResolvedValue({
      canCreateArticleDraft: true,
    });
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("no admin in fallback");
    });

    const mockDb = {
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: ARTICLE_ID,
                      author_id: USER_ID,
                      editorial_status: "draft",
                      title: "Current Title",
                      subtitle: "",
                      summary: "",
                      content_html: "<p>Current</p>",
                      cover_image_url: "",
                      references_json: [],
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    select: () => ({
                      maybeSingle: async () => ({
                        data: { id: ARTICLE_ID, title: "Restored Title" },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "article_revisions") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: REVISION_ID,
                      article_id: ARTICLE_ID,
                      revision_number: 1,
                      snapshot_json: {
                        title: "Restored Title",
                        content_html: "<p>Restored body content</p>",
                      },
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
    };
    mockCreateClient.mockResolvedValue(mockDb);

    const res = await restoreRevisionPost(
      new Request(`https://biznexpedia.com/api/admin/articles/${ARTICLE_ID}/revisions/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisionId: REVISION_ID }),
      }),
      { params: Promise.resolve({ id: ARTICLE_ID }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.article.title).toBe("Restored Title");
  });

  it("BUG-04: returns 404 for nonexistent/unpublished comment reports and 400 for self-reporting", async () => {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("no admin");
    });

    // 1. Missing comment -> 404 (not 500 FK failure)
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    });

    const missingRes = await commentReportPost(
      new Request(`https://biznexpedia.com/api/articles/comments/${COMMENT_ID}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "spam", details: "Test" }),
      }),
      { params: Promise.resolve({ commentId: COMMENT_ID }) }
    );
    expect(missingRes.status).toBe(404);

    // 2. Own comment -> 400
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: COMMENT_ID,
                user_id: USER_ID,
                status: "approved",
                is_deleted: false,
                article: { publication_status: "published", deleted_at: null },
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    const selfRes = await commentReportPost(
      new Request(`https://biznexpedia.com/api/articles/comments/${COMMENT_ID}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "spam", details: "Self" }),
      }),
      { params: Promise.resolve({ commentId: COMMENT_ID }) }
    );
    expect(selfRes.status).toBe(400);

    // 3. Other user's valid comment -> 201
    mockCreateClient.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: COMMENT_ID,
                user_id: OTHER_ID,
                status: "approved",
                is_deleted: false,
                article: { publication_status: "published", deleted_at: null },
              },
              error: null,
            }),
          }),
        }),
        insert: async () => ({ error: null }),
      }),
    });

    const okRes = await commentReportPost(
      new Request(`https://biznexpedia.com/api/articles/comments/${COMMENT_ID}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "spam", details: "Actual spam" }),
      }),
      { params: Promise.resolve({ commentId: COMMENT_ID }) }
    );
    expect(okRes.status).toBe(201);
  });

  it("BUG-05: reports non-secret readiness & version fields cleanly on GET /api/health", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      ok: true,
      status: "healthy",
      service: "biznexpedia",
      databaseConfigured: true,
    });
    expect(typeof json.version).toBe("string");
    expect(typeof json.emailConfigured).toBe("boolean");
    expect(typeof json.cronConfigured).toBe("boolean");
    expect(json.rateLimitBackend).toBe("supabase_postgres");
  });
});
