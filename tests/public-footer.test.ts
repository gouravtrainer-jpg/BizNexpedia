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

describe("BizNexpedia PublicFooter — Branding, Navigation, and Removed Developer/GitHub Controls", () => {
  beforeEach(() => {
    delete process.env.SUPPORT_EMAIL;
    delete process.env.NEXT_PUBLIC_SOCIAL_WEBSITE_URL;
    delete process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN_URL;
    delete process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE_URL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders BizNexpedia branding, Explore & Support routes, Website/LinkedIn/YouTube links, and support email", () => {
    const html = renderToStaticMarkup(React.createElement(PublicFooter));

    // Branding
    expect(html).toContain("Biz");
    expect(html).toContain("Nexpedia");
    expect(html).toContain("Knowledge. Discovery. Opportunity.");
    expect(html).toContain(
      "Empowering individuals and businesses through knowledge, visibility and opportunity."
    );

    // Social media links (Website, LinkedIn, YouTube — GitHub removed)
    expect(html).toContain('aria-label="BizNexpedia Website"');
    expect(html).toContain('aria-label="BizNexpedia on LinkedIn"');
    expect(html).toContain('aria-label="BizNexpedia on YouTube"');
    expect(html).not.toContain("GitHub");
    expect(html).not.toContain("github.com");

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

  it("omits the Meet the Developer card and keeps the copyright bar intact", () => {
    const html = renderToStaticMarkup(React.createElement(PublicFooter));

    expect(html).not.toContain("Meet the Developer");
    expect(html).not.toContain("Website Developer");
    expect(html).not.toContain("About Me:");
    expect(html).not.toContain("vaibhav-gadhave.jpg");

    expect(html).toContain("Product By");
    expect(html).toContain("Shridha Brandlift Technologies");
    expect(html).toContain(`© ${new Date().getFullYear()} BizNexpedia. All rights reserved.`);
    expect(html).toContain("Designed &amp; Developed with");
    expect(html).toContain("Vaibhav Gadhave");
  });
});
