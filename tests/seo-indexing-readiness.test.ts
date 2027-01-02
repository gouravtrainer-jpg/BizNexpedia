import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRpc, mockCreateAdminClient } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mockRpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
    }),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { metadata as authMetadata } from "@/app/auth/layout";
import { generateMetadata as generateCategoryMetadata } from "@/app/(public)/categories/[slug]/page";
import { generateMetadata as generateExploreMetadata } from "@/app/(public)/explore/page";
import {
  buildBreadcrumbJsonLd,
  buildOrganizationJsonLd,
  buildProfileDescription,
  buildProfileJsonLd,
  buildPublicMetadata,
  buildWebsiteJsonLd,
  getSiteUrl,
  normalizePageTitle,
} from "@/lib/seo";
import type { Profile } from "@/types/database";

describe("Google Search Indexing & Technical SEO Readiness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "https://biznexpedia.com";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  });

  it("normalizes canonical site URLs, strips duplicate brand suffixes, and builds full OG/Twitter metadata", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://www.biznexpedia.com/";
    expect(getSiteUrl()).toBe("https://biznexpedia.com");

    expect(
      normalizePageTitle("Jyoti Amge | Guinness World Records Icon & Actress | BizNexPedia")
    ).toBe("Jyoti Amge | Guinness World Records Icon & Actress");
    expect(normalizePageTitle("Pricing & Plans | BizNexpedia")).toBe("Pricing & Plans");

    const meta = buildPublicMetadata({
      title: "Businesses Directory | BizNexpedia",
      description: "Explore editorially reviewed businesses across India.",
      path: "/categories/business",
      keywords: ["India businesses"],
    });
    expect(meta.title).toBe("Businesses Directory");
    expect(meta.alternates?.canonical).toBe("/categories/business");
    expect(meta.openGraph?.url).toBe("/categories/business");
    expect((meta.twitter as { card?: string } | undefined)?.card).toBe("summary_large_image");
  });

  it("generates accurate Schema.org JSON-LD while strictly respecting Free vs Premium contact redaction", () => {
    const org = buildOrganizationJsonLd();
    expect(org["@type"]).toBe("Organization");
    expect(org.url).toBe("https://biznexpedia.com");
    expect(org.email).toBe("hello@biznexpedia.com");

    const website = buildWebsiteJsonLd();
    expect(website["@type"]).toBe("WebSite");
    expect(website.potentialAction["@type"]).toBe("SearchAction");

    const crumbs = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Brands", path: "/categories/brand" },
    ]);
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[1].item).toBe("https://biznexpedia.com/categories/brand");

    const baseProfile: Profile = {
      id: "11111111-1111-4111-8111-111111111111",
      biznex_id: "BNP-BIZ-2027-001",
      slug: "apex-engineering",
      owner_user_id: "22222222-2222-4222-8222-222222222222",
      category_id: "33333333-3333-4333-8333-333333333302",
      display_name: "Apex Engineering Works",
      tagline: "Precision industrial components manufacturer",
      overview: "ISO-certified industrial component engineering company based in Pune.",
      description: "",
      primary_industry_or_role: "Manufacturing",
      established_year: 2018,
      address_line1: "Plot 44, Bhosari MIDC",
      address_line2: "",
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      pin_code: "411026",
      country: "India",
      public_email: "contact@apex.example",
      public_phone_country_code: "+91",
      public_phone: "9876543210",
      website_url: "https://apex.example",
      social_links: { linkedin: "https://linkedin.com/company/apex" },
      logo_url: "https://cdn.example/logo.png",
      cover_url: "",
      editorial_status: "approved",
      publication_status: "published",
      payment_status: "not_required",
      verification_status: "verified",
      subscription_status: "not_applicable",
      is_featured: false,
      featured_rank: null,
      published_at: "2027-01-01T00:00:00Z",
      published_by: null,
      rejected_reason: null,
      suspended_reason: null,
      view_count: 12,
      contact_click_count: 0,
      seo_title: "",
      seo_description: "",
      deleted_at: null,
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };

    const freeBizLd = buildProfileJsonLd({
      profile: baseProfile,
      categorySlug: "business",
      categoryName: "Business",
      canDisplayPremiumContact: false,
      canonicalPath: "/profiles/apex-engineering",
    });
    expect(freeBizLd["@type"]).toBe("LocalBusiness");
    expect(freeBizLd.email).toBeUndefined();
    expect(freeBizLd.telephone).toBeUndefined();
    expect(freeBizLd.sameAs).toBeUndefined();
    expect(freeBizLd.address?.streetAddress).toBeUndefined();
    expect(freeBizLd.address?.postalCode).toBeUndefined();
    expect(freeBizLd.address?.addressLocality).toBe("Pune");

    const premiumBizLd = buildProfileJsonLd({
      profile: baseProfile,
      categorySlug: "business",
      categoryName: "Business",
      canDisplayPremiumContact: true,
      canonicalPath: "/profiles/apex-engineering",
    });
    expect(premiumBizLd.email).toBe("contact@apex.example");
    expect(premiumBizLd.telephone).toBe("+91 9876543210");
    expect(premiumBizLd.sameAs).toContain("https://linkedin.com/company/apex");
    expect(premiumBizLd.address?.streetAddress).toBe("Plot 44, Bhosari MIDC");

    const docLd = buildProfileJsonLd({
      profile: baseProfile,
      categorySlug: "doctor",
      categoryName: "Doctor",
      canDisplayPremiumContact: false,
      canonicalPath: "/profiles/dr-sample",
    });
    expect(docLd["@type"]).toBe("Physician");

    const desc = buildProfileDescription({
      displayName: "Brand X",
      tagline: "Digital marketing company",
      overview: "Full-service creative studio serving MSMEs across India.",
    });
    expect(desc).toContain("Digital marketing company — Full-service");
  });

  it("provides unique metadata for category pages and protects parameterized explore/search/auth pages", async () => {
    const brandMeta = await generateCategoryMetadata({
      params: Promise.resolve({ slug: "brand" }),
      searchParams: Promise.resolve({}),
    });
    const indMeta = await generateCategoryMetadata({
      params: Promise.resolve({ slug: "individual" }),
      searchParams: Promise.resolve({}),
    });
    expect(brandMeta.title).toContain("Brands Directory");
    expect(indMeta.title).toContain("Individuals Directory");
    expect(brandMeta.title).not.toBe(indMeta.title);
    expect(brandMeta.alternates?.canonical).toBe("/categories/brand");
    expect(brandMeta.robots).toEqual({ index: true, follow: true });

    const pagedCatMeta = await generateCategoryMetadata({
      params: Promise.resolve({ slug: "brand" }),
      searchParams: Promise.resolve({ page: "2" }),
    });
    expect(pagedCatMeta.robots).toEqual({ index: false, follow: true });

    const cleanExplore = await generateExploreMetadata({
      searchParams: Promise.resolve({}),
    });
    expect(cleanExplore.alternates?.canonical).toBe("/explore");
    expect(cleanExplore.robots).toEqual({ index: true, follow: true });

    const filteredExplore = await generateExploreMetadata({
      searchParams: Promise.resolve({ q: "mumbai" }),
    });
    expect(filteredExplore.robots).toEqual({ index: false, follow: true });

    expect(authMetadata.robots).toEqual({ index: false, follow: false });

    const adminLayoutSrc = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "(admin)", "layout.tsx"),
      "utf8"
    );
    const contributorLayoutSrc = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "(contributor)", "layout.tsx"),
      "utf8"
    );
    expect(adminLayoutSrc).toContain("index: false");
    expect(contributorLayoutSrc).toContain("index: false");
  });

  it("generates complete robots.txt and clean sitemap.xml excluding private/auth routes", async () => {
    const rb = robots();
    expect(rb.sitemap).toBe("https://biznexpedia.com/sitemap.xml");
    const rule = Array.isArray(rb.rules) ? rb.rules[0] : rb.rules;
    expect(rule.disallow).toEqual(["/admin", "/dashboard", "/api", "/auth"]);
    expect(rule.allow).toContain("/categories/");
    expect(rule.allow).toContain("/profiles/");
    expect(rule.allow).toContain("/articles/");

    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "get_public_profiles") {
        return {
          data: [
            { slug: "sample-brand-1", updated_at: "2027-01-01T00:00:00Z" },
            { slug: "sample-doc-1", updated_at: "2027-01-01T00:00:00Z" },
          ],
          error: null,
        };
      }
      if (fn === "get_public_articles") {
        return {
          data: [{ slug: "sample-article-1", updated_at: "2027-01-01T00:00:00Z" }],
          error: null,
        };
      }
      if (fn === "get_popular_article_authors") {
        return { data: [{ slug: "sample-author" }], error: null };
      }
      return { data: [], error: null };
    });

    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: async () => ({
            data: [{ slug: "individual" }, { slug: "brand" }, { slug: "doctor" }],
            error: null,
          }),
        }),
      }),
    });

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://biznexpedia.com/");
    expect(urls).toContain("https://biznexpedia.com/categories/individual");
    expect(urls).toContain("https://biznexpedia.com/categories/business");
    expect(urls).toContain("https://biznexpedia.com/categories/brand");
    expect(urls).toContain("https://biznexpedia.com/categories/organisation");
    expect(urls).toContain("https://biznexpedia.com/categories/institution");
    expect(urls).toContain("https://biznexpedia.com/categories/doctor");
    expect(urls).toContain("https://biznexpedia.com/profiles/sample-brand-1");
    expect(urls).toContain("https://biznexpedia.com/articles/sample-article-1");
    expect(urls).toContain("https://biznexpedia.com/articles/category/leadership-insights");
    expect(urls).toContain("https://biznexpedia.com/articles/author/sample-author");

    expect(
      urls.some((u) =>
        /\/(admin|dashboard|auth|api)(\/|$)|\/articles\/search(\/|$)/.test(u)
      )
    ).toBe(false);
  });
});
