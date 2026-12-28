import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";
import type { Category, PublicProfileSummary } from "@/types/database";

interface PublicProfileRpcRow {
  id: string;
  biznex_id: string;
  slug: string;
  category_id: string;
  display_name: string;
  tagline: string;
  overview: string;
  primary_industry_or_role: string;
  city: string;
  state: string;
  country: string;
  logo_url: string;
  cover_url: string;
  verification_status: PublicProfileSummary["verification_status"];
  is_featured: boolean;
  featured_rank: number | null;
  published_at: string | null;
  view_count: number;
  updated_at: string;
  category_json: Category | null;
  total_count: number;
}

function mapRpcRowToSummary(row: PublicProfileRpcRow): PublicProfileSummary {
  return {
    id: row.id,
    biznex_id: row.biznex_id,
    slug: row.slug,
    category_id: row.category_id,
    display_name: row.display_name,
    tagline: row.tagline,
    overview: row.overview,
    primary_industry_or_role: row.primary_industry_or_role,
    city: row.city,
    state: row.state,
    country: row.country,
    logo_url: row.logo_url,
    cover_url: row.cover_url,
    verification_status: row.verification_status,
    is_featured: row.is_featured,
    published_at: row.published_at,
    view_count: Number(row.view_count ?? 0),
    category: row.category_json ?? undefined,
  };
}

export async function getActiveCategories(): Promise<Category[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) return [];
    return (data as Category[]) ?? [];
  } catch {
    return [];
  }
}

export async function getHomepageDiscoveryData(): Promise<{
  featured: PublicProfileSummary[];
  recent: PublicProfileSummary[];
  popular: PublicProfileSummary[];
  featuredBusinessesAndBrands: PublicProfileSummary[];
  categoryCounts: Record<string, number>;
}> {
  if (!isSupabaseConfigured()) {
    return {
      featured: [],
      recent: [],
      popular: [],
      featuredBusinessesAndBrands: [],
      categoryCounts: {},
    };
  }

  try {
    const supabase = await createClient();

    const [featuredRes, recentRes, popularRes, bizBrandRes, catCountsRes] =
      await Promise.all([
        supabase.rpc("get_public_profiles", {
          p_featured_only: true,
          p_sort: "featured_rank",
          p_limit: 6,
          p_offset: 0,
        }),
        supabase.rpc("get_public_profiles", {
          p_sort: "recent",
          p_limit: 6,
          p_offset: 0,
        }),
        supabase.rpc("get_public_profiles", {
          p_sort: "view_count",
          p_limit: 6,
          p_offset: 0,
        }),
        supabase.rpc("get_public_profiles", {
          p_category_slugs: ["business", "brand"],
          p_sort: "featured_first",
          p_limit: 6,
          p_offset: 0,
        }),
        supabase.rpc("get_published_category_counts"),
      ]);

    const toSummaries = (rows: unknown[] | null) =>
      ((rows ?? []) as PublicProfileRpcRow[]).map(mapRpcRowToSummary);

    const categoryCounts: Record<string, number> = {};
    for (const row of (catCountsRes.data ?? []) as Array<{
      slug: string;
      published_count: number;
    }>) {
      if (row.slug) {
        categoryCounts[row.slug] = Number(row.published_count ?? 0);
      }
    }

    return {
      featured: toSummaries(featuredRes.data),
      recent: toSummaries(recentRes.data),
      popular: toSummaries(popularRes.data),
      featuredBusinessesAndBrands: toSummaries(bizBrandRes.data),
      categoryCounts,
    };
  } catch {
    return {
      featured: [],
      recent: [],
      popular: [],
      featuredBusinessesAndBrands: [],
      categoryCounts: {},
    };
  }
}

export interface SearchFilters {
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  industry?: string;
  verifiedOnly?: boolean;
  sort?: "featured_first" | "recent" | "view_count";
  page?: number;
  pageSize?: number;
}

export async function getPublishedCategoryCountsMap(): Promise<Record<string, number>> {
  if (!isSupabaseConfigured()) return {};
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_published_category_counts");
    if (error) return {};
    const counts: Record<string, number> = {};
    for (const row of (data ?? []) as Array<{ slug: string; published_count: number }>) {
      if (row.slug) {
        counts[row.slug] = Number(row.published_count ?? 0);
      }
    }
    return counts;
  } catch {
    return {};
  }
}

export async function getRelatedPublishedProfiles(
  categorySlug: string,
  excludeProfileId: string,
  limit = 3
): Promise<PublicProfileSummary[]> {
  if (!isSupabaseConfigured() || !categorySlug) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_profiles", {
      p_category_slug: categorySlug,
      p_sort: "featured_first",
      p_limit: limit + 2,
      p_offset: 0,
    });
    if (error) return [];
    return ((data ?? []) as PublicProfileRpcRow[])
      .map(mapRpcRowToSummary)
      .filter((item) => item.id !== excludeProfileId)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function searchPublishedProfiles(filters: SearchFilters): Promise<{
  items: PublicProfileSummary[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(30, Math.max(6, filters.pageSize ?? 12));

  if (!isSupabaseConfigured()) {
    return { items: [], total: 0, page, pageSize };
  }

  try {
    const supabase = await createClient();
    const offset = (page - 1) * pageSize;

    const { data, error } = await supabase.rpc("get_public_profiles", {
      p_query: filters.q?.trim() || null,
      p_category_slug: filters.category && filters.category !== "all" ? filters.category : null,
      p_city: filters.city?.trim() || null,
      p_state: filters.state && filters.state !== "all" ? filters.state : null,
      p_industry: filters.industry?.trim() || null,
      p_verified_only: Boolean(filters.verifiedOnly),
      p_sort: filters.sort || "featured_first",
      p_limit: pageSize,
      p_offset: offset,
    });

    if (error) {
      return { items: [], total: 0, page, pageSize };
    }

    const rows = (data ?? []) as PublicProfileRpcRow[];
    const total = rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;

    return {
      items: rows.map(mapRpcRowToSummary),
      total,
      page,
      pageSize,
    };
  } catch {
    return { items: [], total: 0, page, pageSize };
  }
}
