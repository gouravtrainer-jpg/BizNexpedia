import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCheckRateLimit,
  mockSignUp,
  mockVerifyOtp,
  mockResend,
  mockResetPasswordForEmail,
  mockEnsureUserProfile,
  mockAdminFrom,
  mockListUsers,
} = vi.hoisted(() => ({
  mockCheckRateLimit: vi.fn(),
  mockSignUp: vi.fn(),
  mockVerifyOtp: vi.fn(),
  mockResend: vi.fn(),
  mockResetPasswordForEmail: vi.fn(),
  mockEnsureUserProfile: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockListUsers: vi.fn(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signUp: mockSignUp,
      verifyOtp: mockVerifyOtp,
      resend: mockResend,
      resetPasswordForEmail: mockResetPasswordForEmail,
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        listUsers: mockListUsers,
      },
    },
    from: mockAdminFrom,
  }),
}));

vi.mock("@/lib/auth/ensure-user-profile", () => ({
  ensureUserProfile: mockEnsureUserProfile,
}));

import { POST as forgotPost } from "@/app/api/auth/forgot-password/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as resendOtpPost } from "@/app/api/auth/resend-otp/route";
import { POST as verifyOtpPost } from "@/app/api/auth/verify-otp/route";
import { getAuthErrorDisplayMessage, mapOAuthCallbackErrorKey } from "@/lib/auth/oauth";
import { verifyOtpSchema } from "@/lib/validation/schemas";

