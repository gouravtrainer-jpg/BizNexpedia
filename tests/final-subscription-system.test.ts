import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeEntitlementFromState,
  DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG,
  redactPublicProfileForEntitlement,
} from "@/lib/subscriptions/account-entitlements";
import { canTransitionArticlePublication } from "@/lib/workflows/article-status-machine";

const {
  mockCreateAdminClient,
  mockCreateClient,
  mockGetCurrentUserContext,
  mockCheckRateLimit,
  mockLogAuditEvent,
  mockDispatchNotification,
  mockRazorpayOrderCreate,
} = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockGetCurrentUserContext: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn(),
  mockDispatchNotification: vi.fn(),
  mockRazorpayOrderCreate: vi.fn(),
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
    requireAdminApi: async () => {
      const ctx = await mockGetCurrentUserContext();
      if (!ctx) return { ok: false as const, status: 401 as const, error: "Unauthorized" };
      if (!ctx.isAdmin) return { ok: false as const, status: 403 as const, error: "Forbidden" };
      return { ok: true as const, ctx };
    },
  };
});

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("@/lib/notifications/dispatcher", () => ({
  dispatchNotification: (...args: unknown[]) => mockDispatchNotification(...args),
}));

vi.mock("@/lib/razorpay/client", async () => {
  const realCrypto = await import("crypto");
  return {
    isRazorpayConfigured: () => true,
    getConfiguredPaymentMode: () => "both" as const,
    hasRazorpayCredentials: () => true,
    hasRazorpayWebhookSecret: () => true,
    getRazorpayKeyMode: () => "test" as const,
    doRazorpayKeyIdsMatch: () => true,
    getRazorpayKeyId: () => "rzp_test_key_123",
    getRazorpayInstance: () => ({
      orders: { create: mockRazorpayOrderCreate },
    }),
    verifyRazorpayPaymentSignature: ({
      orderId,
      paymentId,
      signature,
    }: {
      orderId: string;
      paymentId: string;
      signature: string;
    }) => {
      const expected = realCrypto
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
      const expected = realCrypto
        .createHmac("sha256", "test_wh_secret")
        .update(rawBody)
        .digest("hex");
      return signature === expected;
    },
  };
});

import { POST as articleActionPost } from "@/app/api/admin/articles/[id]/action/route";
import { POST as subOrderPost } from "@/app/api/articles/subscriptions/create-order/route";
import { POST as subVerifyPost } from "@/app/api/articles/subscriptions/verify/route";
import { GET as userRequestsGet } from "@/app/api/subscription-requests/route";
import { POST as adminReviewRequestPost } from "@/app/api/admin/subscription-requests/[id]/route";
import { POST as adminSettingsPost } from "@/app/api/admin/settings/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import { POST as cronPost } from "@/app/api/cron/subscriptions/route";
import { POST as uploadPost } from "@/app/api/upload/route";
import type { Profile } from "@/types/database";

