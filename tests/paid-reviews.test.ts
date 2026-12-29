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
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockDispatchNotification: vi.fn().mockResolvedValue(undefined),
  mockLogAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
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

import { POST as articleRatingPost } from "@/app/api/articles/[slug]/rating/route";
import { POST as profileReviewPost } from "@/app/api/profiles/[id]/reviews/route";
import { POST as adminProfileReviewPost } from "@/app/api/admin/profiles/reviews/[reviewId]/route";
import { PublicProfileCard } from "@/components/public/profile-card";
import { ProfileReviewsSection } from "@/components/public/profile-reviews-section";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";

const PROFILE_UUID = "550e8400-e29b-41d4-a716-446655440111";
const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const PAID_USER_UUID = "22222222-2222-4222-8222-222222222222";
const FREE_USER_UUID = "33333333-3333-4333-8333-333333333333";
const STAFF_AUTHOR_UUID = "44444444-4444-4444-8444-444444444444";
const ADMIN_UUID = "99999999-9999-4999-8999-999999999999";
const REVIEW_UUID = "77777777-7777-4777-8777-777777777777";
const ARTICLE_UUID = "88888888-8888-4888-8888-888888888888";
const FUTURE_END = "2028-12-31T00:00:00.000Z";

function makeAccountDb({
  rolesByUser = {},
  subsByUser = {},
  ownerByProfile = {},
  reviewsExisting = null,
}: {
  rolesByUser?: Record<string, string[]>;
  subsByUser?: Record<string, Array<{ status: string; ends_at: string; plan_code: string }>>;
  ownerByProfile?: Record<string, { owner_user_id: string }>;
  reviewsExisting?: { id: string } | null;
}) {
  return {
    from: (table: string) => {
      if (table === "admin_settings") {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        };
      }
      if (table === "user_profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { account_type: "individual" }, error: null }),
            }),
          }),
        };
      }
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: async (_col: string, uid: string) => ({
              data: (rolesByUser[uid] ?? []).map((role) => ({ role })),
              error: null,
            }),
          }),
        };
      }
      if (table === "article_subscriptions") {
        return {
          select: () => ({
            eq: (_col: string, uid: string) => ({
              order: () => ({
                limit: async () => ({ data: subsByUser[uid] ?? [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "subscriptions" || table === "article_authors" || table === "article_media") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
              eq: async () => ({ data: [], error: null }),
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => {
                const hit = ownerByProfile[val];
                return {
                  data: hit
                    ? {
                        id: val,
                        owner_user_id: hit.owner_user_id,
                        display_name: "Demo Member",
                        slug: "demo-member",
                        publication_status: "published",
                        deleted_at: null,
                      }
                    : null,
                  error: null,
                };
              },
              is: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
          }),
        };
      }
      if (table === "articles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { author_id: OWNER_UUID }, error: null }),
            }),
          }),
        };
      }
      if (table === "article_ratings") {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "rat-1", rating: 5 }, error: null }),
            }),
          }),
        };
      }
      if (table === "article_reviews") {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "arev-1", status: "approved" }, error: null }),
            }),
          }),
        };
      }
      if (table === "reviews") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                limit: () => ({ maybeSingle: async () => ({ data: reviewsExisting, error: null }) }),
              }),
            }),
          }),
        };
      }
      return {};
    },
  };
}