const ORIGINAL_ENV = { ...process.env };

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Registration Email OTP Verification & Repeated Signup Handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...ORIGINAL_ENV };
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 4, retryAfterSeconds: 60 });
    mockEnsureUserProfile.mockResolvedValue(undefined);
    mockListUsers.mockResolvedValue({ data: { users: [] }, error: null });
    mockAdminFrom.mockReturnValue({
      select: () => ({
        eq: async () => ({ data: [{ role: "contributor" }], error: null }),
      }),
    });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("validates 6-8 digit numeric OTP codes cleanly and rejects invalid formats", () => {
    const valid6 = verifyOtpSchema.safeParse({
      email: "user@example.in",
      token: " 123 456 ",
    });
    expect(valid6.success).toBe(true);
    if (valid6.success) {
      expect(valid6.data.token).toBe("123456");
    }

    const valid8 = verifyOtpSchema.safeParse({
      email: "user@example.in",
      token: "12345678",
    });
    expect(valid8.success).toBe(true);

    expect(verifyOtpSchema.safeParse({ email: "user@example.in", token: "123" }).success).toBe(
      false
    );
    expect(verifyOtpSchema.safeParse({ email: "user@example.in", token: "abcdef" }).success).toBe(
      false
    );
  });

  it("creates new contributor cleanly via single atomic signUp call and requires email OTP", async () => {
    mockSignUp.mockResolvedValue({
      data: {
        user: {
          id: "u-new-1",
          email: "newuser@example.in",
          identities: [{ id: "id-1" }],
        },
        session: null,
      },
      error: null,
    });

    const res = await registerPost(
      jsonRequest("https://biznexpedia.com/api/auth/register", {
        fullName: "Ananya Deshmukh",
        email: "NewUser@example.in",
        password: "Password123",
        phoneCountryCode: "+91",
        accountType: "individual",
      })
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json).toEqual({
      ok: true,
      email: "newuser@example.in",
      requiresEmailOtp: true,
      redirectTo: "/dashboard",
    });
    expect(mockEnsureUserProfile).toHaveBeenCalledTimes(1);
  });

  it("surfaces Supabase rate-limit errors clearly with 429 instead of silently returning 201", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: null, session: null },
      error: {
        message: "For security purposes, you can only request this after 58 seconds.",
        status: 429,
      },
    });

    const res = await registerPost(
      jsonRequest("https://biznexpedia.com/api/auth/register", {
        fullName: "Ananya Deshmukh",
        email: "newuser@example.in",
        password: "Password123",
        phoneCountryCode: "+91",
        accountType: "individual",
      })
    );
    expect(res.status).toBe(429);
  });

  it("rejects repeated signup for existing Google OAuth / confirmed emails (empty identities[]) with 409", async () => {
    mockSignUp.mockResolvedValue({
      data: {
        user: {
          id: "795c11f5-e74b-4341-b17b-94dcdbfe27d3",
          email: "vaibhavgadhave21@gmail.com",
          identities: [],
        },
        session: null,
      },
      error: null,
    });

    const res = await registerPost(
      jsonRequest("https://biznexpedia.com/api/auth/register", {
        fullName: "Vaibhav",
        email: "vaibhavgadhave21@gmail.com",
        password: "Password123",
        phoneCountryCode: "+91",
        accountType: "individual",
      })
    );
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toContain("already registered");
  });

  it("verifies signup OTP via POST /api/auth/verify-otp, creates user profile, and handles invalid OTPs cleanly", async () => {
    mockVerifyOtp.mockResolvedValueOnce({
      data: {
        user: { id: "u-otp-1", email: "newuser@example.in" },
        session: { access_token: "tok" },
      },
      error: null,
    });

    const okRes = await verifyOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/verify-otp", {
        email: "newuser@example.in",
        token: "482910",
      })
    );
    const okJson = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okJson).toEqual({ ok: true, redirectTo: "/dashboard" });
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      email: "newuser@example.in",
      token: "482910",
      type: "signup",
    });
    expect(mockEnsureUserProfile).toHaveBeenCalledTimes(1);

    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "Token has expired or is invalid" },
    });
    const badRes = await verifyOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/verify-otp", {
        email: "newuser@example.in",
        token: "000000",
      })
    );
    expect(badRes.status).toBe(400);
  });

  it("resends signup verification OTP via POST /api/auth/resend-otp and reports rate-limit cleanly", async () => {
    mockResend.mockResolvedValueOnce({ data: {}, error: null });
    const res1 = await resendOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/resend-otp", {
        email: "newuser@example.in",
      })
    );
    expect(res1.status).toBe(200);
    expect(mockResend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "signup",
        email: "newuser@example.in",
      })
    );

    mockResend.mockResolvedValueOnce({
      data: {},
      error: { message: "For security purposes, you can only request this after 55 seconds.", status: 429 },
    });
    const res2 = await resendOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/resend-otp", {
        email: "newuser@example.in",
      })
    );
    expect(res2.status).toBe(429);

    mockListUsers.mockResolvedValueOnce({
      data: {
        users: [
          {
            id: "u-confirmed-1",
            email: "vaibhavgadhave08@gmail.com",
            email_confirmed_at: "2026-12-29T15:54:22Z",
          },
        ],
      },
      error: null,
    });
    const resAlready = await resendOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/resend-otp", {
        email: "vaibhavgadhave08@gmail.com",
      })
    );
    expect(resAlready.status).toBe(409);
  });

  it("maps expired email confirmation link callbacks (access_denied + otp_expired) to session_expired instead of google_cancelled", () => {
    const mapped = mapOAuthCallbackErrorKey({
      error: "access_denied",
      errorCode: "otp_expired",
      errorDescription: "Email link is invalid or has expired",
    });
    expect(mapped).toBe("session_expired");
    const msg = getAuthErrorDisplayMessage(mapped);
    expect(msg).toContain("already been used or has expired");
    expect(msg).not.toContain("Google sign-in was cancelled");

    // Genuine pure Google OAuth cancellation still maps to google_cancelled
    expect(mapOAuthCallbackErrorKey({ error: "access_denied" })).toBe("google_cancelled");
  });

  it("surfaces Supabase 429 email rate limit on forgot-password and supports recovery OTP verification to /auth/reset-password", async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce({
      error: {
        message: "429: email rate limit exceeded",
        code: "over_email_send_rate_limit",
        status: 429,
      },
    });
    const rlRes = await forgotPost(
      jsonRequest("https://biznexpedia.com/api/auth/forgot-password", {
        email: "vaibhavgadhave726@gmail.com",
      })
    );
    expect(rlRes.status).toBe(429);

    mockResetPasswordForEmail.mockResolvedValueOnce({ error: null });
    const okForgot = await forgotPost(
      jsonRequest("https://biznexpedia.com/api/auth/forgot-password", {
        email: "VaibhavGadhave726@gmail.com",
      })
    );
    expect(okForgot.status).toBe(200);
    expect(await okForgot.json()).toEqual({
      ok: true,
      email: "vaibhavgadhave726@gmail.com",
    });

    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: "u-rec-1", email: "vaibhavgadhave726@gmail.com" }, session: {} },
      error: null,
    });
    const recRes = await verifyOtpPost(
      jsonRequest("https://biznexpedia.com/api/auth/verify-otp", {
        email: "vaibhavgadhave726@gmail.com",
        token: "654321",
        type: "recovery",
      })
    );
    expect(recRes.status).toBe(200);
    expect(await recRes.json()).toEqual({
      ok: true,
      redirectTo: "/auth/reset-password",
    });
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      email: "vaibhavgadhave726@gmail.com",
      token: "654321",
      type: "recovery",
    });
  });
});
