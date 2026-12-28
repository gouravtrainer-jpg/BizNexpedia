import { describe, expect, it } from "vitest";
import { buildWhatsappHref } from "@/lib/utils";

describe("WhatsApp Contact Link Normalization (buildWhatsappHref)", () => {
  it("converts international, formatted, and 10-digit Indian phone numbers into valid https://wa.me/ URLs", () => {
    expect(buildWhatsappHref("+918806899236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("+91 88068-99236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("918806899236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("8806899236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("08806899236")).toBe("https://wa.me/918806899236");
  });

  it("repairs previously mangled https://+91... URLs into valid wa.me links", () => {
    expect(buildWhatsappHref("https://+918806899236/")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("http://+91 88068 99236")).toBe("https://wa.me/918806899236");
  });

  it("preserves explicit wa.me and api.whatsapp.com URLs and rejects unsafe schemes", () => {
    expect(buildWhatsappHref("https://wa.me/918806899236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("wa.me/918806899236")).toBe("https://wa.me/918806899236");
    expect(buildWhatsappHref("https://api.whatsapp.com/send?phone=918806899236")).toBe(
      "https://api.whatsapp.com/send?phone=918806899236"
    );
    expect(buildWhatsappHref("javascript:alert(1)")).toBeNull();
    expect(buildWhatsappHref("")).toBeNull();
    expect(buildWhatsappHref("123")).toBeNull();
  });
});
