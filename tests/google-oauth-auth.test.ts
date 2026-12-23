import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const {
  mockCreateClient,
  mockCreateAdminClient,
  mockCheckRateLimit,
  mockServerClientFactory,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockServerClientFactory: vi.fn(),
}));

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

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => mockServerClientFactory(...args),
  createBrowserClient: () => ({}),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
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

import { GET as callbackGet } from "@/app/auth/callback/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as signoutPost } from "@/app/api/auth/signout/route";
import { middleware } from "@/middleware";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import {
  buildGoogleOAuthRedirectUrl,
  getAuthErrorDisplayMessage,
  mapClientOAuthErrorMessage,
  mapOAuthCallbackErrorKey,
  resolvePostAuthRedirectPath,
} from "@/lib/auth/oauth";
import {
  GoogleOAuthButton,
  OrContinueWithDivider,
} from "@/components/auth/google-oauth-button";

describe("Google OAuth Sign-In/Sign-Up, Callback, Profile Init, RBAC Redirects & Security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 29, retryAfterSeconds: 60 });
  });

  it("builds production-safe OAuth redirect URLs and maps OAuth errors cleanly", () => {
    expect(buildGoogleOAuthRedirectUrl({ next: "/dashboard" })).toBe(
      "https://biznexpedia.com/auth/callback?next=%2Fdashboard"
    );
    expect(
      buildGoogleOAuthRedirectUrl({
        next: "//evil.com",
        runtimeOrigin: "https://biznexpedia.com",
      })
    ).toBe("https://biznexpedia.com/auth/callback?next=%2Fdashboard");

    expect(mapOAuthCallbackErrorKey({ error: "access_denied" })).toBe("google_cancelled");
    expect(
      mapOAuthCallbackErrorKey({ errorDescription: "Unsupported provider: provider is not enabled" })
    ).toBe("google_disabled");
    expect(
      mapOAuthCallbackErrorKey({ errorCode: "identity_already_exists" })
    ).toBe("account_conflict");
    expect(mapOAuthCallbackErrorKey({ errorCode: "otp_expired" })).toBe("session_expired");
    expect(mapOAuthCallbackErrorKey({ error: "missing_email" })).toBe("google_missing_email");

    expect(getAuthErrorDisplayMessage("google_disabled")).toContain("Google sign-in");
    expect(mapClientOAuthErrorMessage(new Error("Unsupported provider: provider is not enabled"))).toContain(
      "Google sign-in is not currently enabled"
    );
    expect(mapClientOAuthErrorMessage(new TypeError("Failed to fetch"))).toContain(
      "Network error"
    );
  });

  it("initializes new Google user_profiles with name/picture metadata and contributor role only (never admin/super_admin)", async () => {
    const upserts: Array<{ table: string; payload: Record<string, unknown> }> = [];
    const googleUser = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      email: "Gourav.User@Gmail.com",
      app_metadata: { provider: "google" },
      user_metadata: {
        name: "Gourav Google User",
        picture: "https://lh3.googleusercontent.com/a/avatar123",
        email_verified: true,
        role: "super_admin", // must be completely ignored!
      },
    } as never;

    const dbMock = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        upsert: (payload: Record<string, unknown>) => {
          upserts.push({ table, payload });
          return {
            select: () => ({
              maybeSingle: async () => ({ data: payload, error: null }),
            }),
          };
        },
      }),
    } as never;

    const created = await ensureUserProfile(dbMock, googleUser, dbMock);
    expect(created?.email).toBe("gourav.user@gmail.com");
    expect(created?.full_name).toBe("Gourav Google User");
    expect(created?.avatar_url).toBe("https://lh3.googleusercontent.com/a/avatar123");

    const roleInsert = upserts.find((u) => u.table === "user_roles");
    expect(roleInsert?.payload.role).toBe("contributor");
    expect(upserts.some((u) => u.payload.role === "super_admin")).toBe(false);
  });

  it("preserves existing avatar/roles when existing user signs in via Google and backfills missing avatar only", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const existingWithoutAvatar = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      full_name: "Ananya Deshmukh",
      email: "ananya@biznex.in",
      account_type: "business",
      phone_country_code: "+91",
      phone_number: "",
      avatar_url: null,
    };

    const dbBackfill = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: existingWithoutAvatar, error: null }),
          }),
        }),
        update: (patch: Record<string, unknown>) => {
          updates.push(patch);
          return {
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: { ...existingWithoutAvatar, ...patch },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    } as never;

    const userWithGoogleAvatar = {
      id: existingWithoutAvatar.id,
      email: "ananya@biznex.in",
      user_metadata: {
        name: "Different Google Name",
        picture: "https://lh3.googleusercontent.com/a/pic.jpg",
      },
    } as never;

    const updated = await ensureUserProfile(dbBackfill, userWithGoogleAvatar, dbBackfill);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual({
      avatar_url: "https://lh3.googleusercontent.com/a/pic.jpg",
    });
    expect(updated?.full_name).toBe("Ananya Deshmukh");

    // Existing custom avatar is preserved untouched
    const existingWithAvatar = {
      ...existingWithoutAvatar,
      avatar_url: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/custom.png",
    };
    const dbCustom = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: existingWithAvatar, error: null }),
          }),
        }),
        update: vi.fn(),
      }),
    } as never;

    const preserved = await ensureUserProfile(dbCustom, userWithGoogleAvatar, dbCustom);
    expect(preserved?.avatar_url).toBe(existingWithAvatar.avatar_url);
  });

  it("exchanges OAuth code in /auth/callback and redirects contributor -> /dashboard, admin/super_admin -> /admin", async () => {
    const mockProfileRow = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      full_name: "Admin Owner",
      email: "owner@biznexpedia.com",
      avatar_url: "https://lh3.googleusercontent.com/a/admin.jpg",
    };

    // Admin / Super Admin callback -> /admin
    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "user_roles") {
          return {
            select: () => ({
              eq: async () => ({ data: [{ role: "super_admin" }], error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: mockProfileRow, error: null }) }),
          }),
        };
      },
    });
    mockCreateClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: async () => ({
          data: {
            user: {
              id: mockProfileRow.id,
              email: mockProfileRow.email,
              app_metadata: { provider: "google" },
              user_metadata: { email_verified: true },
            },
          },
          error: null,
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: mockProfileRow, error: null }) }),
        }),
      }),
    });

    const adminRes = await callbackGet(
      new Request("https://biznexpedia.com/auth/callback?code=oauth-code-123&next=%2Fdashboard")
    );
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get("location")).toBe("https://biznexpedia.com/admin");

    // Normal contributor callback requesting /admin -> blocked cleanly to /dashboard?error=unauthorized
    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: async () => ({ data: [{ role: "contributor" }], error: null }),
        }),
      }),
    });
    const contribRes = await callbackGet(
      new Request("https://biznexpedia.com/auth/callback?code=oauth-code-456&next=%2Fadmin")
    );
    expect(contribRes.status).toBe(307);
    expect(contribRes.headers.get("location")).toBe(
      "https://biznexpedia.com/dashboard?error=unauthorized"
    );

    // Cancelled OAuth callback -> /auth/login?error=google_cancelled
    const cancelledRes = await callbackGet(
      new Request("https://biznexpedia.com/auth/callback?error=access_denied")
    );
    expect(cancelledRes.status).toBe(307);
    expect(cancelledRes.headers.get("location")).toBe(
      "https://biznexpedia.com/auth/login?error=google_cancelled"
    );

    // Missing email on Google OAuth user -> signs out and redirects to google_missing_email
    const signOutSpy = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: async () => ({
          data: {
            user: {
              id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              email: "",
              app_metadata: { provider: "google" },
              user_metadata: { email_verified: false },
            },
          },
          error: null,
        }),
        signOut: signOutSpy,
      },
    });
    const missingEmailRes = await callbackGet(
      new Request("https://biznexpedia.com/auth/callback?code=oauth-no-email")
    );
    expect(signOutSpy).toHaveBeenCalledTimes(1);
    expect(missingEmailRes.headers.get("location")).toBe(
      "https://biznexpedia.com/auth/login?error=google_missing_email"
    );
  });

  it("supports email/password login with role redirect, signout, and middleware route protection", async () => {
    // Email/password login returns role-based redirectTo
    mockCreateClient.mockReturnValue({
      auth: {
        signInWithPassword: async () => ({
          data: {
            user: {
              id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              email: "admin@biznexpedia.com",
            },
          },
          error: null,
        }),
        signOut: async () => ({ error: null }),
      },
      from: (table: string) => {
        if (table === "user_roles") {
          return {
            select: () => ({
              eq: async () => ({ data: [{ role: "admin" }], error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
                  full_name: "Admin",
                  email: "admin@biznexpedia.com",
                  avatar_url: null,
                },
                error: null,
              }),
            }),
          }),
        };
      },
    });

    const loginRes = await loginPost(
      new Request("https://biznexpedia.com/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.22" },
        body: JSON.stringify({ email: "admin@biznexpedia.com", password: "StrongPassword1!" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.ok).toBe(true);
    expect(loginJson.redirectTo).toBe("/admin");

    // Signout redirects cleanly to /auth/login
    const outRes = await signoutPost(
      new Request("https://biznexpedia.com/api/auth/signout", { method: "POST" })
    );
    expect(outRes.status).toBe(302);
    expect(outRes.headers.get("location")).toBe("https://biznexpedia.com/auth/login");

    // Middleware blocks unauthenticated access to /dashboard & /admin
    mockServerClientFactory.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
      },
    });
    const mwUnauth = await middleware(new NextRequest("https://biznexpedia.com/dashboard"));
    expect(mwUnauth.status).toBe(307);
    expect(mwUnauth.headers.get("location")).toBe(
      "https://biznexpedia.com/auth/login?redirect=%2Fdashboard"
    );

    // Middleware blocks contributor user from /admin
    mockServerClientFactory.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "contrib-1" } } }),
      },
      from: () => ({
        select: () => ({
          eq: async () => ({ data: [{ role: "contributor" }] }),
        }),
      }),
    });
    const mwForbidden = await middleware(new NextRequest("https://biznexpedia.com/admin"));
    expect(mwForbidden.status).toBe(307);
    expect(mwForbidden.headers.get("location")).toBe(
      "https://biznexpedia.com/dashboard?error=unauthorized"
    );

    // Resolve path helper checks
    expect(resolvePostAuthRedirectPath({ roles: ["contributor"] })).toBe("/dashboard");
    expect(resolvePostAuthRedirectPath({ roles: ["admin"] })).toBe("/admin");
    expect(resolvePostAuthRedirectPath({ roles: ["super_admin"] })).toBe("/admin");
  });

  it("renders Continue with Google button and OR CONTINUE WITH divider cleanly", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        "div",
        null,
        React.createElement(OrContinueWithDivider),
        React.createElement(GoogleOAuthButton, { redirectTo: "/dashboard" })
      )
    );
    expect(html).toContain("OR CONTINUE WITH");
    expect(html).toContain("Continue with Google");
    expect(html).toContain('fill="#4285F4"');
    expect(html).toContain('fill="#34A853"');
    expect(html).toContain('fill="#FBBC05"');
    expect(html).toContain('fill="#EA4335"');
  });
});
