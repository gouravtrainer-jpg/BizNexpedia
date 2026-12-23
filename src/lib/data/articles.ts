import { calculateReadingTime } from "@/lib/articles/sanitize";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/utils";
import type {
  ArticleAuthorInfo,
  ArticleCategory,
  ArticleCommentDisplay,
  ArticleReference,
  ArticleReviewDisplay,
  ArticleTag,
  PublicArticleDetail,
  PublicArticleSummary,
  PublicAuthorProfile,
} from "@/types/database";

export const DEFAULT_ARTICLE_CATEGORIES: ArticleCategory[] = [
  {
    id: "art-cat-leadership",
    slug: "leadership-insights",
    name: "Leadership & Profiles",
    description: "Deep dives into founders, policymakers, researchers, and domain pioneers across India.",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "art-cat-business",
    slug: "business-economy",
    name: "Business & Economy",
    description: "Case studies, MSME growth stories, industrial trends, and market analyses.",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "art-cat-brands",
    slug: "brands-innovation",
    name: "Brands & Innovation",
    description: "How homegrown Indian consumer and B2B brands build trust, craft, and scale.",
    sort_order: 3,
    is_active: true,
  },
  {
    id: "art-cat-org",
    slug: "organisations-policy",
    name: "Organisations & Policy",
    description: "Civic initiatives, chambers of commerce, NGOs, and governance research.",
    sort_order: 4,
    is_active: true,
  },
  {
    id: "art-cat-inst",
    slug: "institutions-education",
    name: "Institutions & Research",
    description: "Universities, think tanks, healthcare centres, and academic breakthroughs.",
    sort_order: 5,
    is_active: true,
  },
];

interface PublicArticleRpcRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  cover_image_url: string;
  category_id: string | null;
  estimated_reading_minutes: number;
  is_featured: boolean;
  featured_rank: number | null;
  published_at: string | null;
  updated_at: string;
  view_count: number;
  rating_average: number;
  rating_count: number;
  review_count: number;
  comment_count: number;
  category_json: Pick<ArticleCategory, "id" | "slug" | "name"> | null;
  author_json: ArticleAuthorInfo | null;
  tags_json: ArticleTag[] | null;
  total_count?: number;
}

function mapSummary(row: PublicArticleRpcRow): PublicArticleSummary {
  const catJson = row.category_json as
    | (Pick<ArticleCategory, "id" | "slug" | "name"> & {
        is_editors_pick?: boolean;
        og_image_url?: string;
        subcategory?: Pick<ArticleCategory, "id" | "slug" | "name"> | null;
      })
    | null;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle ?? "",
    summary: row.summary ?? "",
    cover_image_url: row.cover_image_url ?? "",
    category_id: row.category_id,
    estimated_reading_minutes: Number(row.estimated_reading_minutes ?? 1),
    is_featured: Boolean(row.is_featured),
    is_editors_pick: Boolean(catJson?.is_editors_pick),
    featured_rank: row.featured_rank ?? null,
    published_at: row.published_at,
    updated_at: row.updated_at,
    view_count: Number(row.view_count ?? 0),
    rating_average: Number(row.rating_average ?? 0),
    rating_count: Number(row.rating_count ?? 0),
    review_count: Number(row.review_count ?? 0),
    comment_count: Number(row.comment_count ?? 0),
    category: catJson?.id ? { id: catJson.id, slug: catJson.slug, name: catJson.name } : null,
    subcategory: catJson?.subcategory ?? null,
    author: row.author_json ?? { display_name: "BizNexpedia Editorial", credentials: "", avatar_url: "" },
    tags: Array.isArray(row.tags_json) ? row.tags_json : [],
  };
}

/**
 * Hydrates reading times dynamically from actual stored article content
 * (title, subtitle, summary, content_html) so listing cards and detail pages
 * always reflect true article length without needing a schema migration.
 */
