import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_ARTICLES_SELECT,
  computeAdminArticleStats,
  filterAndPaginateAdminArticles,
  getArticleDisplayAuthor,
  type AdminArticleRow,
} from "@/lib/articles/admin-articles";

const rootDir = process.cwd();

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

import { GET as adminArticlesGet } from "@/app/api/admin/articles/route";
import { GET as adminArticleDetailGet } from "@/app/api/admin/articles/[id]/route";
import { POST as adminArticleActionPost } from "@/app/api/admin/articles/[id]/action/route";

function makeArticleRow(overrides: Partial<AdminArticleRow> = {}): AdminArticleRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "india-ai-infrastructure",
    title: "India AI Infrastructure Blueprint",
    subtitle: "",
    summary: "Summary text",
    content_html: "<p>Full body</p>",
    cover_image_url: "https://example.com/cover.webp",
    category_id: "cat-1",
    subcategory_id: null,
    author_id: "22222222-2222-4222-8222-222222222222",
    author_profile_id: "ap-1",
    references_json: [],
    estimated_reading_minutes: 4,
    editorial_status: "submitted",
    publication_status: "unpublished",
    is_featured: false,
    is_editors_pick: false,
    featured_rank: null,
    scheduled_for: null,
    is_scheduled: false,
    last_editorial_action: "submit",
    published_at: null,
    published_by: null,
    rejected_reason: null,
    editor_notes: "",
    view_count: 10,
    rating_average: 4.5,
    rating_count: 2,
    review_count: 1,
    comment_count: 0,
    seo_title: "",
    seo_description: "",
    deleted_at: null,
    created_at: "2026-12-20T06:30:00.000Z",
    updated_at: "2026-12-20T08:30:00.000Z",
    category: {
      id: "cat-1",
      slug: "technology-ai",
      name: "Technology & AI",
      description: "",
      sort_order: 1,
      is_active: true,
    },
    author_user: {
      id: "22222222-2222-4222-8222-222222222222",
      full_name: "Vaibhav Gadhave",
      email: "vaibhavgadhave666@gmail.com",
      avatar_url: null,
      account_type: "individual",
    },
    author_profile: {
      id: "ap-1",
      display_name: "Vaibhav Gadhave",
      slug: "vaibhav-gadhave",
      is_approved_author: true,
      status: "approved",
    },
    ...overrides,
  };
}

