import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const {
  mockGetCurrentUserContext,
  mockCreateAdminClient,
  mockCreateClient,
  mockCheckRateLimit,
  mockLogAuditEvent,
} = vi.hoisted(() => ({
  mockGetCurrentUserContext: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockLogAuditEvent: vi.fn(),
}));

vi.mock("@/lib/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/rbac")>();
  return {
    ...actual,
    getCurrentUserContext: () => mockGetCurrentUserContext(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/profiles",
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

import { DELETE as profileDeleteHandler } from "@/app/api/profiles/[id]/route";
import { ContributorProfileCard } from "@/components/dashboard/contributor-profile-card";
import { DeleteProfileDialog } from "@/components/dashboard/delete-profile-dialog";
import { PublicProfileView } from "@/components/public/profile-view";
import {
  computeEntitlementFromState,
  getPublicProfileEntitlementStatus,
  isProfileEntitledToPremiumBadge,
} from "@/lib/subscriptions/account-entitlements";
import type { Category, Profile } from "@/types/database";

const PROFILE_UUID = "550e8400-e29b-41d4-a716-446655440000";
const OWNER_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";
const ADMIN_UUID = "99999999-9999-4999-8999-999999999999";

describe("Profile Deletion Security & Single-Source Premium Entitlement Badges", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 14, retryAfterSeconds: 60 });
  });

  it("enforces ownership, moderation holds, storage cleanup, and payment preservation on DELETE /api/profiles/[id]", async () => {
    // 1. Unauthenticated -> 401
    mockGetCurrentUserContext.mockResolvedValueOnce(null);
    const unauthRes = await profileDeleteHandler(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Non-owner contributor -> 403 Forbidden
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OTHER_UUID,
      email: "other@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: null,
    });
    mockCreateAdminClient.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: {
                  id: PROFILE_UUID,
                  biznex_id: "BNP-BIZ-2026-001001",
                  display_name: "Owner Co",
                  owner_user_id: OWNER_UUID,
                  editorial_status: "approved",
                  publication_status: "published",
                  deleted_at: null,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
    const forbiddenRes = await profileDeleteHandler(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // 3. Contributor cannot self-delete suspended profile -> 409 Conflict
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OWNER_UUID,
      email: "owner@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: null,
    });
    mockCreateAdminClient.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: async () => ({
                data: {
                  id: PROFILE_UUID,
                  biznex_id: "BNP-BIZ-2026-001001",
                  display_name: "Suspended Co",
                  owner_user_id: OWNER_UUID,
                  editorial_status: "approved",
                  publication_status: "suspended",
                  deleted_at: null,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
    const suspendedRes = await profileDeleteHandler(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(suspendedRes.status).toBe(409);

    // 4. Owner deletes published profile -> soft-archived, media cleaned, payments/subscriptions/verification docs preserved
    const storageRemovals: Array<{ bucket: string; paths: string[] }> = [];
    const tableDeletes: string[] = [];
    const profileUpdates: Array<Record<string, unknown>> = [];

    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: OWNER_UUID,
      email: "owner@example.in",
      roles: ["contributor"],
      isAdmin: false,
      isSuperAdmin: false,
      isEditorialStaff: false,
      profile: null,
    });

    mockCreateAdminClient.mockReturnValue({
      storage: {
        from: (bucket: string) => ({
          remove: async (paths: string[]) => {
            storageRemovals.push({ bucket, paths });
            return { error: null };
          },
        }),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: PROFILE_UUID,
                      biznex_id: "BNP-BIZ-2026-001001",
                      display_name: "Vidarbha Enterprise",
                      owner_user_id: OWNER_UUID,
                      editorial_status: "approved",
                      publication_status: "published",
                      deleted_at: null,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              profileUpdates.push(payload);
              return {
                eq: () => ({
                  is: () => ({
                    eq: () => ({
                      select: () => ({
                        maybeSingle: async () => ({
                          data: {
                            id: PROFILE_UUID,
                            biznex_id: "BNP-BIZ-2026-001001",
                            display_name: "Vidarbha Enterprise",
                            publication_status: "archived",
                            deleted_at: payload.deleted_at,
                          },
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "profile_media") {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  {
                    id: "m1",
                    storage_bucket: "profile-media",
                    storage_path: `${OWNER_UUID}/${PROFILE_UUID}/logo/a.png`,
                  },
                  {
                    id: "m2",
                    storage_bucket: "verification-documents",
                    storage_path: `${OWNER_UUID}/${PROFILE_UUID}/doc.pdf`,
                  },
                ],
                error: null,
              }),
            }),
            delete: () => ({
              eq: async () => {
                tableDeletes.push("profile_media");
                return { error: null };
              },
            }),
          };
        }
        if (table === "profile_edit_requests") {
          return {
            update: () => ({
              eq: () => ({
                in: async () => ({ error: null }),
              }),
            }),
          };
        }
        if (table === "submission_events") {
          return {
            insert: async () => ({ error: null }),
          };
        }
        tableDeletes.push(`UNEXPECTED:${table}`);
        return {};
      },
    });

    const okRes = await profileDeleteHandler(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.ok).toBe(true);
    expect(profileUpdates[0]?.publication_status).toBe("archived");
    expect(typeof profileUpdates[0]?.deleted_at).toBe("string");
    // Only profile-media removed from storage; verification-documents and financial tables untouched
    expect(storageRemovals).toEqual([
      {
        bucket: "profile-media",
        paths: [`${OWNER_UUID}/${PROFILE_UUID}/logo/a.png`],
      },
    ]);
    expect(tableDeletes).toEqual(["profile_media"]);
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contributor.profile.deleted",
        entityId: PROFILE_UUID,
      })
    );

    // 5. Admin retains permission to archive suspended profile
    mockGetCurrentUserContext.mockResolvedValueOnce({
      userId: ADMIN_UUID,
      email: "admin@biznexpedia.com",
      roles: ["super_admin"],
      isAdmin: true,
      isSuperAdmin: true,
      isEditorialStaff: true,
      profile: null,
    });
    mockCreateAdminClient.mockReturnValueOnce({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: PROFILE_UUID,
                      biznex_id: "BNP-BIZ-2026-001001",
                      display_name: "Suspended Co",
                      owner_user_id: OWNER_UUID,
                      editorial_status: "approved",
                      publication_status: "suspended",
                      deleted_at: null,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: () => ({
              eq: () => ({
                is: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: PROFILE_UUID,
                        biznex_id: "BNP-BIZ-2026-001001",
                        display_name: "Suspended Co",
                        publication_status: "archived",
                        deleted_at: "2026-12-22T00:00:00Z",
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "profile_media") {
          return {
            select: () => ({ eq: async () => ({ data: [], error: null }) }),
            delete: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        if (table === "profile_edit_requests") {
          return { update: () => ({ eq: () => ({ in: async () => ({ error: null }) }) }) };
        }
        return { insert: async () => ({ error: null }) };
      },
    });
    const adminRes = await profileDeleteHandler(
      new Request(`http://localhost/api/profiles/${PROFILE_UUID}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: PROFILE_UUID }) }
    );
    expect(adminRes.status).toBe(200);
  });

  it("evaluates all 8 subscription scenarios consistently and never trusts stale profile flags", async () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const future = "2027-12-22T12:00:00Z";
    const past = "2026-01-01T12:00:00Z";

    // 1. Active Premium subscription (Razorpay verified payment)
    const razorpayActive = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "business",
      articleSubscriptions: [
        {
          status: "active",
          payment_id: "pay-rzp-1",
          ends_at: future,
          starts_at: "2026-12-22T00:00:00Z",
        },
      ],
      now,
    });
    expect(razorpayActive.isPremiumActive).toBe(true);
    expect(razorpayActive.grantSource).toBe("razorpay");

    // 2. Approved complimentary Premium grant (manual_admin)
    const complimentaryGrant = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "individual",
      articleSubscriptions: [
        {
          status: "active",
          payment_id: null,
          grant_source: "manual_admin",
          ends_at: future,
          starts_at: "2026-12-22T00:00:00Z",
        },
      ],
      now,
    });
    expect(complimentaryGrant.isPremiumActive).toBe(true);
    expect(complimentaryGrant.grantSource).toBe("manual_admin");

    // 3. No subscription -> Free / Standard (even if profile.subscription_status says "active")
    const noSub = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "individual",
      articleSubscriptions: [],
      legacySubscriptions: [],
      now,
    });
    expect(noSub.isPremiumActive).toBe(false);
    expect(noSub.subscriptionStatus).toBe("free");
    expect(
      isProfileEntitledToPremiumBadge({
        accountIsPremiumActive: noSub.isPremiumActive,
        profileSubscriptions: [],
        now,
      })
    ).toBe(false);

    // 4. Expired subscription -> Free / Standard
    const expiredSub = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "business",
      articleSubscriptions: [{ status: "active", ends_at: past }],
      now,
    });
    expect(expiredSub.isPremiumActive).toBe(false);
    expect(expiredSub.subscriptionStatus).toBe("expired");

    // 5. Revoked complimentary grant (status: cancelled) -> Free / Standard
    const revokedSub = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "individual",
      articleSubscriptions: [
        {
          status: "cancelled",
          grant_source: "manual_admin",
          ends_at: future,
        },
      ],
      now,
    });
    expect(revokedSub.isPremiumActive).toBe(false);
    expect(revokedSub.subscriptionStatus).toBe("cancelled");

    // 6. Expiring (auto-renew off / grace window active) within paid period -> active until ends_at
    const expiringInPeriod = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "business",
      articleSubscriptions: [{ status: "expiring", ends_at: future }],
      now,
    });
    expect(expiringInPeriod.isPremiumActive).toBe(true);
    expect(expiringInPeriod.subscriptionStatus).toBe("expiring");

    // 7. Cancelled & expired -> Free / Standard
    const cancelledExpired = computeEntitlementFromState({
      userId: OWNER_UUID,
      accountType: "business",
      articleSubscriptions: [{ status: "cancelled", ends_at: past }],
      now,
    });
    expect(cancelledExpired.isPremiumActive).toBe(false);

    // 8. Public profile entitlement check agrees when admin client sees revoked vs active subscription
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "subscriptions") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: [{ status: "cancelled", ends_at: future }],
                  error: null,
                }),
              }),
            }),
          }),
        };
      },
    });
    const publicRevoked = await getPublicProfileEntitlementStatus({
      profileId: PROFILE_UUID,
      categorySlug: "individual",
      ownerUserId: OWNER_UUID,
    });
    expect(publicRevoked.isPremiumActive).toBe(false);
    expect(publicRevoked.canDisplayPremiumContact).toBe(false);
  });

  it("renders Delete Profile button and accurate Premium vs Free/Standard badges on card and profile views", () => {
    // Card with stale profile.subscription_status="active" BUT isAccountPremium=false MUST show Free / Standard!
    const staleCardHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        profile: {
          id: PROFILE_UUID,
          slug: "stale-flag-co",
          biznex_id: "BNP-BIZ-2026-009999",
          display_name: "Stale Flag Co",
          tagline: "Testing entitlement guard",
          primary_industry_or_role: "Technology",
          city: "Pune",
          state: "Maharashtra",
          country: "India",
          logo_url: "",
          cover_url: "",
          editorial_status: "approved",
          publication_status: "published",
          payment_status: "paid",
          verification_status: "verified",
          subscription_status: "active", // stale DB column!
          updated_at: "2026-12-22T00:00:00Z",
          category: { singular_name: "Business", slug: "business" },
        },
        latestEditReq: null,
        isAccountPremium: false, // Centralized entitlement says FALSE!
      })
    );
    expect(staleCardHtml).toContain("Free / Standard");
    expect(staleCardHtml).not.toContain(">Premium<");
    expect(staleCardHtml).toContain("Delete Profile");

    // Card with isAccountPremium=true MUST show Premium
    const activeCardHtml = renderToStaticMarkup(
      React.createElement(ContributorProfileCard, {
        profile: {
          id: PROFILE_UUID,
          slug: "active-co",
          biznex_id: "BNP-BIZ-2026-009998",
          display_name: "Active Co",
          tagline: "Active Premium subscription",
          primary_industry_or_role: "Technology",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
          logo_url: "",
          cover_url: "",
          editorial_status: "draft",
          publication_status: "unpublished",
          payment_status: "not_required",
          verification_status: "not_requested",
          subscription_status: "not_applicable",
          updated_at: "2026-12-22T00:00:00Z",
          category: { singular_name: "Business", slug: "business" },
        },
        latestEditReq: null,
        isAccountPremium: true,
      })
    );
    expect(activeCardHtml).toContain("Premium");
    expect(activeCardHtml).toContain("Delete Profile");

    // PublicProfileView shows matching Plan Tier badge
    const mockCategory: Category = {
      id: "cat-1",
      slug: "business",
      name: "Businesses",
      singular_name: "Business",
      description: "",
      icon: "Building2",
      id_prefix: "BIZ",
      is_paid_required: true,
      default_plan_amount_paise: 49900,
      validity_days: 365,
      sort_order: 2,
      is_active: true,
    };
    const mockProfile: Profile = {
      id: PROFILE_UUID,
      biznex_id: "BNP-BIZ-2026-009998",
      slug: "active-co",
      owner_user_id: OWNER_UUID,
      category_id: "cat-1",
      display_name: "Active Co",
      tagline: "",
      overview: "Overview",
      description: "",
      primary_industry_or_role: "Technology",
      established_year: 2022,
      address_line1: "",
      address_line2: "",
      city: "Mumbai",
      district: "Mumbai",
      state: "Maharashtra",
      pin_code: "",
      country: "India",
      public_email: "",
      public_phone_country_code: "+91",
      public_phone: "",
      website_url: "",
      social_links: {},
      logo_url: "",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "paid",
      verification_status: "not_requested",
      subscription_status: "active",
      is_featured: false,
      featured_rank: null,
      published_at: "2026-12-20T00:00:00Z",
      published_by: ADMIN_UUID,
      rejected_reason: null,
      suspended_reason: null,
      view_count: 10,
      contact_click_count: 2,
      seo_title: "",
      seo_description: "",
      deleted_at: null,
      created_at: "2026-12-20T00:00:00Z",
      updated_at: "2026-12-22T00:00:00Z",
    };

    const publicPremiumHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: mockProfile,
        category: mockCategory,
        fieldValues: [],
        sections: [],
        media: [],
        isPremiumActive: true,
        canDisplayPremiumContact: true,
      })
    );
    expect(publicPremiumHtml).toContain("Plan Tier");
    expect(publicPremiumHtml).toContain(">Premium<");

    const publicFreeHtml = renderToStaticMarkup(
      React.createElement(PublicProfileView, {
        profile: mockProfile,
        category: mockCategory,
        fieldValues: [],
        sections: [],
        media: [],
        isPremiumActive: false,
        canDisplayPremiumContact: false,
      })
    );
    expect(publicFreeHtml).toContain("Free / Standard");

    // Suspended profile renders disabled Delete Profile button
    const suspendedBtnHtml = renderToStaticMarkup(
      React.createElement(DeleteProfileDialog, {
        profileId: PROFILE_UUID,
        displayName: "Suspended Co",
        biznexId: "BNP-BIZ-2026-009998",
        editorialStatus: "approved",
        publicationStatus: "suspended",
      })
    );
    expect(suspendedBtnHtml).toContain("disabled");
  });
});
