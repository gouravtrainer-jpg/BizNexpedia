import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCheckRateLimit,
  mockSignUp,
  mockResetPasswordForEmail,
  mockEnsureUserProfile,
  mockListUsers,
  mockGenerateLink,
  mockDeleteUser,
  mockAdminFrom,
} = vi.hoisted(() => ({
  mockCheckRateLimit: vi.fn(),
  mockSignUp: vi.fn(),
  mockResetPasswordForEmail: vi.fn(),
  mockEnsureUserProfile: vi.fn(),
  mockListUsers: vi.fn(),
  mockGenerateLink: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockAdminFrom: vi.fn(),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signUp: mockSignUp,
      resetPasswordForEmail: mockResetPasswordForEmail,
    },
    from: () => ({
      select: () => ({
        limit: async () => ({ error: null }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        listUsers: mockListUsers,
        generateLink: mockGenerateLink,
        deleteUser: mockDeleteUser,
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
import { GET as healthGet } from "@/app/api/health/route";
import { getEmailSenderConfig, sendTransactionalEmail } from "@/lib/email/resend";
import { dispatchNotification } from "@/lib/notifications/dispatcher";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Resend Email Delivery, OTP Auth Flows & Notification Lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...ORIGINAL_ENV };
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    process.env.RESEND_API_KEY = "  re_test_key_123  ";
    process.env.EMAIL_FROM = "noreply@biznexpedia.com";

    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 60 });
    mockEnsureUserProfile.mockResolvedValue(undefined);
    mockListUsers.mockResolvedValue({ data: { users: [] }, error: null });
    mockDeleteUser.mockResolvedValue({ data: {}, error: null });
    mockAdminFrom.mockReturnValue({
      select: () => ({
        eq: async () => ({ data: [{ role: "contributor" }], error: null }),
      }),
    });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    global.fetch = ORIGINAL_FETCH;
  });

  it("parses sender domain flags accurately for custom domain, free webmail, and sandbox", () => {
    const custom = getEmailSenderConfig();
    expect(custom.configured).toBe(true);
    expect(custom.apiKey).toBe("re_test_key_123");
    expect(custom.formattedFrom).toBe("BizNexpedia <noreply@biznexpedia.com>");
    expect(custom.isFreeMailDomain).toBe(false);
    expect(custom.isSandboxSender).toBe(false);

    process.env.EMAIL_FROM = '"bais.gourav@gmail.com"';
    const gmail = getEmailSenderConfig();
    expect(gmail.isFreeMailDomain).toBe(true);
    expect(gmail.senderDomain).toBe("gmail.com");

    process.env.EMAIL_FROM = "onboarding@resend.dev";
    const sandbox = getEmailSenderConfig();
    expect(sandbox.isSandboxSender).toBe(true);
    expect(sandbox.isFreeMailDomain).toBe(false);
  });

  it("classifies Resend unverified domain rejections clearly without crashing", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message:
            "The gmail.com domain is not verified. Please, add and verify your domain on https://resend.com/domains",
          statusCode: 403,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    ) as typeof fetch;

    process.env.EMAIL_FROM = "bais.gourav@gmail.com";
    const res = await sendTransactionalEmail({
      to: "user@example.in",
      subject: "Test",
      text: "Body",
    });

    expect(res.sent).toBe(false);
    expect(res.configured).toBe(true);
    expect(res.status).toBe(403);
    expect(res.errorCode).toBe("unverified_domain");
    expect(res.error).toContain("domain is not verified");
  });

  it("resolves recipientEmail automatically from user_profiles in dispatchNotification", async () => {
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockImplementation((table: string) => {
      if (table === "user_profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { email: "resolved@example.in" }, error: null }),
            }),
          }),
        };
      }
      if (table === "notifications") {
        return { insert: insertMock };
      }
      return {};
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "email-notif-1" }), { status: 200 })
    );
    global.fetch = fetchMock as typeof fetch;

    await dispatchNotification({
      userId: "u-notif-1",
      type: "profile_approved",
      title: "Profile Published",
      message: "Your profile is now live.",
      actionUrl: "/dashboard/profiles",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.to).toEqual(["resolved@example.in"]);
    expect(payload.text).toContain("https://biznexpedia.com/dashboard/profiles");
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u-notif-1",
        email_status: "sent",
      })
    );
  });

  it("delivers signup OTP directly via Resend generateLink without calling supabase.auth.signUp", async () => {
    mockGenerateLink.mockResolvedValueOnce({
      data: {
        user: { id: "u-resend-1", email: "fresh@example.in", identities: [{ id: "1" }] },
        properties: { email_otp: "739204" },
      },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-msg-signup" }), { status: 200 })
    );
    global.fetch = fetchMock as typeof fetch;

    const res = await registerPost(
      jsonRequest("https://biznexpedia.com/api/auth/register", {
        fullName: "Vaibhav Test",
        email: "Fresh@example.in",
        password: "Password123",
        phoneCountryCode: "+91",
        accountType: "individual",
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      email: "fresh@example.in",
      requiresEmailOtp: true,
      deliveryChannel: "resend",
      redirectTo: "/dashboard",
    });
    expect(mockSignUp).not.toHaveBeenCalled();
    expect(mockEnsureUserProfile).toHaveBeenCalledTimes(1);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const mailBody = JSON.parse(String(init.body));
    expect(mailBody.to).toEqual(["fresh@example.in"]);
    expect(mailBody.html).toContain("739204");
    expect(mailBody.text).toContain("739204");
  });

  it("rolls back orphan user and falls back cleanly to supabase.auth.signUp when Resend rejects sender domain", async () => {
    mockGenerateLink.mockResolvedValueOnce({
      data: {
        user: { id: "u-orphan-1", email: "fallback@example.in" },
        properties: { email_otp: "112233" },
      },
      error: null,
    });
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "The gmail.com domain is not verified." }), {
        status: 403,
      })
    ) as typeof fetch;
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: "u-fallback-2", identities: [{ id: "1" }] }, session: null },
      error: null,
    });

    process.env.EMAIL_FROM = "bais.gourav@gmail.com";
    const res = await registerPost(
      jsonRequest("https://biznexpedia.com/api/auth/register", {
        fullName: "Fallback User",
        email: "fallback@example.in",
        password: "Password123",
        phoneCountryCode: "+91",
      })
    );

    expect(res.status).toBe(201);
    expect(mockDeleteUser).toHaveBeenCalledWith("u-orphan-1");
    expect(mockSignUp).toHaveBeenCalledTimes(1);
  });

  it("delivers recovery OTP via Resend for forgot-password and preserves anti-enumeration on unknown email", async () => {
    mockGenerateLink.mockResolvedValueOnce({
      data: {
        user: { id: "u-rec-9", user_metadata: { full_name: "Gourav" } },
        properties: { email_otp: "482910" },
      },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "resend-msg-rec" }), { status: 200 })
    );
    global.fetch = fetchMock as typeof fetch;

    const okRes = await forgotPost(
      jsonRequest("https://biznexpedia.com/api/auth/forgot-password", {
        email: "gourav@example.in",
      })
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      ok: true,
      email: "gourav@example.in",
      deliveryChannel: "resend",
    });
    expect(mockResetPasswordForEmail).not.toHaveBeenCalled();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const mailBody = JSON.parse(String(init.body));
    expect(mailBody.html).toContain("482910");

    // Unknown user returns 200 without invoking fallback resetPasswordForEmail
    mockGenerateLink.mockResolvedValueOnce({
      data: null,
      error: { message: "User with this email not found" },
    });
    const unknownRes = await forgotPost(
      jsonRequest("https://biznexpedia.com/api/auth/forgot-password", {
        email: "missing@example.in",
      })
    );
    expect(unknownRes.status).toBe(200);
    expect(mockResetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("surfaces emailSenderWarning in /api/health when EMAIL_FROM uses a free webmail domain", async () => {
    process.env.EMAIL_FROM = "bais.gourav@gmail.com";
    const warnRes = await healthGet();
    const warnJson = await warnRes.json();
    expect(warnJson.emailConfigured).toBe(true);
    expect(warnJson.emailSenderWarning).toBe("free_mail_domain_unverified");

    process.env.EMAIL_FROM = "noreply@biznexpedia.com";
    const okRes = await healthGet();
    const okJson = await okRes.json();
    expect(okJson.emailConfigured).toBe(true);
    expect(okJson.emailSenderWarning).toBeNull();
  });
});