describe("Admin Article Relationship Fix & Editorial Approval Workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
  });

  it("disambiguates PostgREST article_categories and user_profiles FK hints across admin files", () => {
    expect(ADMIN_ARTICLES_SELECT).toContain("article_categories!articles_category_id_fkey");
    expect(ADMIN_ARTICLES_SELECT).toContain("article_categories!articles_subcategory_id_fkey");
    expect(ADMIN_ARTICLES_SELECT).toContain("user_profiles!articles_author_id_fkey");
    expect(ADMIN_ARTICLES_SELECT).toContain("article_authors!articles_author_profile_id_fkey");

    const files = [
      "src/app/(admin)/admin/articles/page.tsx",
      "src/app/(admin)/admin/articles/[id]/page.tsx",
      "src/app/(admin)/admin/articles/[id]/preview/page.tsx",
      "src/app/api/admin/articles/route.ts",
      "src/app/api/admin/articles/[id]/route.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(rootDir, rel), "utf8");
      expect(content).toContain("ADMIN_ARTICLES_SELECT");
      expect(content).not.toMatch(/category:article_categories\s*\(/);
    }
  });

  it("computes full dashboard metrics, filters by status/category/search/date, sorts, and paginates", () => {
    const sample: AdminArticleRow[] = [
      makeArticleRow({
        id: "11111111-1111-4111-8111-111111111111",
        editorial_status: "submitted",
        publication_status: "unpublished",
      }),
      makeArticleRow({
        id: "22222222-2222-4222-8222-222222222222",
        slug: "upi-global-scale",
        title: "UPI Global Scale",
        editorial_status: "approved",
        publication_status: "published",
        created_at: "2026-12-19T06:00:00.000Z",
        updated_at: "2026-12-19T09:00:00.000Z",
        category: {
          id: "cat-2",
          slug: "fintech-banking",
          name: "FinTech & Banking",
          description: "",
          sort_order: 2,
          is_active: true,
        },
        author_user: {
          id: "33333333-3333-4333-8333-333333333333",
          full_name: "Gourav Bais",
          email: "gourav.trainer@gmail.com",
          avatar_url: null,
          account_type: "individual",
        },
      }),
      makeArticleRow({
        id: "33333333-3333-4333-8333-333333333333",
        editorial_status: "under_review",
        publication_status: "unpublished",
      }),
      makeArticleRow({
        id: "44444444-4444-4444-8444-444444444444",
        editorial_status: "changes_requested",
        publication_status: "unpublished",
      }),
      makeArticleRow({
        id: "55555555-5555-4555-8555-555555555555",
        editorial_status: "approved",
        publication_status: "unpublished",
        is_scheduled: true,
        scheduled_for: "2026-12-25T10:00:00.000Z",
      }),
      makeArticleRow({
        id: "66666666-6666-4666-8666-666666666666",
        editorial_status: "rejected",
        publication_status: "unpublished",
      }),
      makeArticleRow({
        id: "77777777-7777-4777-8777-777777777777",
        editorial_status: "draft",
        publication_status: "unpublished",
      }),
    ];

    const stats = computeAdminArticleStats(sample);
    expect(stats).toEqual({
      total: 7,
      drafts: 1,
      submitted: 1,
      underReview: 1,
      pendingReview: 2,
      changesRequested: 1,
      approved: 2,
      scheduled: 1,
      published: 1,
      rejected: 1,
      unpublished: 6,
    });

    const authorSearch = filterAndPaginateAdminArticles(sample, { q: "gourav.trainer@gmail.com" });
    expect(authorSearch.totalFiltered).toBe(1);
    expect(authorSearch.paginated[0]?.slug).toBe("upi-global-scale");
    expect(getArticleDisplayAuthor(authorSearch.paginated[0]).isApprovedAuthor).toBe(true);

    const pendingQueue = filterAndPaginateAdminArticles(sample, { editorial: "pending_review" });
    expect(pendingQueue.totalFiltered).toBe(2);

    const categoryFiltered = filterAndPaginateAdminArticles(sample, { category: "fintech-banking" });
    expect(categoryFiltered.totalFiltered).toBe(1);

    const dateFiltered = filterAndPaginateAdminArticles(sample, { submittedDate: "2026-12-19" });
    expect(dateFiltered.totalFiltered).toBe(1);

    const oldest = filterAndPaginateAdminArticles(sample, { sort: "oldest", page: 1, pageSize: 2 });
    expect(oldest.paginated[0]?.slug).toBe("upi-global-scale");
    expect(oldest.totalPages).toBe(4);
  });

  it("queries admin articles and detail cleanly with explicit select string", async () => {
    mockCtx.mockResolvedValue({
      userId: "99999999-9999-4999-8999-999999999999",
      email: "gourav.trainer@gmail.com",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });

    const capturedSelects: string[] = [];
    const articleRow = makeArticleRow();
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { account_type: "individual", account_status: "active" },
                }),
              }),
            }),
          };
        }
        if (table === "admin_settings") {
          return { select: () => ({ in: async () => ({ data: [] }) }) };
        }
        if (table === "article_subscriptions" || table === "subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "sub-active-1",
                        status: "active",
                        ends_at: "2027-12-31T00:00:00.000Z",
                        plan_code: "individual_premium_annual",
                      },
                    ],
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "article_authors") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "ap-1", is_approved_author: true, status: "approved" },
                }),
              }),
            }),
          };
        }
        if (table === "articles") {
          return {
            select: (sel: string) => {
              capturedSelects.push(sel);
              return {
                is: () => ({
                  order: () => ({
                    limit: async () => ({ data: [articleRow], error: null }),
                  }),
                }),
                eq: () => ({
                  is: () => ({
                    maybeSingle: async () => ({ data: articleRow }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "article_tag_relations" || table === "article_media") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ order: async () => ({ data: [] }) }),
                then: (resolve: (v: { data: unknown[] }) => unknown) => resolve({ data: [] }),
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
    });

    const listResp = await adminArticlesGet(
      new Request("http://localhost:3000/api/admin/articles?editorial=submitted")
    );
    expect(listResp.status).toBe(200);
    const listJson = await listResp.json();
    expect(listJson.articles).toHaveLength(1);
    expect(capturedSelects[0]).toBe(ADMIN_ARTICLES_SELECT);

    const detailResp = await adminArticleDetailGet(
      new Request(`http://localhost:3000/api/admin/articles/${articleRow.id}`),
      { params: Promise.resolve({ id: articleRow.id }) }
    );
    expect(detailResp.status).toBe(200);
    const detailJson = await detailResp.json();
    expect(detailJson.article.id).toBe(articleRow.id);
    expect(capturedSelects[1]).toBe(ADMIN_ARTICLES_SELECT);
  });

  it("enforces RBAC, review reasons, notifications, audit logs, and conflict guards across editorial lifecycle", async () => {
    const articleId = "11111111-1111-4111-8111-111111111111";
    const authorId = "22222222-2222-4222-8222-222222222222";
    const state = {
      row: makeArticleRow({
        id: articleId,
        author_id: authorId,
        editorial_status: "submitted",
        publication_status: "unpublished",
      }),
      events: [] as Array<Record<string, unknown>>,
    };

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { account_type: "individual", account_status: "active" },
                }),
              }),
            }),
          };
        }
        if (table === "admin_settings") {
          return { select: () => ({ in: async () => ({ data: [] }) }) };
        }
        if (table === "article_subscriptions" || table === "subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "sub-active-1",
                        status: "active",
                        ends_at: "2027-12-31T00:00:00.000Z",
                        plan_code: "individual_premium_annual",
                      },
                    ],
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "article_authors") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "ap-1", is_approved_author: true, status: "approved" },
                }),
              }),
            }),
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: state.row }),
              }),
            }),
            update: (updates: Record<string, unknown>) => {
              const chain = {
                eq: () => chain,
                in: () => chain,
                select: () => ({
                  single: async () => {
                    state.row = { ...state.row, ...updates } as AdminArticleRow;
                    return { data: state.row, error: null };
                  },
                }),
              };
              return chain;
            },
          };
        }
        if (table === "article_events") {
          return {
            insert: async (ev: Record<string, unknown>) => {
              state.events.push(ev);
              return { error: null };
            },
          };
        }
        return {
          select: () => ({
            in: () => ({ limit: async () => ({ data: [] }) }),
          }),
        };
      },
    });

    // 1. Contributor blocked from editorial approval actions (403)
    mockCtx.mockResolvedValue({
      userId: authorId,
      email: "vaibhavgadhave666@gmail.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const contribApprove = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(contribApprove.status).toBe(403);

    // 2. Editor starts review, requests changes (without note -> 400; with note -> 200), then cannot publish (403)
    mockCtx.mockResolvedValue({
      userId: "44444444-4444-4444-8444-444444444444",
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isEditorialStaff: true,
      isAdmin: false,
      isSuperAdmin: false,
    });

    const startRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_review" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(startRes.status).toBe(200);
    expect(state.row.editorial_status).toBe("under_review");

    const missingReasonRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_changes", note: "ok" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(missingReasonRes.status).toBe(400);

    const reqChangesRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_changes",
          note: "Please add RBI citation and clarify Q3 metrics.",
        }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(reqChangesRes.status).toBe(200);
    expect(state.row.editorial_status).toBe("changes_requested");
    expect(mockDispatchNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        userId: authorId,
        type: "article_request_changes",
        actionUrl: `/dashboard/articles/${articleId}/edit`,
      })
    );

    // 3. Contributor resubmits after changes requested
    mockCtx.mockResolvedValue({
      userId: authorId,
      email: "vaibhavgadhave666@gmail.com",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const resubmitRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(resubmitRes.status).toBe(200);
    expect(state.row.editorial_status).toBe("submitted");
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: authorId,
        type: "article_resubmitted",
      })
    );

    // 4. Editor approves but cannot publish
    mockCtx.mockResolvedValue({
      userId: "44444444-4444-4444-8444-444444444444",
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isEditorialStaff: true,
      isAdmin: false,
      isSuperAdmin: false,
    });
    const approveRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", note: "Citations verified." }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(approveRes.status).toBe(200);
    expect(state.row.editorial_status).toBe("approved");

    const editorPub = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(editorPub.status).toBe(403);

    // 5. Super Admin schedules -> remains unpublished until scheduled_for; then publishes -> duplicate publish returns 409 without duplicate notification; then unpublishes
    mockCtx.mockResolvedValue({
      userId: "99999999-9999-4999-8999-999999999999",
      email: "gourav.trainer@gmail.com",
      roles: ["super_admin"],
      isEditorialStaff: true,
      isAdmin: true,
      isSuperAdmin: true,
    });

    const futureIso = new Date(Date.now() + 3600_000).toISOString();
    const schedRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "schedule", scheduledFor: futureIso }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(schedRes.status).toBe(200);
    expect(state.row.is_scheduled).toBe(true);
    expect(state.row.publication_status).toBe("unpublished");

    const pubRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(pubRes.status).toBe(200);
    expect(state.row.publication_status).toBe("published");
    expect(state.row.is_scheduled).toBe(false);
    expect(mockAuditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "article.publish",
        entityId: articleId,
        details: expect.objectContaining({
          previousStatus: "unpublished",
          newStatus: "published",
        }),
      })
    );

    const notifCountBeforeDup = mockDispatchNotification.mock.calls.length;
    const dupPubRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(dupPubRes.status).toBe(409);
    expect(mockDispatchNotification.mock.calls.length).toBe(notifCountBeforeDup);

    const unpubRes = await adminArticleActionPost(
      new Request(`http://localhost:3000/api/admin/articles/${articleId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unpublish", note: "Temporary factual update requested." }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(unpubRes.status).toBe(200);
    expect(state.row.publication_status).toBe("unpublished");
  });
});
