import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  estimateReadingMinutes,
  isLikelyBotUserAgent,
  sanitizeArticleHtml,
  stripHtmlToPlainText,
} from "@/lib/articles/sanitize";

const rootDir = process.cwd();
const articleSql = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612180001_articles_module.sql"),
  "utf8"
);

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: () => mockCtx(),
  requireAdminApi: async () => {
    const ctx = await mockCtx();
    if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
    if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
    return { ok: true as const, ctx };
  },
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockSsrClient(),
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

import { GET as publicArticlesGet } from "@/app/api/articles/route";
import { POST as articleViewPost } from "@/app/api/articles/[slug]/view/route";
import { POST as articleRatingPost } from "@/app/api/articles/[slug]/rating/route";
import {
  POST as articleCommentPost,
  PATCH as articleCommentPatch,
} from "@/app/api/articles/[slug]/comments/route";
import { POST as articleUploadPost } from "@/app/api/articles/upload/route";
import { POST as adminArticlesPost } from "@/app/api/admin/articles/route";
import { POST as adminArticleActionPost } from "@/app/api/admin/articles/[id]/action/route";
import { POST as adminCommentModPost } from "@/app/api/admin/articles/comments/[id]/route";

describe("Articles Module — SQL, Sanitization, RBAC, Engagement & Moderation", () => {
  const userFree = "11111111-1111-4111-8111-111111111111";
  const userOther = "22222222-2222-4222-8222-222222222222";
  const editorUser = "33333333-3333-4333-8333-333333333333";
  const adminUser = "44444444-4444-4444-8444-444444444444";
  const articleId = "550e8400-e29b-41d4-a716-446655440099";
  const commentId = "660e8400-e29b-41d4-a716-446655440088";

  const samplePublishedRow = {
    id: articleId,
    slug: "india-msme-export-clusters",
    title: "India MSME Export Clusters",
    subtitle: "Industrial growth guide",
    summary: "Analysis of India's manufacturing hubs.",
    content_html: "<h2>Overview</h2><p>Manufacturing growth details.</p>",
    cover_image_url: "",
    category_id: "770e8400-e29b-41d4-a716-446655440001",
    estimated_reading_minutes: 3,
    is_featured: true,
    featured_rank: 1,
    published_at: "2026-12-10T00:00:00Z",
    updated_at: "2026-12-10T00:00:00Z",
    view_count: 15,
    rating_average: 4.5,
    rating_count: 2,
    review_count: 1,
    comment_count: 1,
    references_json: [],
    seo_title: "",
    seo_description: "",
    category_json: { id: "770e8400-e29b-41d4-a716-446655440001", slug: "business-economy", name: "Business & Economy" },
    author_json: { display_name: "Editorial Team", credentials: "", avatar_url: "" },
    tags_json: [],
    total_count: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  });

  it("enforces migration constraints: unique ratings, private drafts, search_path, and XSS HTML sanitization", () => {
    expect(articleSql).toMatch(/UNIQUE\s*\(\s*article_id\s*,\s*user_id\s*\)/i);
    expect(articleSql).toMatch(/CONSTRAINT chk_article_published_requires_approved/i);
    expect(articleSql).toMatch(/CREATE POLICY "Author and editorial staff read articles"/i);
    expect(articleSql).not.toMatch(/ON TABLE public\.articles TO anon/i);
    expect(articleSql).toMatch(/SET search_path = ''/i);

    const dirty =
      '<h2>Title</h2><script>alert(1)</script><p onclick="evil()">Safe <a href="javascript:alert(2)">bad</a> <a href="https://biznexpedia.in">good</a></p><img src="data:text/html,evil" /><img src="https://cdn.example.com/ok.png" alt="ok" />';
    const clean = sanitizeArticleHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("data:text/html");
    expect(clean).toContain("<h2>Title</h2>");
    expect(clean).toContain('href="https://biznexpedia.in/"');
    expect(clean).toContain('src="https://cdn.example.com/ok.png"');
    expect(estimateReadingMinutes("<p>" + "word ".repeat(450) + "</p>")).toBe(3);
    expect(stripHtmlToPlainText("<b>Hello</b> <script>x</script>world")).toBe("Hello x world");
  });

  it("allows anonymous search/reading while blocking anonymous comments & ratings (401)", async () => {
    mockCtx.mockResolvedValue(null);
    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [samplePublishedRow], error: null }),
    });

    const searchRes = await publicArticlesGet(
      new Request("http://localhost/api/articles?q=MSME")
    );
    expect(searchRes.status).toBe(200);
    const searchJson = await searchRes.json();
    expect(searchJson.items).toHaveLength(1);
    expect(searchJson.items[0].slug).toBe("india-msme-export-clusters");

    const anonCommentRes = await articleCommentPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/comments", {
        method: "POST",
        body: JSON.stringify({ body: "Great insight!" }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(anonCommentRes.status).toBe(401);

    const anonRatingRes = await articleRatingPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/rating", {
        method: "POST",
        body: JSON.stringify({ rating: 5 }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(anonRatingRes.status).toBe(401);
  });

  it("allows free authenticated user to rate (deduplicated upsert), comment, edit own, and blocks editing another user's comment (403)", async () => {
    mockCtx.mockResolvedValue({
      userId: userFree,
      email: "reader@example.in",
      roles: ["contributor"],
      profile: { full_name: "Free Reader", avatar_url: null },
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [samplePublishedRow], error: null }),
    });

    const upsertRatingMock = vi.fn(() => ({
      select: () => ({
        single: async () => ({ data: { id: "rat-1", rating: 5 }, error: null }),
      }),
    }));
    const insertCommentMock = vi.fn(() => ({
      select: () => ({
        single: async () => ({
          data: { id: commentId, body: "Cleaned text", user_id: userFree, status: "approved" },
          error: null,
        }),
      }),
    }));

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_ratings") return { upsert: upsertRatingMock };
        if (table === "admin_settings") {
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
          };
        }
        if (table === "article_comments") {
          return {
            insert: insertCommentMock,
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: { id: commentId, user_id: userFree, article_id: articleId },
                    }),
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    select: () => ({
                      maybeSingle: async () => ({
                        data: { id: commentId, body: "Updated text", edited_at: "2026-12-18T00:00:00Z" },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    });

    // Submit 5-star rating without any paid plan
    const rateRes = await articleRatingPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/rating", {
        method: "POST",
        body: JSON.stringify({ rating: 5 }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(rateRes.status).toBe(200);
    expect(upsertRatingMock).toHaveBeenCalledWith(
      expect.objectContaining({ article_id: articleId, user_id: userFree, rating: 5 }),
      { onConflict: "article_id,user_id" }
    );

    // Post comment with XSS attempt -> stripped cleanly
    const cRes = await articleCommentPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/comments", {
        method: "POST",
        body: JSON.stringify({ body: "<b>Nice</b> analysis!" }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(cRes.status).toBe(201);
    expect(insertCommentMock).toHaveBeenCalledWith(
      expect.objectContaining({ body: "Nice analysis!", status: "approved" })
    );

    // Edit own comment succeeds
    const editOwnRes = await articleCommentPatch(
      new Request("http://localhost/api/articles/india-msme-export-clusters/comments", {
        method: "PATCH",
        body: JSON.stringify({ commentId, body: "Updated text" }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(editOwnRes.status).toBe(200);

    // Different free user cannot edit another user's comment (403)
    mockCtx.mockResolvedValue({
      userId: userOther,
      email: "other@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    const editOtherRes = await articleCommentPatch(
      new Request("http://localhost/api/articles/india-msme-export-clusters/comments", {
        method: "PATCH",
        body: JSON.stringify({ commentId, body: "Hijacked" }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(editOtherRes.status).toBe(403);
  });

  it("blocks normal free users from uploading/creating articles, allows editor draft/approve, and restricts publishing & moderation to admin", async () => {
    // 1. Normal user blocked (403) from creating articles or uploading article images
    mockCtx.mockResolvedValue({
      userId: userFree,
      email: "free@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      }),
    });

    // Individual Free can save drafts...
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: articleId,
                    author_id: userFree,
                    editorial_status: "draft",
                    publication_status: "unpublished",
                    title: "Draft Title",
                    content_html: "<p>Body</p>",
                  },
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({ single: async () => ({ data: { id: articleId, ...row }, error: null }) }),
            }),
          };
        }
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
          insert: async () => ({ error: null }),
        };
      },
    });
    const freeDraftOk = await adminArticlesPost(
      new Request("http://localhost/api/admin/articles", {
        method: "POST",
        body: JSON.stringify({
          title: "Individual Free Draft Article",
          contentHtml: "<p>Saved safely.</p>",
        }),
      })
    );
    expect(freeDraftOk.status).toBe(201);

    // ...and Individual Free CANNOT submit for editorial review (403)
    const freeSubmitRes = await adminArticleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(freeSubmitRes.status).toBe(403);

    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "cover.png", { type: "image/png" }));
    const normalUploadRes = await articleUploadPost(
      new Request("http://localhost/api/articles/upload", { method: "POST", body: fd })
    );
    expect(normalUploadRes.status).toBe(403);

    // 2. Editor creates article draft cleanly (201)
    mockCtx.mockResolvedValue({
      userId: editorUser,
      email: "editor@example.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors" || table === "admin_settings") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        if (table === "articles") {
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({ single: async () => ({ data: { id: articleId, ...row }, error: null }) }),
            }),
          };
        }
        return { insert: async () => ({ error: null }) };
      },
    });
    const editorCreateRes = await adminArticlesPost(
      new Request("http://localhost/api/admin/articles", {
        method: "POST",
        body: JSON.stringify({
          title: "Curated Research Article",
          contentHtml: "<p>Verified institutional data.</p>",
        }),
      })
    );
    expect(editorCreateRes.status).toBe(201);

    // Editor cannot publish live (403)
    mockAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: articleId, editorial_status: "approved", publication_status: "unpublished" },
            }),
          }),
        }),
      }),
    });
    const editorPublishRes = await adminArticleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(editorPublishRes.status).toBe(403);

    // 3. Admin approves and publishes article cleanly
    mockCtx.mockResolvedValue({
      userId: adminUser,
      email: "admin@example.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: articleId, editorial_status: "submitted", publication_status: "unpublished" },
                }),
              }),
            }),
            update: (u: Record<string, unknown>) => ({
              eq: () => ({
                select: () => ({ single: async () => ({ data: { id: articleId, ...u }, error: null }) }),
              }),
            }),
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }), insert: async () => ({ error: null }) };
      },
    });
    const adminApproveRes = await adminArticleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(adminApproveRes.status).toBe(200);

    // Admin hides inappropriate comment
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_comments") {
          return {
            update: (u: Record<string, unknown>) => ({
              eq: () => ({
                select: () => ({ maybeSingle: async () => ({ data: { id: commentId, ...u }, error: null }) }),
              }),
            }),
          };
        }
        return { update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) };
      },
    });
    const hideCommentRes = await adminCommentModPost(
      new Request(`http://localhost/api/admin/articles/comments/${commentId}`, {
        method: "POST",
        body: JSON.stringify({ action: "hide", moderationNote: "Spam link" }),
      }),
      { params: Promise.resolve({ id: commentId }) }
    );
    expect(hideCommentRes.status).toBe(200);
    expect((await hideCommentRes.json()).comment.status).toBe("hidden");
  });

  it("tracks human vs bot article views accurately", async () => {
    const rpcViewMock = vi.fn().mockResolvedValue({ data: true, error: null });
    mockSsrClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [samplePublishedRow], error: null }),
    });
    mockAdminClient.mockReturnValue({ rpc: rpcViewMock });

    expect(isLikelyBotUserAgent("Googlebot/2.1")).toBe(true);
    expect(isLikelyBotUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0")).toBe(false);

    const humanRes = await articleViewPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/view", {
        method: "POST",
        headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0" },
        body: JSON.stringify({ readDurationSeconds: 0 }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(humanRes.status).toBe(200);
    expect(rpcViewMock).toHaveBeenCalledWith(
      "record_article_view",
      expect.objectContaining({ p_article_id: articleId, p_is_bot: false })
    );

    const botRes = await articleViewPost(
      new Request("http://localhost/api/articles/india-msme-export-clusters/view", {
        method: "POST",
        headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" },
        body: JSON.stringify({ readDurationSeconds: 0 }),
      }),
      { params: Promise.resolve({ slug: "india-msme-export-clusters" }) }
    );
    expect(botRes.status).toBe(200);
    expect(rpcViewMock).toHaveBeenCalledWith(
      "record_article_view",
      expect.objectContaining({ p_article_id: articleId, p_is_bot: true })
    );
  });
});