async function hydrateReadingTimesForSummaries(
  groups: PublicArticleSummary[][]
): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;

  const ids = Array.from(
    new Set(groups.flat().map((item) => item.id).filter(Boolean))
  );
  if (ids.length === 0) return;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("articles")
      .select("id, title, subtitle, summary, content_html")
      .in("id", ids)
      .eq("editorial_status", "approved")
      .eq("publication_status", "published")
      .is("deleted_at", null);

    if (error || !Array.isArray(data)) return;

    const minutesById = new Map<string, number>();
    for (const row of data as Array<{
      id: string;
      title?: string | null;
      subtitle?: string | null;
      summary?: string | null;
      content_html?: string | null;
    }>) {
      minutesById.set(
        row.id,
        calculateReadingTime({
          title: row.title,
          subtitle: row.subtitle,
          summary: row.summary,
          contentHtml: row.content_html,
        })
      );
    }

    for (const list of groups) {
      for (const item of list) {
        const computed = minutesById.get(item.id);
        if (computed !== undefined) {
          item.estimated_reading_minutes = computed;
        }
      }
    }
  } catch {
    // Graceful fallback to RPC column value if admin read is unavailable
  }
}

export async function getActiveArticleCategories(): Promise<ArticleCategory[]> {
  if (!isSupabaseConfigured()) return DEFAULT_ARTICLE_CATEGORIES;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("article_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error || !data || data.length === 0) return DEFAULT_ARTICLE_CATEGORIES;
    return data as ArticleCategory[];
  } catch {
    return DEFAULT_ARTICLE_CATEGORIES;
  }
}

export async function getArticleTags(): Promise<ArticleTag[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("article_tags")
      .select("id, slug, name")
      .order("name", { ascending: true })
      .limit(50);
    if (error || !data) return [];
    return data as ArticleTag[];
  } catch {
    return [];
  }
}

export async function getArticlesHomepageData(): Promise<{
  featured: PublicArticleSummary[];
  editorsPicks: PublicArticleSummary[];
  latest: PublicArticleSummary[];
  popular: PublicArticleSummary[];
  recommended: PublicArticleSummary[];
  popularAuthors: Array<{
    id: string;
    slug: string;
    display_name: string;
    credentials: string;
    bio: string;
    avatar_url: string;
    areas_of_expertise: string;
    published_count: number;
    total_views: number;
  }>;
  categories: ArticleCategory[];
  tags: ArticleTag[];
}> {
  const [categories, tags] = await Promise.all([
    getActiveArticleCategories(),
    getArticleTags(),
  ]);

  if (!isSupabaseConfigured()) {
    return {
      featured: [],
      editorsPicks: [],
      latest: [],
      popular: [],
      recommended: [],
      popularAuthors: [],
      categories,
      tags,
    };
  }

  try {
    const supabase = await createClient();
    const [featuredRes, latestRes, popularRes, topRatedRes, authorsRes] = await Promise.all([
      supabase.rpc("get_public_articles", {
        p_featured_only: true,
        p_sort: "featured_rank",
        p_limit: 4,
        p_offset: 0,
      }),
      supabase.rpc("get_public_articles", {
        p_sort: "recent",
        p_limit: 12,
        p_offset: 0,
      }),
      supabase.rpc("get_public_articles", {
        p_sort: "popular",
        p_limit: 6,
        p_offset: 0,
      }),
      supabase.rpc("get_public_articles", {
        p_sort: "top_rated",
        p_limit: 4,
        p_offset: 0,
      }),
      supabase.rpc("get_popular_article_authors", {
        p_limit: 6,
      }),
    ]);

    const latestMapped = ((latestRes.data ?? []) as PublicArticleRpcRow[]).map(mapSummary);
    const featured = ((featuredRes.data ?? []) as PublicArticleRpcRow[]).map(mapSummary);
    const editorsPicks = latestMapped.filter((a) => a.is_editors_pick).slice(0, 4);
    const latest = latestMapped.slice(0, 6);
    const popular = ((popularRes.data ?? []) as PublicArticleRpcRow[]).map(mapSummary);
    const recommended = ((topRatedRes.data ?? []) as PublicArticleRpcRow[]).map(mapSummary);

    await hydrateReadingTimesForSummaries([
      featured,
      editorsPicks,
      latest,
      popular,
      recommended,
    ]);

    return {
      featured,
      editorsPicks,
      latest,
      popular,
      recommended,
      popularAuthors: (authorsRes.data ?? []) as Array<{
        id: string;
        slug: string;
        display_name: string;
        credentials: string;
        bio: string;
        avatar_url: string;
        areas_of_expertise: string;
        published_count: number;
        total_views: number;
      }>,
      categories,
      tags,
    };
  } catch {
    return {
      featured: [],
      editorsPicks: [],
      latest: [],
      popular: [],
      recommended: [],
      popularAuthors: [],
      categories,
      tags,
    };
  }
}

