import type { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://biznexpedia.com";

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/explore`, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/articles`, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/services`, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/pricing`, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/contact`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/about`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/privacy`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${baseUrl}/terms`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${baseUrl}/refund-policy`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${baseUrl}/cancellation-policy`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${baseUrl}/disclaimer`, changeFrequency: "yearly", priority: 0.4 },
    ...DEFAULT_CATEGORIES.map((cat) => ({
      url: `${baseUrl}/categories/${cat.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];

  if (!isSupabaseConfigured()) {
    return staticRoutes;
  }

  try {
    const supabase = await createClient();
    const [{ data: profiles }, { data: articles }, { data: artCategories }, { data: authors }] = await Promise.all([
      supabase.rpc("get_public_profiles", {
        p_sort: "recent",
        p_limit: 1000,
        p_offset: 0,
      }),
      supabase.rpc("get_public_articles", {
        p_sort: "recent",
        p_limit: 500,
        p_offset: 0,
      }),
      supabase.from("article_categories").select("slug").eq("is_active", true),
      supabase.rpc("get_popular_article_authors", { p_limit: 50 }),
    ]);

    const profileRoutes: MetadataRoute.Sitemap = (
      (profiles ?? []) as Array<{ slug: string; updated_at: string }>
    ).map((p) => ({
      url: `${baseUrl}/profiles/${p.slug}`,
      lastModified: new Date(p.updated_at),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    const articleRoutes: MetadataRoute.Sitemap = (
      (articles ?? []) as Array<{ slug: string; updated_at: string }>
    ).map((a) => ({
      url: `${baseUrl}/articles/${a.slug}`,
      lastModified: new Date(a.updated_at),
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const articleCatRoutes: MetadataRoute.Sitemap = (
      (artCategories ?? []) as Array<{ slug: string }>
    ).map((c) => ({
      url: `${baseUrl}/articles/category/${c.slug}`,
      changeFrequency: "daily",
      priority: 0.75,
    }));

    const authorRoutes: MetadataRoute.Sitemap = (
      (authors ?? []) as Array<{ slug: string }>
    )
      .filter((a) => Boolean(a.slug))
      .map((a) => ({
        url: `${baseUrl}/articles/author/${a.slug}`,
        changeFrequency: "weekly",
        priority: 0.7,
      }));

    return [
      ...staticRoutes,
      ...profileRoutes,
      ...articleCatRoutes,
      ...authorRoutes,
      ...articleRoutes,
    ];
  } catch {
    return staticRoutes;
  }
}
