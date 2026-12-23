import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.React = React;

const { mockCreateClient, mockCreateAdminClient } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockCreateClient(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/contact",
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

import ContactPage from "@/app/(public)/contact/page";
import { ArticleCard } from "@/components/articles/article-card";
import { ArticleReaderView } from "@/components/articles/article-reader-view";
import { PublicFooter } from "@/components/layout/public-footer";
import { calculateReadingTime } from "@/lib/articles/sanitize";
import {
  getArticlesHomepageData,
  getPublishedArticleBySlug,
} from "@/lib/data/articles";
import type { PublicArticleDetail, PublicArticleSummary } from "@/types/database";

describe("Support Contact Email (hello@biznexpedia.com) & Dynamic Article Reading Time", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://kgqkvetdhtvlkvktdind.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    delete process.env.SUPPORT_EMAIL;
  });

  it("displays clickable mailto:hello@biznexpedia.com on ContactPage and PublicFooter with zero stale support@biznexpedia.com in src/", () => {
    const contactHtml = renderToStaticMarkup(React.createElement(ContactPage));
    expect(contactHtml).toContain("hello@biznexpedia.com");
    expect(contactHtml).toContain('href="mailto:hello@biznexpedia.com"');
    expect(contactHtml).not.toContain("support@biznexpedia.com");

    const footerHtml = renderToStaticMarkup(React.createElement(PublicFooter));
    expect(footerHtml).toContain("hello@biznexpedia.com");
    expect(footerHtml).toContain('href="mailto:hello@biznexpedia.com"');

    // Verify no stale support@biznexpedia.com exists anywhere in src/
    const srcDir = path.join(process.cwd(), "src");
    const walk = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const hits: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) hits.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          if (text.includes("support@biznexpedia.com")) hits.push(full);
        }
      }
      return hits;
    };
    expect(walk(srcDir)).toEqual([]);
  });

  it("calculates dynamic reading time for short, medium, long, HTML-noisy, and structured JSON articles", () => {
    // 1. Short article (< 200 words) -> minimum 1 minute
    expect(
      calculateReadingTime({
        title: "Quick Update",
        subtitle: "Short briefing note",
        contentHtml: "<p>concise insight on Indian MSME growth.</p>",
      })
    ).toBe(1);

    // 2. Medium article (~550 words, ignoring scripts/styles & decoding entities) -> 3 minutes
    const mediumBody =
      "<style>.x{color:red;}</style>" +
      "<script>console.log('ignored script words repeat ".repeat(20) +
      "');</script>" +
      "<h2>Section Heading</h2><p>" +
      "knowledge&nbsp;graph ".repeat(260) +
      "</p><ul><li>" +
      "benchmark insight ".repeat(14) +
      "</li></ul>";
    expect(
      calculateReadingTime({
        title: "Comprehensive MSME Export Guide",
        subtitle: "Introduction to regional manufacturing corridors",
        contentHtml: mediumBody,
      })
    ).toBe(3);

    // 3. Long article (~1450 words) -> 8 minutes
    expect(
      calculateReadingTime({
        title: "Deep Policy Whitepaper",
        contentHtml: `<article><p>${"infrastructure ".repeat(1450)}</p></article>`,
      })
    ).toBe(8);

    // 4. Structured rich-text JSON
    const structuredDoc = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "Overview Heading" }] },
        {
          type: "paragraph",
          content: [{ type: "text", text: "word ".repeat(420) }],
        },
      ],
    };
    expect(calculateReadingTime({ contentJson: structuredDoc })).toBe(3);
  });

  it("hydrates identical dynamic reading times across homepage listing sections and detail view even if stored DB value is 1", async () => {
    const longBody = `<p>${"scalable industrial strategy insight ".repeat(210)}</p>`; // ~840 words -> 5 min
    const expectedMinutes = calculateReadingTime({
      title: "India Industrial Scale",
      subtitle: "Manufacturing transformation",
      summary: "Summary note",
      contentHtml: longBody,
    });
    expect(expectedMinutes).toBeGreaterThanOrEqual(4);

    const staleRpcRow = {
      id: "art-long-1",
      slug: "india-industrial-scale",
      title: "India Industrial Scale",
      subtitle: "Manufacturing transformation",
      summary: "Summary note",
      cover_image_url: "",
      category_id: "cat-1",
      estimated_reading_minutes: 1, // Stale 1-min DB row
      is_featured: true,
      featured_rank: 1,
      published_at: "2026-12-20T00:00:00Z",
      updated_at: "2026-12-20T00:00:00Z",
      view_count: 50,
      rating_average: 4.8,
      rating_count: 5,
      review_count: 2,
      comment_count: 1,
      category_json: { id: "cat-1", slug: "business-economy", name: "Business & Economy", is_editors_pick: true },
      author_json: { display_name: "Editorial Desk", credentials: "Research", avatar_url: "" },
      tags_json: [],
    };

    mockCreateClient.mockReturnValue({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({ order: async () => ({ data: [], error: null }) }),
          order: () => ({
            limit: async () => ({ data: table === "article_tags" ? [] : [], error: null }),
          }),
        }),
      }),
      rpc: async (fn: string) => {
        if (fn === "get_public_articles") return { data: [staleRpcRow], error: null };
        if (fn === "get_public_article_by_slug") {
          return {
            data: [{ ...staleRpcRow, content_html: longBody, references_json: [], seo_title: "", seo_description: "" }],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });

    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          in: () => ({
            eq: () => ({
              eq: () => ({
                is: async () => ({
                  data: [
                    {
                      id: staleRpcRow.id,
                      title: staleRpcRow.title,
                      subtitle: staleRpcRow.subtitle,
                      summary: staleRpcRow.summary,
                      content_html: longBody,
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const home = await getArticlesHomepageData();
    const detail = await getPublishedArticleBySlug("india-industrial-scale");

    expect(home.featured[0]?.estimated_reading_minutes).toBe(expectedMinutes);
    expect(home.latest[0]?.estimated_reading_minutes).toBe(expectedMinutes);
    expect(home.popular[0]?.estimated_reading_minutes).toBe(expectedMinutes);
    expect(home.recommended[0]?.estimated_reading_minutes).toBe(expectedMinutes);
    expect(detail?.estimated_reading_minutes).toBe(expectedMinutes);

    const cardHtml = renderToStaticMarkup(
      React.createElement(ArticleCard, {
        article: home.latest[0] as PublicArticleSummary,
      })
    );
    const readerHtml = renderToStaticMarkup(
      React.createElement(ArticleReaderView, {
        article: detail as PublicArticleDetail,
      })
    );
    expect(cardHtml).toContain(`${expectedMinutes} min`);
    expect(readerHtml).toContain(`${expectedMinutes} min read`);
  });
});
