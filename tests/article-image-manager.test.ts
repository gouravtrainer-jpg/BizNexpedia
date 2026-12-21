import { beforeEach, describe, expect, it, vi } from "vitest";
import { sanitizeArticleHtml } from "@/lib/articles/sanitize";

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockGetEntitlement = vi.fn();
const mockGetMediaEntitlement = vi.fn();
const mockCanUserAuthor = vi.fn();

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

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/articles/entitlements", () => ({
  getAuthorMediaEntitlement: (...args: unknown[]) => mockGetMediaEntitlement(...args),
}));

vi.mock("@/lib/subscriptions/account-entitlements", () => ({
  getUserAccountEntitlement: (...args: unknown[]) => mockGetEntitlement(...args),
}));

vi.mock("@/lib/data/articles", () => ({
  canUserAuthorArticles: (...args: unknown[]) => mockCanUserAuthor(...args),
  searchPublishedArticles: vi.fn().mockResolvedValue({ articles: [], total: 0 }),
}));

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ARTICLE_ID = "33333333-3333-4333-8333-333333333333";
const MEDIA_ID_1 = "44444444-4444-4444-8444-444444444444";
const MEDIA_ID_2 = "55555555-5555-4555-8555-555555555555";

const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("Article Multiple Image Upload, Insert HTML & Metadata Persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-placeholder";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-placeholder";

    mockCtx.mockResolvedValue({
      userId: USER_A,
      email: "author@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    mockGetMediaEntitlement.mockResolvedValue({
      canAuthorArticles: true,
      canUploadMedia: true,
      isEditorialStaff: false,
      isApprovedAuthor: true,
      authorStatus: "approved",
      hasActivePaidSubscription: true,
      inGracePeriod: false,
      activeSubscription: null,
      graceEndsAt: null,
      storageUsedBytes: 0,
      storageQuotaBytes: 500 * 1024 * 1024,
      maxImagesPerArticle: 10,
      maxImageSizeBytes: 5 * 1024 * 1024,
    });

    mockGetEntitlement.mockResolvedValue({
      canCreateArticleDraft: true,
      canSubmitArticle: true,
    });

    mockCanUserAuthor.mockResolvedValue({
      allowed: true,
      authorProfileId: "66666666-6666-4666-8666-666666666666",
    });
  });

  it("1. Enforces unattached 10-image draft quota on POST /api/articles/upload", async () => {
    const db = {
      from: (table: string) => {
        if (table === "article_media") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  eq: async () => ({ count: 10, error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      },
    };
    mockAdminClient.mockReturnValue(db);

    const { POST } = await import("@/app/api/articles/upload/route");
    const fd = new FormData();
    fd.append("file", new File([TINY_PNG], "eleventh.png", { type: "image/png" }));
    fd.append("mediaRole", "inline");

    const res = await POST(
      new Request("http://localhost:3000/api/articles/upload", { method: "POST", body: fd })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("Maximum 10 images");
  });

  it("2. PATCH /api/articles/upload updates caption, sortOrder, mediaRole, and articleId in place and blocks cross-user edits", async () => {
    const updatedPayloads: Array<Record<string, unknown>> = [];
    const db = {
      from: (table: string) => {
        if (table === "article_media") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: MEDIA_ID_1,
                      uploaded_by: USER_A,
                      media_role: "inline",
                      sort_order: 1,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: (upd: Record<string, unknown>) => {
              updatedPayloads.push(upd);
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: { id: MEDIA_ID_1, uploaded_by: USER_A, ...upd },
                      error: null,
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: { id: ARTICLE_ID, author_id: USER_A, editorial_status: "draft" },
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
    mockAdminClient.mockReturnValue(db);

    const { PATCH } = await import("@/app/api/articles/upload/route");
    const res = await PATCH(
      new Request("http://localhost:3000/api/articles/upload", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaId: MEDIA_ID_1,
          altText: "MSME Factory Banner",
          caption: "Export hub in Pune",
          sortOrder: 3,
          mediaRole: "cover",
          articleId: ARTICLE_ID,
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(updatedPayloads[0]).toEqual({
      alt_text: "MSME Factory Banner",
      caption: "Export hub in Pune",
      sort_order: 3,
      media_role: "cover",
      article_id: ARTICLE_ID,
    });

    // Cross-user attempt blocked 403
    mockCtx.mockResolvedValueOnce({
      userId: USER_B,
      roles: ["contributor"],
      isEditorialStaff: false,
    });
    const crossRes = await PATCH(
      new Request("http://localhost:3000/api/articles/upload", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaId: MEDIA_ID_1, caption: "Tamper" }),
      })
    );
    expect(crossRes.status).toBe(403);
  });

  it("3. POST /api/admin/articles binds all uploaded mediaIds on draft creation and returns synced media", async () => {
    const linkedUpdates: unknown[] = [];
    const db = {
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({ data: { id: ARTICLE_ID, ...row }, error: null }),
              }),
            }),
          };
        }
        if (table === "article_media") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  eq: async () => ({
                    data: [
                      { id: MEDIA_ID_1, public_url: "https://example.supabase.co/1.png", sort_order: 1 },
                      { id: MEDIA_ID_2, public_url: "https://example.supabase.co/2.png", sort_order: 2 },
                    ],
                    error: null,
                  }),
                }),
                eq: () => ({
                  order: async () => ({
                    data: [
                      { id: MEDIA_ID_1, article_id: ARTICLE_ID, public_url: "https://example.supabase.co/1.png", sort_order: 1 },
                      { id: MEDIA_ID_2, article_id: ARTICLE_ID, public_url: "https://example.supabase.co/2.png", sort_order: 2 },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
            update: (upd: Record<string, unknown>) => ({
              in: async (_col: string, ids: string[]) => {
                linkedUpdates.push({ upd, ids });
                return { error: null };
              },
            }),
          };
        }
        if (table === "article_revisions" || table === "article_events" || table === "article_tag_relations") {
          return { insert: async () => ({ error: null }) };
        }
        return {};
      },
    };
    mockAdminClient.mockReturnValue(db);

    const { POST } = await import("@/app/api/admin/articles/route");
    const res = await POST(
      new Request("http://localhost:3000/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Multi Image Persisted Article",
          contentHtml: '<p>Body text</p><figure><img src="https://example.supabase.co/1.png" alt="First" /></figure>',
          coverImageUrl: "",
          mediaIds: [MEDIA_ID_1, MEDIA_ID_2],
        }),
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(linkedUpdates).toHaveLength(1);
    expect((linkedUpdates[0] as { ids: string[] }).ids).toEqual([MEDIA_ID_1, MEDIA_ID_2]);
    expect(json.media).toHaveLength(2);
  });

  it("4. Sanitizer preserves inserted <figure><img/><figcaption> blocks while stripping dangerous XSS payloads", () => {
    const html =
      '<p>Lead paragraph.</p><figure><img src="https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/article-media/u/articles/1.png" alt="Chart 1" onclick="alert(1)" /><figcaption>Annual Growth<script>alert(2)</script></figcaption></figure>';
    const clean = sanitizeArticleHtml(html);
    expect(clean).toContain("<figure>");
    expect(clean).toContain("<figcaption>Annual Growth</figcaption>");
    expect(clean).toContain('src="https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/article-media/u/articles/1.png"');
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("<script>");
  });

  it("5. DELETE /api/articles/upload prevents cross-user deletion with 403", async () => {
    mockCtx.mockResolvedValueOnce({
      userId: USER_B,
      roles: ["contributor"],
      isEditorialStaff: false,
    });
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: MEDIA_ID_1,
                  article_id: ARTICLE_ID,
                  uploaded_by: USER_A,
                  storage_bucket: "article-media",
                  storage_path: `${USER_A}/articles/1.png`,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockAdminClient.mockReturnValue(db);

    const { DELETE } = await import("@/app/api/articles/upload/route");
    const res = await DELETE(
      new Request(`http://localhost:3000/api/articles/upload?mediaId=${MEDIA_ID_1}`, {
        method: "DELETE",
      })
    );
    expect(res.status).toBe(403);
  });
});
