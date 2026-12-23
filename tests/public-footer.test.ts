import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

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

import { PublicFooter } from "@/components/layout/public-footer";

describe("Premium BizNexpedia PublicFooter & Developer Profile Card", () => {
  beforeEach(() => {
    delete process.env.SUPPORT_EMAIL;
    delete process.env.NEXT_PUBLIC_SOCIAL_WEBSITE_URL;
    delete process.env.NEXT_PUBLIC_SOCIAL_GITHUB_URL;
    delete process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN_URL;
    delete process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE_URL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders BizNexpedia branding, unique Explore & Support routes, social icons, and support email", () => {
    const html = renderToStaticMarkup(React.createElement(PublicFooter));

    // Branding
    expect(html).toContain("Biz");
    expect(html).toContain("Nexpedia");
    expect(html).toContain("Knowledge. Discovery. Opportunity.");
    expect(html).toContain(
      "Empowering individuals and businesses through knowledge, visibility and opportunity."
    );

    // Social media links
    expect(html).toContain('aria-label="BizNexpedia Website"');
    expect(html).toContain('aria-label="BizNexpedia on GitHub"');
    expect(html).toContain("https://github.com/gouravtrainer-jpg/BizNexpedia");
    expect(html).toContain('aria-label="BizNexpedia on LinkedIn"');
    expect(html).toContain('aria-label="BizNexpedia on YouTube"');

    // Explore group
    expect(html).toContain('href="/articles"');
    expect(html).toContain('href="/services"');
    expect(html).toContain('href="/pricing"');
    expect(html).toContain('href="/categories/individual"');
    expect(html).toContain('href="/categories/business"');

    // Support group + preserved direct mailto link
    expect(html).toContain('href="/contact"');
    expect(html).toContain('href="/about"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="mailto:hello@biznexpedia.com"');

    // No duplicate navigation hrefs inside Explore + Support nav lists
    const navMatch = html.match(/<nav[\s\S]*?<\/nav>/);
    expect(navMatch).toBeTruthy();
    const listSection = navMatch?.[0] ?? "";
    const listHrefs = Array.from(
      listSection.matchAll(/<li>[\s\S]*?href="([^"]+)"/g)
    ).map((m) => m[1]);
    expect(listHrefs).toHaveLength(9);
    expect(new Set(listHrefs).size).toBe(9);
  });

  it("renders Meet the Developer card with local Vaibhav Gadhave portrait, required bio, tags, and zero forbidden terms", () => {
    const html = renderToStaticMarkup(React.createElement(PublicFooter));

    expect(html).toContain("Meet the Developer");
    expect(html).toContain("Vaibhav Gadhave");
    expect(html).toContain("Website Developer");
    expect(html).toContain("Software Developer | Technology Enthusiast");
    expect(html).toContain("About Me:");
    expect(html).toContain(
      "I am Vaibhav Gadhave, the person behind the design and development of BizNexpedia. I built this platform with a vision to connect knowledge, discovery, and opportunity through technology and innovation."
    );
    expect(html).toContain("Web Development");
    expect(html).toContain("Technology");
    expect(html).toContain("Innovation");

    // Portrait img + asset verification on disk
    expect(html).toContain('src="/images/vaibhav-gadhave.jpg"');
    expect(html).toContain('alt="Vaibhav Gadhave, Website Developer of BizNexpedia"');
    const portraitPath = path.join(
      process.cwd(),
      "public",
      "images",
      "vaibhav-gadhave.jpg"
    );
    expect(fs.existsSync(portraitPath)).toBe(true);
    expect(fs.statSync(portraitPath).size).toBeGreaterThan(10_000);

    // Strictly exclude forbidden words requested by owner
    expect(html).not.toMatch(/\bFounder\b/i);
    expect(html).not.toMatch(/\bCreator\b/i);
    expect(html).not.toMatch(/\bB\.?\s*Tech\b/i);
    expect(html).not.toMatch(/\bComputer Technology\b/i);

    // Bottom copyright section
    expect(html).toContain(`© ${new Date().getFullYear()} BizNexpedia. All rights reserved.`);
    expect(html).toContain("Designed &amp; Developed with");
  });
});
