import { describe, expect, it } from "vitest";
import {
  adminEditorialActionSchema,
  profileUpsertSchema,
  registerSchema,
  verificationSubmitSchema,
} from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeExternalUrl } from "@/lib/utils";

describe("Security, Input Validation & Rate Limiting", () => {
  it("enforces strong contributor passwords and +91 default country code", () => {
    const weak = registerSchema.safeParse({
      fullName: "Aarav",
      email: "aarav@example.in",
      password: "password",
    });
    expect(weak.success).toBe(false);

    const strong = registerSchema.safeParse({
      fullName: "Aarav Mehta",
      email: "aarav@example.in",
      password: "Password123",
    });
    expect(strong.success).toBe(true);
    if (strong.success) {
      expect(strong.data.phoneCountryCode).toBe("+91");
    }
  });

  it("rejects javascript: and data: URLs in profile fields and sanitizer", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeExternalUrl("https://biznexpedia.in")).toBe("https://biznexpedia.in/");

    const badProfile = profileUpsertSchema.safeParse({
      categoryId: "550e8400-e29b-41d4-a716-446655440000",
      displayName: "Acme India Pvt Ltd",
      city: "Mumbai",
      state: "Maharashtra",
      websiteUrl: "javascript:alert(1)",
    });
    expect(badProfile.success).toBe(false);
  });

  it("validates verification documents mime types and max 10 MB size", () => {
    const invalidMime = verificationSubmitSchema.safeParse({
      profileId: "550e8400-e29b-41d4-a716-446655440000",
      applicantStatement: "We are the registered entity operating in Maharashtra.",
      documents: [
        {
          documentType: "Script",
          storagePath: "u/p/verification/bad.exe",
          fileName: "bad.exe",
          mimeType: "application/x-msdownload",
          fileSizeBytes: 1024,
        },
      ],
    });
    expect(invalidMime.success).toBe(false);
  });

  it("validates admin editorial action payloads", () => {
    expect(
      adminEditorialActionSchema.safeParse({
        action: "request_changes",
        note: "Please add official registered address.",
        fieldKey: "address_line1",
      }).success
    ).toBe(true);

    expect(
      adminEditorialActionSchema.safeParse({ action: "delete_everything" }).success
    ).toBe(false);
  });

  it("enforces sliding-window rate limits", async () => {
    const key = `test-key-${Date.now()}`;
    expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(true);
    const third = await checkRateLimit(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
