import { formatIstDateTime } from "@/lib/india/constants";
import type { ArticleCategory, ArticleRecord } from "@/types/database";

/**
 * Explicit PostgREST foreign-key hints are required on `public.articles` because:
 * - Both `category_id` (`articles_category_id_fkey`) and `subcategory_id` (`articles_subcategory_id_fkey`) reference `public.article_categories`.
 * - Both `author_id` (`articles_author_id_fkey`) and `published_by` (`articles_published_by_fkey`) reference `public.user_profiles`.
 */
export const ADMIN_ARTICLES_SELECT =
  "*, category:article_categories!articles_category_id_fkey(id, slug, name), subcategory:article_categories!articles_subcategory_id_fkey(id, slug, name), author_user:user_profiles!articles_author_id_fkey(id, full_name, email, avatar_url, account_type), author_profile:article_authors!articles_author_profile_id_fkey(id, display_name, slug, credentials, avatar_url, bio, is_approved_author, status)";

export interface AdminArticleAuthorUser {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  account_type?: "individual" | "business" | null;
}

export interface AdminArticleAuthorProfile {
  id: string;
  display_name: string | null;
  slug?: string | null;
  credentials?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  is_approved_author?: boolean | null;
  status?: string | null;
}

export interface AdminArticleRow extends ArticleRecord {
  subcategory?: Pick<ArticleCategory, "id" | "slug" | "name"> | Pick<ArticleCategory, "id" | "slug" | "name">[] | null;
  author_user?: AdminArticleAuthorUser | AdminArticleAuthorUser[] | null;
  author_profile?: AdminArticleAuthorProfile | AdminArticleAuthorProfile[] | null;
}

export interface AdminArticleStats {
  total: number;
  drafts: number;
  submitted: number;
  underReview: number;
  pendingReview: number;
  changesRequested: number;
  approved: number;
  scheduled: number;
  published: number;
  rejected: number;
  unpublished: number;
}

export interface AdminArticleFilterParams {
  editorial?: string;
  publication?: string;
  scheduled?: string;
  category?: string;
  submittedDate?: string;
  q?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export function unwrapSingleRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export function getArticleDisplayAuthor(article: AdminArticleRow): {
  name: string;
  email: string;
  avatarUrl: string;
  credentials: string;
  bio: string;
  slug: string;
  accountType: "individual" | "business";
  isApprovedAuthor: boolean;
  authorStatus: string;
} {
  const user = unwrapSingleRelation(article.author_user);
  const profile = unwrapSingleRelation(article.author_profile);
  return {
    name:
      profile?.display_name?.trim() ||
      user?.full_name?.trim() ||
      user?.email?.split("@")[0] ||
      "BizNexpedia Contributor",
    email: user?.email?.trim() || "",
    avatarUrl: profile?.avatar_url?.trim() || user?.avatar_url?.trim() || "",
    credentials: profile?.credentials?.trim() || "",
    bio: profile?.bio?.trim() || "",
    slug: profile?.slug?.trim() || "",
    accountType: user?.account_type === "business" ? "business" : "individual",
    isApprovedAuthor: Boolean(profile?.is_approved_author),
    authorStatus: profile?.status ?? (profile?.is_approved_author ? "approved" : "standard"),
  };
}

export function toIstDateKey(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  // Format reliably as YYYY-MM-DD in Asia/Kolkata timezone
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function computeAdminArticleStats(articles: AdminArticleRow[]): AdminArticleStats {
  let drafts = 0;
  let submitted = 0;
  let underReview = 0;
  let changesRequested = 0;
  let approved = 0;
  let scheduled = 0;
  let published = 0;
  let rejected = 0;
  let unpublished = 0;

  for (const a of articles) {
    if (a.editorial_status === "draft") drafts += 1;
    else if (a.editorial_status === "submitted") submitted += 1;
    else if (a.editorial_status === "under_review") underReview += 1;
    else if (a.editorial_status === "changes_requested") changesRequested += 1;
    else if (a.editorial_status === "approved") approved += 1;
    else if (a.editorial_status === "rejected") rejected += 1;

    if (a.publication_status === "published") published += 1;
    else if (a.publication_status === "unpublished") unpublished += 1;

    if (a.is_scheduled && a.publication_status !== "published") scheduled += 1;
  }

  return {
    total: articles.length,
    drafts,
    submitted,
    underReview,
    pendingReview: submitted + underReview,
    changesRequested,
    approved,
    scheduled,
    published,
    rejected,
    unpublished,
  };
}

export function filterAndPaginateAdminArticles(
  articles: AdminArticleRow[],
  params: AdminArticleFilterParams
): {
  filtered: AdminArticleRow[];
  paginated: AdminArticleRow[];
  totalFiltered: number;
  page: number;
  pageSize: number;
  totalPages: number;
} {
  const { editorial, publication, scheduled, category, submittedDate, q, sort } = params;
  const pageSize = Math.max(1, Math.min(Number(params.pageSize ?? 20), 100));

  const filtered = articles.filter((a) => {
    if (editorial === "pending_review") {
      if (a.editorial_status !== "submitted" && a.editorial_status !== "under_review") {
        return false;
      }
    } else if (editorial && a.editorial_status !== editorial) {
      return false;
    }

    if (publication && a.publication_status !== publication) return false;
    if (scheduled === "1" && !(a.is_scheduled && a.publication_status !== "published")) return false;

    const cat = unwrapSingleRelation(a.category);
    const subcat = unwrapSingleRelation(a.subcategory);
    if (category && category.trim()) {
      const target = category.trim();
      if (
        cat?.slug !== target &&
        cat?.id !== target &&
        subcat?.slug !== target &&
        subcat?.id !== target
      ) {
        return false;
      }
    }

    if (submittedDate && submittedDate.trim()) {
      const targetDate = submittedDate.trim();
      if (toIstDateKey(a.created_at) !== targetDate && toIstDateKey(a.updated_at) !== targetDate) {
        return false;
      }
    }

    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      const author = getArticleDisplayAuthor(a);
      const matches =
        a.title.toLowerCase().includes(term) ||
        a.slug.toLowerCase().includes(term) ||
        author.name.toLowerCase().includes(term) ||
        author.email.toLowerCase().includes(term) ||
        (cat?.name ?? "").toLowerCase().includes(term);
      if (!matches) return false;
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "oldest") {
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    }
    if (sort === "newest") {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });

  const totalFiltered = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const rawPage = Number(params.page ?? 1);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(Math.floor(rawPage), totalPages)) : 1;
  const offset = (page - 1) * pageSize;

  return {
    filtered: sorted,
    paginated: sorted.slice(offset, offset + pageSize),
    totalFiltered,
    page,
    pageSize,
    totalPages,
  };
}

export function formatScheduledLabel(scheduledFor: string | null | undefined): string {
  if (!scheduledFor) return "";
  return formatIstDateTime(scheduledFor);
}