export async function getPublicAuthorProfileBySlug(
  slug: string
): Promise<PublicAuthorProfile | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_author_profile", {
      p_slug: slug,
    });
    const row = (Array.isArray(data) ? data[0] : data) as
      | (Omit<PublicAuthorProfile, "portfolio_urls" | "published_count" | "total_views"> & {
          portfolio_urls?: unknown;
          published_count?: number;
          total_views?: number;
        })
      | undefined;

    if (error || !row) return null;
    return {
      ...row,
      portfolio_urls: Array.isArray(row.portfolio_urls)
        ? row.portfolio_urls.map(String)
        : [],
      published_count: Number(row.published_count ?? 0),
      total_views: Number(row.total_views ?? 0),
    };
  } catch {
    return null;
  }
}

export async function getPublishedArticlesByAuthorSlug(
  authorSlug: string,
  page = 1,
  pageSize = 9
): Promise<{ items: PublicArticleSummary[]; total: number; page: number; pageSize: number }> {
  const safePage = Math.max(1, page);
  const safeSize = Math.min(24, Math.max(6, pageSize));
  if (!isSupabaseConfigured()) {
    return { items: [], total: 0, page: safePage, pageSize: safeSize };
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_articles_by_author", {
      p_author_slug: authorSlug,
      p_limit: safeSize,
      p_offset: (safePage - 1) * safeSize,
    });
    if (error || !data) {
      return { items: [], total: 0, page: safePage, pageSize: safeSize };
    }
    const rows = data as PublicArticleRpcRow[];
    const total = rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;
    const items = rows.map(mapSummary);
    await hydrateReadingTimesForSummaries([items]);
    return { items, total, page: safePage, pageSize: safeSize };
  } catch {
    return { items: [], total: 0, page: safePage, pageSize: safeSize };
  }
}

export async function searchPublishedArticles(filters: {
  q?: string;
  categorySlug?: string;
  tagSlug?: string;
  sort?: "recent" | "popular" | "top_rated" | "featured_first";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: PublicArticleSummary[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(24, Math.max(6, filters.pageSize ?? 9));

  if (!isSupabaseConfigured()) {
    return { items: [], total: 0, page, pageSize };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_articles", {
      p_query: filters.q?.trim() || null,
      p_category_slug: filters.categorySlug && filters.categorySlug !== "all" ? filters.categorySlug : null,
      p_tag_slug: filters.tagSlug?.trim() || null,
      p_featured_only: false,
      p_sort: filters.sort ?? "recent",
      p_limit: pageSize,
      p_offset: (page - 1) * pageSize,
    });

    if (error || !data) {
      return { items: [], total: 0, page, pageSize };
    }

    const rows = data as PublicArticleRpcRow[];
    const total = rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;
    const items = rows.map(mapSummary);
    await hydrateReadingTimesForSummaries([items]);

    return {
      items,
      total,
      page,
      pageSize,
    };
  } catch {
    return { items: [], total: 0, page, pageSize };
  }
}

export async function getPublishedArticleBySlug(
  slug: string
): Promise<PublicArticleDetail | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_article_by_slug", {
      p_slug: slug,
    });

    const row = (Array.isArray(data) ? data[0] : data) as
      | (PublicArticleRpcRow & {
          content_html: string;
          references_json: ArticleReference[];
          seo_title: string;
          seo_description: string;
        })
      | undefined;

    if (error || !row) return null;

    const mappedSummary = mapSummary(row);
    const contentHtml = row.content_html ?? "";
    const dynamicReadingMinutes = calculateReadingTime({
      title: row.title,
      subtitle: row.subtitle,
      summary: row.summary,
      contentHtml,
    });

    return {
      ...mappedSummary,
      estimated_reading_minutes: dynamicReadingMinutes,
      content_html: contentHtml,
      references_json: Array.isArray(row.references_json) ? row.references_json : [],
      og_image_url:
        ((row.category_json as { og_image_url?: string } | null)?.og_image_url) ?? "",
      seo_title: row.seo_title ?? "",
      seo_description: row.seo_description ?? "",
    };
  } catch {
    return null;
  }
}

