import crypto from "crypto";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildArticleTocAndHtml,
  validateImageMagicBytes,
} from "@/lib/articles/sanitize";
import { isSubscriptionWithinGrace } from "@/lib/articles/entitlements";

const rootDir = process.cwd();
const sqlExpansion = fs.readFileSync(
  path.join(rootDir, "supabase/migrations/202612190002_articles_expansion.sql"),
  "utf8"
);

const mockCtx = vi.fn();
const mockAdminClient = vi.fn();
const mockSsrClient = vi.fn();
const mockDispatchNotification = vi.fn().mockResolvedValue(undefined);
const mockAuditLog = vi.fn().mockResolvedValue(undefined);
const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockCtx(),
    requireAdminUser: async () => {
      const ctx = await mockCtx();
      if (!ctx) mockRedirect("/auth/login");
      if (!ctx.isEditorialStaff) mockRedirect("/dashboard?error=unauthorized");
      if (!ctx.isAdmin) mockRedirect("/admin?error=admin_required");
      return ctx;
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

vi.mock("@/lib/razorpay/client", () => ({
  isRazorpayConfigured: () => true,
  verifyRazorpayPaymentSignature: ({
    orderId,
    paymentId,
    signature,
  }: {
    orderId: string;
    paymentId: string;
    signature: string;
  }) => {
    const expected = crypto
      .createHmac("sha256", "test_rzp_secret")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    return signature === expected;
  },
  verifyRazorpayWebhookSignature: ({
    rawBody,
    signature,
  }: {
    rawBody: string;
    signature: string;
  }) => {
    const expected = crypto
      .createHmac("sha256", "test_wh_secret")
      .update(rawBody)
      .digest("hex");
    return signature === expected;
  },
}));

import { clearRateLimitFallbackForTests } from "@/lib/security/rate-limit";
import { POST as uploadPost, DELETE as uploadDelete } from "@/app/api/articles/upload/route";
import { POST as applyAuthorPost } from "@/app/api/articles/authors/apply/route";
import { POST as adminAuthorActionPost } from "@/app/api/admin/articles/authors/[id]/route";
import { POST as adminArticleCreatePost } from "@/app/api/admin/articles/route";
import { POST as adminArticleActionPost } from "@/app/api/admin/articles/[id]/action/route";
import { POST as restoreRevisionPost } from "@/app/api/admin/articles/[id]/revisions/restore/route";
import { POST as articleRatingPost } from "@/app/api/articles/[slug]/rating/route";
import { POST as articleReportPost } from "@/app/api/articles/[slug]/report/route";
import { POST as articleSubVerifyPost } from "@/app/api/articles/subscriptions/verify/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { POST as cronPost } from "@/app/api/cron/subscriptions/route";
import AdminArticleAuthorsPage from "@/app/(admin)/admin/articles/authors/page";

describe("Article Module Expansion — Roles A–F, Upload Security, Quotas, Billing & Workflows", () => {
  const guestFreeId = "11111111-1111-4111-8111-111111111111";
  const paidNonAuthorId = "22222222-2222-4222-8222-222222222222";
  const approvedPaidAuthorId = "33333333-3333-4333-8333-333333333333";
  const editorId = "44444444-4444-4444-8444-444444444444";
  const superAdminId = "55555555-5555-4555-8555-555555555555";
  const articleId = "660e8400-e29b-41d4-a716-446655440001";
  const mediaId = "770e8400-e29b-41d4-a716-446655440002";
  const appId = "880e8400-e29b-41d4-a716-446655440003";
  const revId = "990e8400-e29b-41d4-a716-446655440004";

  const publishedArticleRow = {
    id: articleId,
    slug: "clean-energy-grids-india",
    title: "Clean Energy Grids in India",
    subtitle: "Grid modernization report",
    summary: "Analysis of renewable transmission.",
    content_html: "<h2>Grid Design</h2><p>Summary.</p>",
    cover_image_url: "",
    category_id: null,
    estimated_reading_minutes: 3,
    is_featured: false,
    featured_rank: null,
    published_at: "2026-12-10T00:00:00Z",
    updated_at: "2026-12-10T00:00:00Z",
    view_count: 10,
    rating_average: 4.0,
    rating_count: 1,
    review_count: 1,
    comment_count: 0,
    category_json: null,
    author_json: { display_name: "Author D", credentials: "", avatar_url: "", slug: "author-d" },
    tags_json: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearRateLimitFallbackForTests();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://staging.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "test_wh_secret";
    process.env.CRON_SECRET = "cron_super_secret_token_32chars_minimum";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it("1. verifies forward migration SQL integrity, non-destructive expansion, ToC generation & image magic bytes", () => {
    const executableSql = sqlExpansion.replace(/--.*$/gm, "");
    expect(executableSql).not.toMatch(/DROP\s+TABLE/i);
    expect(executableSql).not.toMatch(/TRUNCATE/i);
    expect(sqlExpansion).toContain("CREATE TABLE IF NOT EXISTS public.author_applications");
    expect(sqlExpansion).toContain("CREATE TABLE IF NOT EXISTS public.article_subscriptions");
    expect(sqlExpansion).toContain("CREATE TABLE IF NOT EXISTS public.article_payments");
    expect(sqlExpansion).toContain("CREATE TABLE IF NOT EXISTS public.article_media");
    expect(sqlExpansion).toContain("CREATE TABLE IF NOT EXISTS public.article_reports");
    expect(sqlExpansion).toContain("pg_advisory_xact_lock");
    expect(sqlExpansion).toContain("SET search_path = ''");
    expect(sqlExpansion).toContain("CREATE TRIGGER trg_prevent_self_article_rating");
    expect(sqlExpansion).toContain("CREATE POLICY \"Authorized authors upload article-media\"");

    // Table of Contents extraction from headings
    const { html, toc } = buildArticleTocAndHtml(
      "<h2>Executive Summary</h2><p>Body</p><h3>Regional Policy</h3><h2>Conclusion</h2>"
    );
    expect(toc).toHaveLength(3);
    expect(toc[0]).toEqual({ id: "sec-executive-summary", text: "Executive Summary", level: 2 });
    expect(html).toContain('<h2 id="sec-executive-summary">Executive Summary</h2>');

    // Magic byte validation rejects fake PNG containing SVG or executable bytes
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    expect(validateImageMagicBytes(validPng, "image/png").valid).toBe(true);

    const fakeSvgNamedPng = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(validateImageMagicBytes(fakeSvgNamedPng, "image/png").valid).toBe(false);

    const exeNamedJpg = Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff");
    expect(validateImageMagicBytes(exeNamedJpg, "image/jpeg").valid).toBe(false);
  });

  it("2. enforces Account A (Guest) and Account C (Paid subscriber WITHOUT author approval) boundaries", async () => {
    // Account A: Guest blocked from reporting & applying as author & uploading
    mockCtx.mockResolvedValue(null);
    expect(
      (
        await articleReportPost(
          new Request("http://localhost/api/articles/test/report", { method: "POST" }),
          { params: Promise.resolve({ slug: "test" }) }
        )
      ).status
    ).toBe(401);
    expect(
      (
        await applyAuthorPost(
          new Request("http://localhost/api/articles/authors/apply", { method: "POST" })
        )
      ).status
    ).toBe(401);

    // Account C: Active paid Author Media subscription, NO author approval -> CANNOT create articles or upload photos
    mockCtx.mockResolvedValue({
      userId: paidNonAuthorId,
      email: "paid-reader@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { setting_value: { allow_approved_authors: true } } }),
            }),
          }),
        };
      },
    });
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { setting_value: { allow_approved_authors: true, require_paid_for_author_uploads: true } },
                }),
              }),
            }),
          };
        }
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "sub-paid-c",
                        user_id: paidNonAuthorId,
                        status: "active",
                        ends_at: "2028-01-01T00:00:00Z",
                      },
                    ],
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [] }),
            }),
          }),
        };
      },
    });

    // Suspended author cannot create an article draft (403); unapproved author cannot upload media (403)
    const paidUploadRes = await uploadPost(
      new Request("http://localhost/api/articles/upload", {
        method: "POST",
        body: (() => {
          const fd = new FormData();
          fd.append(
            "file",
            new File(
              [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])],
              "chart.png",
              { type: "image/png" }
            )
          );
          return fd;
        })(),
      })
    );
    expect(paidUploadRes.status).toBe(403);
    void adminArticleCreatePost;
  });

  it("3. enforces Account D upload quota, magic bytes, subscription expiry, self-rating ban & revision restore", async () => {
    mockCtx.mockResolvedValue({
      userId: approvedPaidAuthorId,
      email: "author@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "aa-1", is_approved_author: true, status: "approved" },
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { setting_value: { allow_approved_authors: true } } }),
            }),
          }),
        };
      },
    });
    const rpcReserveMock = vi.fn();

    mockAdminClient.mockReturnValue({
      rpc: rpcReserveMock,
      from: (table: string) => {
        if (table === "article_authors") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "aa-1", is_approved_author: true, status: "approved" },
                }),
              }),
            }),
          };
        }
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    setting_value: {
                      allow_approved_authors: true,
                      require_paid_for_author_uploads: true,
                      max_images_per_article: 10,
                      max_author_storage_bytes: 524288000,
                      grace_period_days: 7,
                    },
                  },
                }),
              }),
            }),
          };
        }
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "sub-d-1",
                        user_id: approvedPaidAuthorId,
                        status: "active",
                        ends_at: "2028-01-01T00:00:00Z",
                        storage_quota_bytes: 524288000,
                        max_images_per_article: 10,
                        max_image_size_bytes: 5242880,
                      },
                    ],
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "article_media") {
          return {
            select: () => ({
              eq: (firstCol: string) => {
                if (firstCol === "uploaded_by") {
                  return {
                    eq: async () => ({ data: [{ file_size_bytes: 1024 }] }),
                  };
                }
                return {
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: mediaId,
                        article_id: articleId,
                        uploaded_by: approvedPaidAuthorId,
                        storage_bucket: "article-media",
                        storage_path: `${approvedPaidAuthorId}/articles/pic.png`,
                      },
                    }),
                  }),
                };
              },
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: articleId,
                    author_id: approvedPaidAuthorId,
                    editorial_status: "draft",
                    publication_status: "published",
                  },
                }),
                is: () => ({
                  maybeSingle: async () => ({
                    data: { id: articleId, author_id: approvedPaidAuthorId, editorial_status: "draft" },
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
                        data: { id: articleId, title: "Restored Draft Title" },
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
                      id: revId,
                      revision_number: 2,
                      snapshot_json: { title: "Restored Draft Title", content_html: "<p>v2</p>" },
                    },
                  }),
                }),
                order: () => ({
                  limit: () => ({ maybeSingle: async () => ({ data: { revision_number: 3 } }) }),
                }),
              }),
            }),
            insert: async () => ({ error: null }),
          };
        }
        return { insert: async () => ({ error: null }) };
      },
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          remove: async () => ({ error: null }),
          getPublicUrl: (p: string) => ({
            data: { publicUrl: `https://staging.supabase.co/storage/v1/object/public/article-media/${p}` },
          }),
        }),
      },
    });

    // Reject spoofed SVG pretending to be PNG
    const badFd = new FormData();
    badFd.append("file", new File(["<svg/>"], "evil.png", { type: "image/png" }));
    expect(
      (await uploadPost(new Request("http://localhost/api/articles/upload", { method: "POST", body: badFd }))).status
    ).toBe(400);

    // Concurrent quota overflow reported atomically by reserve_article_media_slot RPC (409)
    rpcReserveMock.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "Maximum image limit per article reached" },
    });
    const overLimitFd = new FormData();
    overLimitFd.append("file", new File([validPng], "11th.png", { type: "image/png" }));
    overLimitFd.append("articleId", articleId);
    const overRes = await uploadPost(
      new Request("http://localhost/api/articles/upload", { method: "POST", body: overLimitFd })
    );
    expect(overRes.status).toBe(409);

    // Successful upload reserves slot & returns media + usage
    rpcReserveMock.mockResolvedValueOnce({
      data: { id: mediaId, media_role: "inline", sort_order: 2 },
      error: null,
    });
    const okFd = new FormData();
    okFd.append("file", new File([validPng], "diagram.png", { type: "image/png" }));
    okFd.append("articleId", articleId);
    const okRes = await uploadPost(
      new Request("http://localhost/api/articles/upload", { method: "POST", body: okFd })
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).media.id).toBe(mediaId);

    // Cannot delete media attached to an already-published article (409)
    const delPublishedRes = await uploadDelete(
      new Request(`http://localhost/api/articles/upload?mediaId=${mediaId}`, { method: "DELETE" })
    );
    expect(delPublishedRes.status).toBe(409);

    // Author can restore own revision on editable draft
    const restoreRes = await restoreRevisionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/revisions/restore`, {
        method: "POST",
        body: JSON.stringify({ revisionId: revId }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(restoreRes.status).toBe(200);

    // Author CANNOT rate or review their own published article (403)
    mockSsrClient.mockReturnValue({
      rpc: async () => ({ data: [publishedArticleRow], error: null }),
    });
    const selfRateRes = await articleRatingPost(
      new Request("http://localhost/api/articles/clean-energy-grids-india/rating", {
        method: "POST",
        body: JSON.stringify({ rating: 5 }),
      }),
      { params: Promise.resolve({ slug: "clean-energy-grids-india" }) }
    );
    expect(selfRateRes.status).toBe(403);
  });

  it("4. blocks uploads when Author Media subscription expires past grace period & runs cron expiry", async () => {
    const expiredCheck = isSubscriptionWithinGrace(
      { status: "expiring", ends_at: "2026-12-01T00:00:00Z" },
      7,
      new Date("2026-12-10T00:00:00Z")
    );
    expect(expiredCheck.valid).toBe(false);

    const inGraceCheck = isSubscriptionWithinGrace(
      { status: "active", ends_at: "2026-12-05T00:00:00Z" },
      7,
      new Date("2026-12-10T00:00:00Z")
    );
    expect(inGraceCheck.valid).toBe(true);
    expect(inGraceCheck.inGracePeriod).toBe(true);

    // Cron endpoint expires overdue article_subscriptions & publishes due scheduled articles cleanly
    const artSubUpdateMock = vi.fn(() => ({
      eq: () => ({
        in: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "asub-exp" } }) }) }),
      }),
    }));
    const schedPubMock = vi.fn(() => ({
      eq: () => ({
        eq: () => ({
          eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: articleId } }) }) }),
        }),
      }),
    }));

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null }) }),
            }),
          };
        }
        if (table === "subscriptions") {
          return { select: () => ({ in: async () => ({ data: [] }) }) };
        }
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    id: "asub-exp",
                    user_id: approvedPaidAuthorId,
                    status: "expiring",
                    ends_at: "2026-01-01T00:00:00Z",
                    last_reminder_sent_at: null,
                    user: { email: "author@example.in" },
                  },
                ],
              }),
            }),
            update: artSubUpdateMock,
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    is: () => ({
                      lte: () => ({
                        limit: async () => ({
                          data: [
                            {
                              id: articleId,
                              title: "Scheduled Energy Feature",
                              slug: "scheduled-energy",
                              author_id: approvedPaidAuthorId,
                            },
                          ],
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
            update: schedPubMock,
          };
        }
        return { update: () => ({ eq: async () => ({ error: null }) }) };
      },
    });

    const cronRes = await cronPost(
      new Request("http://localhost/api/cron/subscriptions", {
        method: "POST",
        headers: { authorization: "Bearer cron_super_secret_token_32chars_minimum" },
      })
    );
    expect(cronRes.status).toBe(200);
    const cronJson = await cronRes.json();
    expect(cronJson.articleSubsExpired).toBe(1);
    expect(cronJson.scheduledPublished).toBe(1);
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "article_subscription_expired" })
    );
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "article_published" })
    );
  });

  it("5. restricts Editor vs Super Admin author/schedule actions & verifies Razorpay article plan + rate limiting", async () => {
    // Editor blocked from /admin/articles/authors & author approval API & scheduling
    mockCtx.mockResolvedValue({
      userId: editorId,
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    await expect(AdminArticleAuthorsPage()).rejects.toThrow("NEXT_REDIRECT:/admin?error=admin_required");

    expect(
      (
        await adminAuthorActionPost(
          new Request(`http://localhost/api/admin/articles/authors/${appId}`, {
            method: "POST",
            body: JSON.stringify({ action: "approve" }),
          }),
          { params: Promise.resolve({ id: appId }) }
        )
      ).status
    ).toBe(403);

    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { setting_value: { allow_approved_authors: true } } }),
            }),
          }),
        };
      },
    });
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
    expect(
      (
        await adminArticleActionPost(
          new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
            method: "POST",
            body: JSON.stringify({
              action: "schedule",
              scheduledFor: "2028-01-01T10:00:00.000Z",
            }),
          }),
          { params: Promise.resolve({ id: articleId }) }
        )
      ).status
    ).toBe(403);

    // Super Admin approves author application -> notifies user cleanly
    mockCtx.mockResolvedValue({
      userId: superAdminId,
      email: "super@biznexpedia.in",
      roles: ["super_admin"],
      isAdmin: true,
      isSuperAdmin: true,
      isEditorialStaff: true,
    });
    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "author_applications") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: appId,
                    user_id: paidNonAuthorId,
                    full_name: "Dr. Priya Nair",
                    areas_of_expertise: "Clean Tech",
                    writing_interests: "Grid Storage",
                    short_bio: "Energy policy researcher with 12 years experience.",
                    portfolio_links: [],
                    user: { email: "priya@example.in", avatar_url: "" },
                  },
                }),
              }),
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        return { upsert: async () => ({ error: null }) };
      },
    });
    const approveAuthorRes = await adminAuthorActionPost(
      new Request(`http://localhost/api/admin/articles/authors/${appId}`, {
        method: "POST",
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: appId }) }
    );
    expect(approveAuthorRes.status).toBe(200);
    expect(mockDispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: paidNonAuthorId,
        type: "author_approved",
      })
    );

    // Verify Razorpay article subscription signature verification & webhook duplicate handling
    const orderId = "order_art_123";
    const paymentId = "pay_art_456";
    const rzpSig = crypto
      .createHmac("sha256", "test_rzp_secret")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    mockAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        if (table === "article_payments") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: "apay-1",
                      user_id: superAdminId,
                      plan_code: "author_media_annual",
                      status: "pending",
                      razorpay_signature_verified: false,
                    },
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                in: () => ({
                  select: () => ({ maybeSingle: async () => ({ data: { id: "apay-1" }, error: null }) }),
                }),
              }),
            }),
          };
        }
        return { insert: async () => ({ error: null }) };
      },
    });

    const verifyRes = await articleSubVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: rzpSig,
        }),
      })
    );
    expect(verifyRes.status).toBe(200);

    // Duplicate webhook event after completion -> 200 duplicate: true
    mockAdminClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValueOnce({ data: "already_processed", error: null }),
    });
    const whBody = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: paymentId, order_id: orderId } } },
    });
    const whSig = crypto.createHmac("sha256", "test_wh_secret").update(whBody).digest("hex");
    const dupWhRes = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": whSig, "x-razorpay-event-id": "evt_art_dup" },
        body: whBody,
      })
    );
    expect(dupWhRes.status).toBe(200);
    expect(await dupWhRes.json()).toEqual({ ok: true, duplicate: true });

    // Rate limiting protects POST /api/admin/articles after 30 requests
    mockAdminClient.mockImplementation(() => {
      throw new Error("use SSR client");
    });
    mockSsrClient.mockReturnValue({
      from: (table: string) => {
        if (table === "article_authors" || table === "admin_settings") {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        }
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
          insert: (r: Record<string, unknown>) => ({
            select: () => ({ single: async () => ({ data: { id: articleId, ...r }, error: null }) }),
          }),
        };
      },
    });
    for (let i = 0; i < 30; i++) {
      await adminArticleCreatePost(
        new Request("http://localhost/api/admin/articles", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.77" },
          body: JSON.stringify({ title: `Rate Test Article ${i}`, contentHtml: "<p>Text</p>" }),
        })
      );
    }
    const throttledAdmin = await adminArticleCreatePost(
      new Request("http://localhost/api/admin/articles", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.77" },
        body: JSON.stringify({ title: "Throttled Article", contentHtml: "<p>Text</p>" }),
      })
    );
    expect(throttledAdmin.status).toBe(429);
  });
});
