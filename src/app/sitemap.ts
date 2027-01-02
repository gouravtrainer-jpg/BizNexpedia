import type { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { getActiveArticleCategories } from "@/lib/data/articles";
import { getSiteUrl } from "@/lib/seo";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function fetchAllPublicProfileUrls(
  baseUrl: string,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<MetadataRoute.Sitemap> {
  const pageSize = 1000;
  const routes: MetadataRoute.Sitemap = [];
  for (let offset = 0; offset < 20_000; offset += pageSize) {
    const { data, error } = await supabase.rpc("get_public_profiles", {
      p_sort: "recent",
      p_limit: pageSize,
      p_offset: offset,
    });
    if (error || !data || data.length === 0) break;
    const rows = data as Array<{ slug: string; updated_at: string }>;
    for (const p of rows) {
      if (!p.slug) continue;
      routes.push({
        url: `${baseUrl}/profiles/${p.slug}`,
        lastModified: p.updated_at ? new Date(p.updated_at) : undefined,
        changeFrequency: "weekly",
        priority: 0.75,
      });
    }
    if (rows.length < pageSize) break;
  }
  return routes;
}

async function fetchAllPublicArticleUrls(
  baseUrl: string,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<MetadataRoute.Sitemap> {
  const pageSize = 500;
  const routes: MetadataRoute.Sitemap = [];
  for (let offset = 0; offset < 10_000; offset += pageSize) {
    const { data, error } = await supabase.rpc("get_public_articles", {
      p_sort: "recent",
      p_limit: pageSize,
      p_offset: offset,
    });
    if (error || !data || data.length === 0) break;
    const rows = data as Array<{ slug: string; updated_at: string }>;
    for (const a of rows) {
      if (!a.slug) continue;
      routes.push({
        url: `${baseUrl}/articles/${a.slug}`,
        lastModified: a.updated_at ? new Date(a.updated_at) : undefined,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
    if (rows.length < pageSize) break;
  }
  return routes;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();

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
    const [profileRoutes, articleRoutes, artCategories, authorsRes, dbCategories] =
      await Promise.all([
        fetchAllPublicProfileUrls(baseUrl, supabase),
        fetchAllPublicArticleUrls(baseUrl, supabase),
        getActiveArticleCategories(),
        supabase.rpc("get_popular_article_authors", { p_limit: 200 }),
        (async () => {
          try {
            const admin = createAdminClient();
            const { data } = await admin
              .from("categories")
              .select("slug")
              .eq("is_active", true);
            return (data ?? []) as Array<{ slug: string }>;
          } catch {
            return [] as Array<{ slug: string }>;
          }
        })(),
      ]);

    const seenCategorySlugs = new Set(DEFAULT_CATEGORIES.map((c) => c.slug));
    const extraCategoryRoutes: MetadataRoute.Sitemap = dbCategories
      .filter((c) => c.slug && !seenCategorySlugs.has(c.slug as never))
      .map((c) => ({
        url: `${baseUrl}/categories/${c.slug}`,
        changeFrequency: "daily" as const,
        priority: 0.8,
      }));

    const articleCatRoutes: MetadataRoute.Sitemap = artCategories.map((c) => ({
      url: `${baseUrl}/articles/category/${c.slug}`,
      changeFrequency: "daily",
      priority: 0.75,
    }));

    const authorRoutes: MetadataRoute.Sitemap = (
      (authorsRes.data ?? []) as Array<{ slug: string }>
    )
      .filter((a) => Boolean(a.slug))
      .map((a) => ({
        url: `${baseUrl}/articles/author/${a.slug}`,
        changeFrequency: "weekly",
        priority: 0.7,
      }));

    return [
      ...staticRoutes,
      ...extraCategoryRoutes,
      ...profileRoutes,
      ...articleCatRoutes,
      ...authorRoutes,
      ...articleRoutes,
    ];
  } catch {
    return staticRoutes;
  }
}
