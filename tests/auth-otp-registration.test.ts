import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCheckRateLimit,
  mockSignUp,
  mockVerifyOtp,
  mockResend,
  mockGenerateLink,
  mockEnsureUserProfile,
  mockAdminFrom,
  mockFetch,
} = vi.hoisted(() => ({
  mockCheckRateLimit: vi.fn(),
  mockSignUp: vi.fn(),
  mockVerifyOtp: vi.fn(),
  mockResend: vi.fn(),
  mockGenerateLink: vi.fn(),
  mockEnsureUserProfile: vi.fn(),
  mockAdminFrom: vi.fn(),
  mockFetch: vi.fn(),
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
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        generateLink: mockGenerateLink,
      },
    },
    from: mockAdminFrom,
  }),
}));

vi.mock("@/lib/auth/ensure-user-profile", () => ({
  ensureUserProfile: mockEnsureUserProfile,
}));

import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as resendOtpPost } from "@/app/api/auth/resend-otp/route";
import { POST as verifyOtpPost } from "@/app/api/auth/verify-otp/route";
import { sendRegistrationOtpEmail } from "@/lib/email/auth-otp";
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

    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 4, retryAfterSeconds: 60 });
    mockEnsureUserProfile.mockResolvedValue(undefined);
    mockAdminFrom.mockReturnValue({
      select: () => ({
        eq: async () => ({ data: [{ role: "contributor" }], error: null }),
      }),
    });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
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

  it("dispatches raw email_otp via Resend on live-configured environments without using link-only templates", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_FROM = "noreply@biznexpedia.com";

    mockGenerateLink.mockResolvedValue({
      data: {
        user: { id: "u-new-1", email: "newuser@example.in" },
        properties: {
          email_otp: "482910",
          action_link: "https://example.supabase.co/auth/v1/verify?token=abc",
        },
      },
      error: null,
    });
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ id: "mail-1" }), { status: 200 }));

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
    expect(json).toMatchObject({
      ok: true,
      email: "newuser@example.in",
      requiresEmailOtp: true,
      otpDelivery: "resend",
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const fetchPayload = JSON.parse(
      (mockFetch.mock.calls[0]?.[1] as { body?: string })?.body || "{}"
    );
    expect(fetchPayload.subject).toContain("482910");
    expect(fetchPayload.text).toContain("482910");
    expect(fetchPayload.html).toContain("482910");
  });

  it("rejects repeated signup for existing Google OAuth / confirmed emails (empty identities[]) with 409 instead of fake success", async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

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

    // sendRegistrationOtpEmail safely reports not configured when env vars are absent
    delete process.env.RESEND_API_KEY;
    const unconfigured = await sendRegistrationOtpEmail({
      to: "newuser@example.in",
      fullName: "Ananya",
      otpCode: "123456",
    });
    expect(unconfigured.sent).toBe(false);
  });
});