describe("Paid-Plan Reviews — Article Fix & Profile Review Feature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 15, retryAfterSeconds: 0 });
  });

  it("recognizes super_admin / editorial staff authors in getUserAccountEntitlement even when options omit flags", async () => {
    const db = makeAccountDb({
      rolesByUser: { [STAFF_AUTHOR_UUID]: ["contributor", "super_admin"] },
    });
    const ent = await getUserAccountEntitlement(STAFF_AUTHOR_UUID, {
      client: db as never,
    });
    expect(ent.isEditorialStaff).toBe(true);
    expect(ent.canPublishArticle).toBe(true);
    expect(ent.canReceivePublicReviews).toBe(true);
  });

  it("allows Paid Plan (Individual Premium) users to rate & review articles while blocking Free viewers on Free articles", async () => {
    mockCreateClient.mockResolvedValue({
      rpc: async () => ({
        data: [{ id: ARTICLE_UUID, slug: "test-upi-article", title: "UPI" }],
        error: null,
      }),
    });

    // 1. Free user reviewing Individual Free article -> 403
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: FREE_USER_UUID,
      email: "free@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateAdminClient.mockReturnValueOnce(makeAccountDb({}));
    const freeRes = await articleRatingPost(
      new Request("http://localhost/api/articles/test-upi-article/rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "Helpful", body: "Clear overview" }),
      }),
      { params: Promise.resolve({ slug: "test-upi-article" }) }
    );
    expect(freeRes.status).toBe(403);

    // 2. Individual Premium user reviewing same article -> 200 Allowed
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: PAID_USER_UUID,
      email: "vaibhav666@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateAdminClient.mockReturnValueOnce(
      makeAccountDb({
        subsByUser: {
          [PAID_USER_UUID]: [
            { status: "active", ends_at: FUTURE_END, plan_code: "individual_premium_annual" },
          ],
        },
      })
    );
    const paidRes = await articleRatingPost(
      new Request("http://localhost/api/articles/test-upi-article/rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "Helpful", body: "Clear insights" }),
      }),
      { params: Promise.resolve({ slug: "test-upi-article" }) }
    );
    expect(paidRes.status).toBe(200);
  });

  it("allows signed-in Free and Paid Plan users (excluding profile owners) to submit profile reviews, with Admin moderation", async () => {
    // 1. Unauthenticated -> 401
    mockGetCurrentUserContext.mockResolvedValueOnce(null);
    const unauthRes = await profileReviewPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "Great", body: "Detailed session" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Free user -> 201 pending moderation & HTML stripped
    const freeInsertedRows: Array<Record<string, unknown>> = [];
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: FREE_USER_UUID,
      email: "free@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateClient.mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "reviews") {
          return {
            insert: (payload: Record<string, unknown>) => {
              freeInsertedRows.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: REVIEW_UUID,
                      ...payload,
                      created_at: "2026-12-27T02:00:00Z",
                      updated_at: "2026-12-27T02:00:00Z",
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        return {};
      },
    });
    mockCreateAdminClient.mockReturnValueOnce(
      makeAccountDb({ ownerByProfile: { [PROFILE_UUID]: { owner_user_id: OWNER_UUID } } })
    );
    const freeRes = await profileReviewPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "<b>Great</b>", body: "Detailed session" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(freeRes.status).toBe(201);
    expect(freeInsertedRows[0]?.status).toBe("pending");
    expect(freeInsertedRows[0]?.title).toBe("Great");

    // 3. Profile owner -> 403
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OWNER_UUID,
      email: "owner@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateClient.mockResolvedValueOnce({});
    mockCreateAdminClient.mockReturnValueOnce(
      makeAccountDb({
        ownerByProfile: { [PROFILE_UUID]: { owner_user_id: OWNER_UUID } },
        subsByUser: {
          [OWNER_UUID]: [{ status: "active", ends_at: FUTURE_END, plan_code: "individual_premium_annual" }],
        },
      })
    );
    const ownerRes = await profileReviewPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "Self", body: "Reviewing self" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(ownerRes.status).toBe(403);

    // 4. Paid user -> 201 pending moderation & HTML stripped
    const insertedRows: Array<Record<string, unknown>> = [];
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: PAID_USER_UUID,
      email: "paid@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateClient.mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "reviews") {
          return {
            insert: (payload: Record<string, unknown>) => {
              insertedRows.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: REVIEW_UUID,
                      ...payload,
                      created_at: "2026-12-27T02:00:00Z",
                      updated_at: "2026-12-27T02:00:00Z",
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        return {};
      },
    });
    mockCreateAdminClient.mockReturnValueOnce(
      makeAccountDb({
        ownerByProfile: { [PROFILE_UUID]: { owner_user_id: OWNER_UUID } },
        subsByUser: {
          [PAID_USER_UUID]: [
            { status: "active", ends_at: FUTURE_END, plan_code: "individual_premium_annual" },
          ],
        },
      })
    );
    const paidRes = await profileReviewPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: 5,
          title: "<b>Excellent</b> Trainer",
          body: "Very practical workshop delivery.",
        }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(paidRes.status).toBe(201);
    expect(insertedRows[0]?.status).toBe("pending");
    expect(insertedRows[0]?.title).toBe("Excellent Trainer");

    // 5. Duplicate paid review from same user -> 409
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: PAID_USER_UUID,
      email: "paid@biznexpedia.com",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
    });
    mockCreateClient.mockResolvedValueOnce({});
    mockCreateAdminClient.mockReturnValueOnce(
      makeAccountDb({
        ownerByProfile: { [PROFILE_UUID]: { owner_user_id: OWNER_UUID } },
        subsByUser: {
          [PAID_USER_UUID]: [
            { status: "active", ends_at: FUTURE_END, plan_code: "individual_premium_annual" },
          ],
        },
        reviewsExisting: { id: REVIEW_UUID },
      })
    );
    const dupRes = await profileReviewPost(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, title: "Again", body: "Duplicate review" }),
      }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(dupRes.status).toBe(409);

    // 6. Admin approves pending review cleanly -> 200 (using real requireAdminApi via createClient)
    mockCreateClient.mockResolvedValueOnce({
      auth: {
        getUser: async () => ({
          data: { user: { id: ADMIN_UUID, email: "admin@biznexpedia.com" } },
          error: null,
        }),
      },
      from: (table: string) => {
        if (table === "user_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: ADMIN_UUID, full_name: "Admin" }, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: async () => ({ data: [{ role: "admin" }], error: null }),
          }),
        };
      },
    });
    const modUpdates: Array<Record<string, unknown>> = [];
    mockCreateAdminClient.mockReturnValueOnce({
      from: (table: string) => {
        if (table === "reviews") {
          return {
            update: (payload: Record<string, unknown>) => {
              modUpdates.push(payload);
              return {
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: { id: REVIEW_UUID, profile_id: PROFILE_UUID, author_user_id: PAID_USER_UUID },
                      error: null,
                    }),
                  }),
                }),
              };
            },
          };
        }
        return {};
      },
    });
    const modRes = await adminProfileReviewPost(
      new Request(`http://localhost/api/admin/profiles/reviews/${REVIEW_UUID}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ reviewId: REVIEW_UUID }) }
    );
    expect(modRes.status).toBe(200);
    expect(modUpdates[0]?.status).toBe("approved");
    expect(modUpdates[0]?.moderated_by).toBe(ADMIN_UUID);
  });

  it("allows Free and Paid authenticated members to submit profile reviews while blocking guests and profile owners", () => {
    const cardHtml = renderToStaticMarkup(
      React.createElement(PublicProfileCard, {
        profile: {
          id: PROFILE_UUID,
          biznex_id: "BNP-IND-2026-001011",
          slug: "demo-profile",
          category_id: "cat-1",
          display_name: "Demo Trainer",
          tagline: "Executive Coach",
          overview: "Helps professionals master communication.",
          primary_industry_or_role: "Trainer",
          city: "Pune",
          state: "Maharashtra",
          country: "India",
          logo_url: "",
          cover_url: "",
          verification_status: "not_requested",
          is_featured: false,
          published_at: "2026-12-27T01:00:00.000Z",
          view_count: 10,
          category: {
            id: "cat-1",
            slug: "individual",
            name: "Individuals",
            singular_name: "Individual",
            icon: "UserCheck",
            id_prefix: "IND",
          },
        },
      })
    );
    expect(cardHtml).toContain("/profiles/demo-profile#reviews");
    expect(cardHtml).toContain("Review");

    const memberHtml = renderToStaticMarkup(
      React.createElement(ProfileReviewsSection, {
        profileId: PROFILE_UUID,
        profileSlug: "demo-profile",
        profileName: "Demo Trainer",
        profileCategoryLabel: "Individual",
        profileRole: "Trainer",
        profileLocation: "Pune, Maharashtra, India",
        profileOverview: "Helps professionals master communication.",
        isAuthenticated: true,
        isOwnProfile: false,
        canSubmitReview: true,
        initialReviews: [
          {
            id: REVIEW_UUID,
            profile_id: PROFILE_UUID,
            rating: 5,
            title: "Outstanding mentor",
            body: "Clear architectural guidance.",
            status: "approved",
            created_at: "2026-12-27T01:00:00.000Z",
            updated_at: "2026-12-27T01:00:00.000Z",
          },
        ],
      })
    );
    expect(memberHtml).toContain("About Demo Trainer");
    expect(memberHtml).toContain("Helps professionals master communication.");
    expect(memberHtml).toContain("Write a Profile Review");
    expect(memberHtml).toContain("Open to all signed-in Free");
    expect(memberHtml).toContain("Submit Profile Review");
    expect(memberHtml).toContain("Outstanding mentor");
    expect(memberHtml).toContain("Verified Member");
    expect(memberHtml).not.toContain("Only active Paid Plan users");

    const ownerHtml = renderToStaticMarkup(
      React.createElement(ProfileReviewsSection, {
        profileId: PROFILE_UUID,
        profileSlug: "demo-profile",
        profileName: "Demo Trainer",
        isAuthenticated: true,
        isOwnProfile: true,
        canSubmitReview: false,
        initialReviews: [],
      })
    );
    expect(ownerHtml).toContain("Profile owners cannot review their own profile");
    expect(ownerHtml).not.toContain("Submit Profile Review");

    const guestHtml = renderToStaticMarkup(
      React.createElement(ProfileReviewsSection, {
        profileId: PROFILE_UUID,
        profileSlug: "demo-profile",
        profileName: "Demo Trainer",
        isAuthenticated: false,
        isOwnProfile: false,
        canSubmitReview: false,
        initialReviews: [],
      })
    );
    expect(guestHtml).toContain("Sign In to Review");
    expect(guestHtml).not.toContain("Only active Paid Plan users");
  });
});