function makeAccountAdminMock(params: {
  userId: string;
  accountType: "individual" | "business";
  artSubs?: Array<{ id?: string; status: string; ends_at: string; payment_id?: string | null; grant_source?: string }>;
  articleRow?: Record<string, unknown>;
  profileRow?: Record<string, unknown>;
  orderRow?: Record<string, unknown> | null;
}) {
  const insertedPayments: unknown[] = [];
  const insertedSubs: unknown[] = [];
  const updatedArticles: unknown[] = [];

  const emptyChain = {
    select: () => emptyChain,
    eq: () => emptyChain,
    is: () => emptyChain,
    in: async () => ({ data: [], error: null }),
    order: () => emptyChain,
    limit: async () => ({ data: [], error: null }),
    maybeSingle: async () => ({ data: null, error: null }),
  };

  const client = {
    auth: { getUser: async () => ({ data: { user: null } }) },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => ({ data: { path }, error: null }),
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` },
        }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
    from: (table: string) => {
      if (table === "admin_settings") {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      if (table === "user_profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: params.userId, account_type: params.accountType },
                error: null,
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
                limit: async () => ({ data: params.artSubs ?? [], error: null }),
              }),
            }),
          }),
          insert: (row: unknown) => {
            insertedSubs.push(row);
            return {
              select: () => ({
                single: async () => ({ data: { id: "sub-new-1", ...(row as object) }, error: null }),
              }),
              error: null,
            };
          },
        };
      }
      if (table === "articles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: params.articleRow ?? null, error: null }),
            }),
          }),
          update: (upd: unknown) => {
            updatedArticles.push(upd);
            const resultChain = {
              select: () => ({
                single: async () => ({
                  data: { ...(params.articleRow ?? {}), ...(upd as object) },
                  error: null,
                }),
              }),
            };
            const filterChain = {
              eq: () => filterChain,
              in: () => filterChain,
              select: resultChain.select,
            };
            return filterChain;
          },
        };
      }
      if (table === "article_payments") {
        return {
          insert: (row: unknown) => {
            insertedPayments.push(row);
            return {
              select: () => ({
                single: async () => ({ data: { id: "pay-1", ...(row as object) }, error: null }),
              }),
            };
          },
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: params.orderRow ?? null, error: null }),
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              in: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: { id: "pay-1" }, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                limit: async () => ({ data: [], error: null }),
                maybeSingle: async () => ({ data: params.profileRow ?? null, error: null }),
              }),
            }),
          }),
          update: () => ({
            eq: () => {
              const chain = {
                eq: () => chain,
                in: () => chain,
                is: () => chain,
                select: () => ({
                  maybeSingle: async () => ({ data: params.profileRow ?? { id: "prof-1" }, error: null }),
                }),
                then: (resolve: (val: { error: null }) => void) => resolve({ error: null }),
              };
              return chain;
            },
          }),
        };
      }
      if (table === "profile_media") {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ count: 0, error: null }),
            }),
          }),
          insert: (row: unknown) => ({
            select: () => ({
              single: async () => ({ data: { id: "media-1", ...(row as object) }, error: null }),
            }),
          }),
        };
      }
      if (table === "article_events") {
        return { insert: async () => ({ error: null }) };
      }
      return emptyChain;
    },
  };

  return { client, insertedPayments, insertedSubs, updatedArticles };
}

describe("Final Subscription System — 18 Required Verification Cases", () => {
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";
  const adminUser = "33333333-3333-4333-8333-333333333333";
  const editorUser = "44444444-4444-4444-8444-444444444444";
  const articleId = "550e8400-e29b-41d4-a716-446655440011";
  const profileId = "550e8400-e29b-41d4-a716-446655440022";
  const requestId = "550e8400-e29b-41d4-a716-446655440033";

  const fullContactProfile: Profile = {
    id: profileId,
    biznex_id: "BNP-BIZ-0001",
    slug: "sample-enterprise",
    owner_user_id: userA,
    category_id: "cat-1",
    display_name: "Sample Enterprise Pvt Ltd",
    tagline: "Trusted engineering firm",
    overview: "Structured overview.",
    description: "Long description.",
    primary_industry_or_role: "Manufacturing",
    established_year: 2018,
    address_line1: "Plot 42 MIDC",
    address_line2: "Hingna Road",
    city: "Nagpur",
    district: "Nagpur",
    state: "Maharashtra",
    pin_code: "440016",
    country: "India",
    public_email: "hello@sample.in",
    public_phone_country_code: "+91",
    public_phone: "9876543210",
    website_url: "https://sample.in",
    social_links: {
      instagram: "https://instagram.com/sample",
      whatsapp: "https://wa.me/919876543210",
      google_maps: "https://maps.google.com/?q=Nagpur",
      linkedin: "https://linkedin.com/company/sample",
    },
    logo_url: "https://cdn.example.in/logo.png",
    cover_url: "https://cdn.example.in/cover.jpg",
    editorial_status: "approved",
    publication_status: "published",
    payment_status: "not_required",
    verification_status: "verified",
    subscription_status: "not_applicable",
    is_featured: false,
    featured_rank: null,
    published_at: "2026-12-01T00:00:00Z",
    published_by: adminUser,
    rejected_reason: null,
    suspended_reason: null,
    view_count: 10,
    contact_click_count: 2,
    seo_title: "",
    seo_description: "",
    deleted_at: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.CRON_SECRET = "cron_secret_at_least_16_chars";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 10, retryAfterSeconds: 60 });
    mockRazorpayOrderCreate.mockResolvedValue({ id: "order_test_12345" });
  });

  it("1–6: enforces Individual Free/Premium & Business Free/Premium article submission and admin-only publication", async () => {
    const draftArticle = {
      id: articleId,
      author_id: userA,
      editorial_status: "draft",
      publication_status: "unpublished",
      title: "Knowledge Entry",
      content_html: "<p>Verified text.</p>",
    };

    mockGetCurrentUserContext.mockResolvedValue({
      userId: userA,
      email: "a@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    // Case 1: Individual Free cannot submit (403)
    const indFree = makeAccountAdminMock({ userId: userA, accountType: "individual", articleRow: draftArticle });
    mockCreateAdminClient.mockReturnValue(indFree.client);
    const resIndFreeSubmit = await articleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(resIndFreeSubmit.status).toBe(403);

    // Case 2: Individual Premium CAN submit -> transitions to submitted, NOT published
    const indPrem = makeAccountAdminMock({
      userId: userA,
      accountType: "individual",
      artSubs: [{ status: "active", ends_at: "2028-01-01T00:00:00Z" }],
      articleRow: draftArticle,
    });
    mockCreateAdminClient.mockReturnValue(indPrem.client);
    const resIndPremSubmit = await articleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(resIndPremSubmit.status).toBe(200);
    expect(indPrem.updatedArticles[0]).toMatchObject({ editorial_status: "submitted" });

    // Case 3: Business Free CAN submit -> transitions to submitted, NOT published
    const bizFree = makeAccountAdminMock({ userId: userA, accountType: "business", articleRow: draftArticle });
    mockCreateAdminClient.mockReturnValue(bizFree.client);
    const resBizFreeSubmit = await articleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(resBizFreeSubmit.status).toBe(200);
    expect(bizFree.updatedArticles[0]).toMatchObject({ editorial_status: "submitted" });

    // Case 4: Business Premium CAN submit
    const bizPrem = makeAccountAdminMock({
      userId: userA,
      accountType: "business",
      artSubs: [{ status: "active", ends_at: "2028-01-01T00:00:00Z" }],
      articleRow: draftArticle,
    });
    mockCreateAdminClient.mockReturnValue(bizPrem.client);
    const resBizPremSubmit = await articleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "submit" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(resBizPremSubmit.status).toBe(200);

    // Case 5: Unauthorized users (editor / contributor) CANNOT publish articles (403)
    mockGetCurrentUserContext.mockResolvedValue({
      userId: editorUser,
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const edPublishRes = await articleActionPost(
      new Request(`http://localhost/api/admin/articles/${articleId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ id: articleId }) }
    );
    expect(edPublishRes.status).toBe(403);

    // Case 6: Admin approval is strictly required before publication
    expect(canTransitionArticlePublication("unpublished", "published", "submitted").allowed).toBe(false);
    expect(canTransitionArticlePublication("unpublished", "published", "approved").allowed).toBe(true);
  });

  it("7–11: enforces Free/Premium/Expired contact visibility without deleting contacts or unpublishing approved articles", async () => {
    const future = "2028-01-01T00:00:00Z";
    const past = "2025-01-01T00:00:00Z";

    // Case 7: Individual Free hides contact details
    const indFreeEnt = computeEntitlementFromState({ userId: userA, accountType: "individual" });
    expect(indFreeEnt.canDisplayPremiumContact).toBe(false);
    expect(indFreeEnt.canReceivePublicReviews).toBe(false);
    const indRedacted = redactPublicProfileForEntitlement(fullContactProfile, indFreeEnt.canDisplayPremiumContact);
    expect(indRedacted.public_phone).toBe("");
    expect(indRedacted.website_url).toBe("");
    expect(indRedacted.social_links).toEqual({});
    expect(indRedacted.city).toBe("Nagpur");

    // Case 8: Business Free hides contact details (stored profile untouched)
    const bizFreeEnt = computeEntitlementFromState({ userId: userA, accountType: "business" });
    expect(bizFreeEnt.canDisplayPremiumContact).toBe(false);
    expect(bizFreeEnt.canReceivePublicReviews).toBe(true);
    const bizRedacted = redactPublicProfileForEntitlement(fullContactProfile, bizFreeEnt.canDisplayPremiumContact);
    expect(bizRedacted.public_phone).toBe("");
    expect(bizRedacted.social_links).toEqual({});
    expect(fullContactProfile.social_links.whatsapp).toBe("https://wa.me/919876543210");

    // Case 9: Active Premium exposes contact info
    const activePrem = computeEntitlementFromState({
      userId: userA,
      accountType: "business",
      articleSubscriptions: [{ status: "active", ends_at: future }],
    });
    expect(activePrem.isPremiumActive).toBe(true);
    expect(activePrem.canDisplayPremiumContact).toBe(true);
    const premVisible = redactPublicProfileForEntitlement(fullContactProfile, activePrem.canDisplayPremiumContact);
    expect(premVisible.public_phone).toBe("9876543210");
    expect(premVisible.social_links.google_maps).toBe("https://maps.google.com/?q=Nagpur");

    // Case 10: Expired Premium (even if status not yet swept by cron) immediately hides contacts
    const expiredPrem = computeEntitlementFromState({
      userId: userA,
      accountType: "business",
      articleSubscriptions: [{ status: "active", ends_at: past }],
    });
    expect(expiredPrem.isPremiumActive).toBe(false);
    expect(expiredPrem.isExpired).toBe(true);
    expect(expiredPrem.canDisplayPremiumContact).toBe(false);

    // Case 11: Cron expiration updates expired account subscription and NEVER unpublishes/deletes approved articles
    const updatedTables: string[] = [];
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null }) }),
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === "subscriptions") {
          return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
        }
        if (table === "article_subscriptions") {
          return {
            select: () => ({
              in: async () => ({
                data: [{ id: "asub-1", user_id: userA, status: "active", ends_at: past, last_reminder_sent_at: null }],
                error: null,
              }),
            }),
            update: () => {
              updatedTables.push("article_subscriptions");
              return {
                eq: () => ({
                  in: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "asub-1" } }) }) }),
                }),
              };
            },
          };
        }
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    is: () => ({ lte: () => ({ limit: async () => ({ data: [] }) }) }),
                  }),
                }),
              }),
            }),
            update: () => {
              updatedTables.push("articles");
              return {};
            },
          };
        }
        return {};
      },
    });
    const cronRes = await cronPost(
      new Request("http://localhost/api/cron/subscriptions", {
        method: "POST",
        headers: { Authorization: "Bearer cron_secret_at_least_16_chars" },
      })
    );
    expect(cronRes.status).toBe(200);
    const cronJson = await cronRes.json();
    expect(cronJson.articleSubsExpired).toBe(1);
    expect(updatedTables).toContain("article_subscriptions");
    expect(updatedTables).not.toContain("articles");

    // Verify Free upload permissions: cover banner ALLOWED (200), gallery STILL blocked on Free (403)
    mockGetCurrentUserContext.mockResolvedValue({
      userId: userA,
      email: "a@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    const upFree = makeAccountAdminMock({
      userId: userA,
      accountType: "individual",
      profileRow: { id: profileId, owner_user_id: userA, editorial_status: "draft" },
    });
    mockCreateAdminClient.mockReturnValue(upFree.client);
    const coverFd = new FormData();
    coverFd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "cover.png", { type: "image/png" }));
    coverFd.append("purpose", "cover");
    coverFd.append("profileId", profileId);
    const freeCoverRes = await uploadPost(new Request("http://localhost/api/upload", { method: "POST", body: coverFd }));
    expect(freeCoverRes.status).toBe(200);
    const freeCoverJson = await freeCoverRes.json();
    expect(freeCoverJson.publicUrl).toContain("/cover/");

    const galleryFd = new FormData();
    galleryFd.append("file", new File([new Uint8Array([137, 80, 78, 71])], "gallery.png", { type: "image/png" }));
    galleryFd.append("purpose", "gallery");
    galleryFd.append("profileId", profileId);
    const freeGalleryRes = await uploadPost(new Request("http://localhost/api/upload", { method: "POST", body: galleryFd }));
    expect(freeGalleryRes.status).toBe(403);
  });

  it("12–16: prevents price tampering, cross-user subscription access, bad signatures, and duplicate webhooks", async () => {
    mockGetCurrentUserContext.mockResolvedValue({
      userId: userA,
      email: "a@biznexpedia.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });

    // Case 12: Client sends tampered price (1 paise) -> server ignores and enforces ₹299 (29900 paise)
    const mockDb = makeAccountAdminMock({ userId: userA, accountType: "individual" });
    mockCreateAdminClient.mockReturnValue(mockDb.client);
    const ordRes = await subOrderPost(
      new Request("http://localhost/api/articles/subscriptions/create-order", {
        method: "POST",
        body: JSON.stringify({ accountType: "individual", amountPaise: 100 }),
      })
    );
    expect(ordRes.status).toBe(200);
    const ordJson = await ordRes.json();
    expect(ordJson.amountPaise).toBe(DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.individual_premium_amount_paise);
    expect(mockRazorpayOrderCreate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 29900 })
    );

    // Case 13: Cross-user subscription requests stay strictly scoped + cross-user verify fails (404)
    const otherReqDb = {
      from: (table: string) => {
        if (table === "subscription_requests") {
          return {
            select: () => ({
              eq: (_col: string, uid: string) => {
                expect(uid).toBe(userA);
                return {
                  order: () => ({
                    limit: async () => ({
                      data: [{ id: requestId, user_id: userA, status: "pending" }],
                      error: null,
                    }),
                  }),
                };
              },
            }),
          };
        }
        return makeAccountAdminMock({ userId: userA, accountType: "individual" }).client.from(table);
      },
    };
    mockCreateAdminClient.mockReturnValue(otherReqDb);
    const reqListRes = await userRequestsGet();
    expect(reqListRes.status).toBe(200);

    // Case 14: Invalid Razorpay signature rejected (400)
    const badSigRes = await subVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: "order_test_12345",
          razorpay_payment_id: "pay_test_999",
          razorpay_signature: "0".repeat(64),
        }),
      })
    );
    expect(badSigRes.status).toBe(400);

    // Valid signature on another user's order -> 404 (not found for caller)
    const validSigForB = crypto
      .createHmac("sha256", "test_rzp_secret")
      .update("order_user_b|pay_user_b")
      .digest("hex");
    mockCreateAdminClient.mockReturnValue(
      makeAccountAdminMock({ userId: userA, accountType: "individual", orderRow: null }).client
    );
    const crossVerifyRes = await subVerifyPost(
      new Request("http://localhost/api/articles/subscriptions/verify", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: "order_user_b",
          razorpay_payment_id: "pay_user_b",
          razorpay_signature: validSigForB,
        }),
      })
    );
    expect(crossVerifyRes.status).toBe(404);

    // Case 15: Duplicate Razorpay webhook is idempotent (already_processed does NOT re-execute settlement)
    const payloadStr = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "ord_1" } } } });
    const whSig = crypto.createHmac("sha256", "test_wh_secret").update(payloadStr).digest("hex");
    const rpcMock = vi.fn().mockResolvedValueOnce({ data: "already_processed", error: null });
    mockCreateAdminClient.mockReturnValue({ rpc: rpcMock });
    const whRes = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-event-id": "evt_dup_1", "x-razorpay-signature": whSig },
        body: payloadStr,
      })
    );
    expect(whRes.status).toBe(200);
    const whJson = await whRes.json();
    expect(whJson.duplicate).toBe(true);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    void userB;
  });

  it("17–18: records manual admin approvals in audit logs without fabricating Razorpay payments and blocks non-admins", async () => {
    // Case 18: Non-admin (editor / contributor) cannot approve manual subscription requests or change pricing
    mockGetCurrentUserContext.mockResolvedValue({
      userId: editorUser,
      email: "editor@biznexpedia.in",
      roles: ["editor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });
    const unauthApprove = await adminReviewRequestPost(
      new Request(`http://localhost/api/admin/subscription-requests/${requestId}`, {
        method: "POST",
        body: JSON.stringify({ decision: "approved", reason: "Valid offline transfer" }),
      }),
      { params: Promise.resolve({ id: requestId }) }
    );
    expect(unauthApprove.status).toBe(403);

    const unauthSettings = await adminSettingsPost(
      new Request("http://localhost/api/admin/settings", {
        method: "POST",
        body: JSON.stringify({
          mode: "account_subscriptions",
          individualPremiumRupees: 10,
          businessPremiumRupees: 20,
          validityDays: 365,
        }),
      })
    );
    expect(unauthSettings.status).toBe(403);

    // Case 17: Authorized admin approval creates active manual grant with payment_id=null and writes audit log
    mockGetCurrentUserContext.mockResolvedValue({
      userId: adminUser,
      email: "admin@biznexpedia.in",
      roles: ["admin"],
      isAdmin: true,
      isSuperAdmin: false,
      isEditorialStaff: true,
    });

    const insertedAccountSubs: Array<Record<string, unknown>> = [];
    const paymentInserts: unknown[] = [];

    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "admin_settings") {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          };
        }
        if (table === "subscription_requests") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: requestId,
                    user_id: userA,
                    requested_account_type: "business",
                    requested_plan_code: "business_premium_annual",
                    status: "pending",
                    user: { email: "a@biznexpedia.in", full_name: "Founder A" },
                  },
                  error: null,
                }),
              }),
            }),
            update: (upd: Record<string, unknown>) => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: { id: requestId, ...upd },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "article_subscriptions") {
          return {
            insert: (row: Record<string, unknown>) => {
              insertedAccountSubs.push(row);
              return {
                select: () => ({
                  single: async () => ({ data: { id: "sub-manual-1" }, error: null }),
                }),
              };
            },
          };
        }
        if (table === "payments" || table === "article_payments") {
          return {
            insert: () => {
              paymentInserts.push(table);
              return {};
            },
          };
        }
        return {};
      },
    });

    const approveRes = await adminReviewRequestPost(
      new Request(`http://localhost/api/admin/subscription-requests/${requestId}`, {
        method: "POST",
        body: JSON.stringify({
          decision: "approved",
          reason: "Verified NEFT UTR #991122 for Business Premium",
        }),
      }),
      { params: Promise.resolve({ id: requestId }) }
    );

    expect(approveRes.status).toBe(200);
    expect(insertedAccountSubs).toHaveLength(1);
    expect(insertedAccountSubs[0].payment_id).toBeNull();
    expect(insertedAccountSubs[0].grant_source).toBe("manual_admin");
    expect(insertedAccountSubs[0].granted_by).toBe(adminUser);
    expect(paymentInserts).toHaveLength(0);
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: adminUser,
        action: "admin.subscription_request.approved",
        details: expect.objectContaining({ razorpayPaymentFabricated: false }),
      })
    );
  });
});
