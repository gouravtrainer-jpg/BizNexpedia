import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateAdminClient,
  mockCreateClient,
  mockCheckRateLimit,
  mockGetCurrentUserContext,
  mockLogAuditEvent,
} = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockGetCurrentUserContext: vi.fn(),
  mockLogAuditEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mockCreateAdminClient,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
}));

vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/auth/rbac", () => ({
  getCurrentUserContext: mockGetCurrentUserContext,
}));

vi.mock("@/lib/security/audit", () => ({
  logAuditEvent: mockLogAuditEvent,
}));

import { POST as contactPost } from "@/app/api/contact/route";
import { GET as accountGet, PATCH as accountPatch } from "@/app/api/account/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { getPlatformPricingOverview } from "@/lib/data/pricing";

describe("Public Services, Contact, Account Settings & Register Redirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.SUPPORT_EMAIL;

    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 60 });
    mockGetCurrentUserContext.mockResolvedValue({
      userId: "550e8400-e29b-41d4-a716-446655440010",
      email: "contributor@biznexpedia.in",
      roles: ["contributor"],
      isEditorialStaff: false,
      isAdmin: false,
      isSuperAdmin: false,
      profile: {
        id: "550e8400-e29b-41d4-a716-446655440010",
        full_name: "Aarav Kulkarni",
        email: "contributor@biznexpedia.in",
        phone_country_code: "+91",
        phone_number: "9876543210",
        city: null,
        state: null,
        timezone: "Asia/Kolkata",
        avatar_url: null,
        is_active: true,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
    });
  });

  describe("POST /api/contact", () => {
    it("rejects invalid form payloads with 400", async () => {
      const res = await contactPost(
        new Request("http://localhost/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "A",
            email: "bad-email",
            topic: "general",
            subject: "Hi",
            message: "short",
          }),
        })
      );
      expect(res.status).toBe(400);
    });

    it("silently accepts honeypot submissions with 202 without calling admin client", async () => {
      const res = await contactPost(
        new Request("http://localhost/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Spam Bot",
            email: "bot@example.com",
            topic: "general",
            subject: "Automated inquiry",
            message: "This should trigger the honeypot field safely.",
            website: "https://spam.invalid",
          }),
        })
      );
      expect(res.status).toBe(202);
      expect(mockCreateAdminClient).not.toHaveBeenCalled();
    });

    it("returns controlled 503 when neither Resend nor service role is configured", async () => {
      const res = await contactPost(
        new Request("http://localhost/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Vaibhav Gadhave",
            email: "vaibhav@example.in",
            topic: "billing",
            subject: "Plan Invoice Question",
            message: "Could you confirm GST invoice details for Business listings?",
            website: "",
          }),
        })
      );
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data.error).toMatch(/unavailable/i);
    });

    it("delivers in-app admin notification and logs audit event when service role is configured", async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = "test_service_role_key";
      const insertNotif = vi.fn().mockResolvedValue({ error: null });
      mockCreateAdminClient.mockReturnValue({
        from: (table: string) => {
          if (table === "user_roles") {
            return {
              select: () => ({
                in: async () => ({
                  data: [{ user_id: "550e8400-e29b-41d4-a716-446655440099" }],
                }),
              }),
            };
          }
          if (table === "notifications") {
            return { insert: insertNotif };
          }
          return {};
        },
      });

      const res = await contactPost(
        new Request("http://localhost/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Ananya Deshmukh",
            email: "ananya@company.in",
            topic: "verification",
            subject: "Document review status",
            message: "Submitting query regarding BizNexpedia independent verification review.",
            biznexId: "BZN-BUS-0001",
            website: "",
          }),
        })
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.ok).toBe(true);
      expect(data.adminNotified).toBe(true);
      expect(insertNotif).toHaveBeenCalledTimes(1);
      expect(mockLogAuditEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET & PATCH /api/account", () => {
    it("returns 401 when unauthenticated", async () => {
      mockGetCurrentUserContext.mockResolvedValueOnce(null);
      const getRes = await accountGet();
      expect(getRes.status).toBe(401);

      mockGetCurrentUserContext.mockResolvedValueOnce(null);
      const patchRes = await accountPatch(
        new Request("http://localhost/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fullName: "Test User", phoneCountryCode: "+91" }),
        })
      );
      expect(patchRes.status).toBe(401);
    });

    it("updates user_profiles and auth metadata for authenticated profile mode", async () => {
      const updateUser = vi.fn().mockResolvedValue({ error: null });
      const maybeSingle = vi.fn().mockResolvedValue({
        data: {
          id: "550e8400-e29b-41d4-a716-446655440010",
          full_name: "Aarav S. Kulkarni",
          phone_country_code: "+91",
          phone_number: "9123456789",
        },
        error: null,
      });
      mockCreateClient.mockResolvedValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle,
              }),
            }),
          }),
        }),
        auth: { updateUser },
      });

      const res = await accountPatch(
        new Request("http://localhost/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "profile",
            fullName: "Aarav S. Kulkarni",
            phoneCountryCode: "+91",
            phoneNumber: "9123456789",
          }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.profile.full_name).toBe("Aarav S. Kulkarni");
      expect(updateUser).toHaveBeenCalledTimes(1);
    });

    it("rejects password update when currentPassword fails verification", async () => {
      const signInWithPassword = vi
        .fn()
        .mockResolvedValue({ error: { message: "Invalid login credentials" } });
      const updateUser = vi.fn();
      mockCreateClient.mockResolvedValue({
        auth: { signInWithPassword, updateUser },
      });

      const res = await accountPatch(
        new Request("http://localhost/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "password",
            currentPassword: "WrongPassword1",
            newPassword: "NewStrongPassword2",
          }),
        })
      );

      expect(res.status).toBe(401);
      expect(updateUser).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/auth/register redirect preservation", () => {
    it("passes safe relative redirectTo into emailRedirectTo and blocks protocol-relative URLs", async () => {
      const signUp = vi.fn().mockResolvedValue({ error: null });
      mockCreateClient.mockResolvedValue({ auth: { signUp } });

      const okRes = await registerPost(
        new Request("http://localhost:3000/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: "Rohan Mehta",
            email: "rohan@company.in",
            password: "Password1",
            phoneCountryCode: "+91",
            phoneNumber: "9876543210",
            redirectTo: "/pricing",
          }),
        })
      );
      expect(okRes.status).toBe(201);
      expect(signUp).toHaveBeenLastCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fpricing",
          }),
        })
      );

      const unsafeRes = await registerPost(
        new Request("http://localhost:3000/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: "Rohan Mehta",
            email: "rohan2@company.in",
            password: "Password1",
            phoneCountryCode: "+91",
            redirectTo: "//evil.example/phish",
          }),
        })
      );
      expect(unsafeRes.status).toBe(201);
      expect(signUp).toHaveBeenLastCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard",
          }),
        })
      );
    });
  });

  describe("getPlatformPricingOverview", () => {
    it("returns default category & author plans safely when Supabase env is absent", async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      const overview = await getPlatformPricingOverview();
      expect(overview.directoryPlans.length).toBe(6);
      expect(overview.authorPlan.author_plan_amount_paise).toBeGreaterThan(0);
    });
  });
});