export async function getRelatedPublishedArticles(
  articleId: string,
  categorySlug?: string | null
): Promise<PublicArticleSummary[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const res = await searchPublishedArticles({
      categorySlug: categorySlug || undefined,
      sort: "recent",
      pageSize: 6,
    });
    return res.items.filter((a) => a.id !== articleId).slice(0, 3);
  } catch {
    return [];
  }
}

export async function getArticleEngagementData(
  articleId: string,
  currentUserId?: string | null
): Promise<{
  reviews: ArticleReviewDisplay[];
  comments: ArticleCommentDisplay[];
  myRating: { rating: number; title: string; body: string } | null;
}> {
  if (!isSupabaseConfigured()) {
    return { reviews: [], comments: [], myRating: null };
  }

  try {
    const supabase = await createClient();
    const [reviewsRes, commentsRes, myRatingRes, myReviewRes] = await Promise.all([
      supabase.rpc("get_public_article_reviews", {
        p_article_id: articleId,
        p_limit: 50,
      }),
      supabase.rpc("get_public_article_comments", {
        p_article_id: articleId,
        p_limit: 200,
      }),
      currentUserId
        ? supabase
            .from("article_ratings")
            .select("rating")
            .eq("article_id", articleId)
            .eq("user_id", currentUserId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      currentUserId
        ? supabase
            .from("article_reviews")
            .select("rating, title, body")
            .eq("article_id", articleId)
            .eq("user_id", currentUserId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const reviews = ((reviewsRes.data ?? []) as ArticleReviewDisplay[]).map((r) => ({
      ...r,
      rating: Number(r.rating),
    }));

    const comments = (commentsRes.data ?? []) as ArticleCommentDisplay[];

    const myRatingVal = (myRatingRes.data as { rating?: number } | null)?.rating;
    const myReviewVal = myReviewRes.data as { rating?: number; title?: string; body?: string } | null;

    return {
      reviews,
      comments,
      myRating: myRatingVal
        ? {
            rating: Number(myRatingVal),
            title: myReviewVal?.title ?? "",
            body: myReviewVal?.body ?? "",
          }
        : null,
    };
  } catch {
    return { reviews: [], comments: [], myRating: null };
  }
}

export async function canUserAuthorArticles(userId: string, isEditorialStaff: boolean): Promise<{
  allowed: boolean;
  isApprovedExternalAuthor: boolean;
  authorProfileId: string | null;
}> {
  if (!isSupabaseConfigured()) {
    return { allowed: false, isApprovedExternalAuthor: false, authorProfileId: null };
  }

  let db;
  try {
    db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
  } catch {
    db = await createClient();
  }

  const [{ data: authorRow }, { data: settingRow }] = await Promise.all([
    db
      .from("article_authors")
      .select("id, is_approved_author, status")
      .eq("user_id", userId)
      .maybeSingle(),
    db
      .from("admin_settings")
      .select("setting_value")
      .eq("setting_key", "article_module_config")
      .maybeSingle(),
  ]);

  const allowApprovedAuthors =
    (settingRow?.setting_value as { allow_approved_authors?: boolean } | null)
      ?.allow_approved_authors ?? true;

  const authorStatus = (authorRow as { status?: string } | null)?.status;
  const isApprovedExternalAuthor = Boolean(
    allowApprovedAuthors &&
      authorRow?.is_approved_author &&
      (!authorStatus || authorStatus === "approved")
  );

  return {
    allowed: isEditorialStaff || isApprovedExternalAuthor,
    isApprovedExternalAuthor,
    authorProfileId: authorRow?.id ?? null,
  };
}
