import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";
import type {
  ArticleMonetizationConfig,
  ArticleSubscriptionRecord,
} from "@/types/database";

export const DEFAULT_ARTICLE_MONETIZATION_CONFIG: ArticleMonetizationConfig = {
  author_plan_enabled: true,
  author_plan_amount_paise: 149900,
  author_plan_validity_days: 365,
  grace_period_days: 7,
  max_images_per_article: 10,
  max_image_size_bytes: 5 * 1024 * 1024,
  max_author_storage_bytes: 500 * 1024 * 1024,
  require_paid_for_author_uploads: true,
};

export interface AuthorMediaEntitlement {
  canAuthorArticles: boolean;
  canUploadMedia: boolean;
  isEditorialStaff: boolean;
  isApprovedAuthor: boolean;
  authorStatus: string | null;
  hasActivePaidSubscription: boolean;
  inGracePeriod: boolean;
  activeSubscription: ArticleSubscriptionRecord | null;
  graceEndsAt: string | null;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  maxImagesPerArticle: number;
  maxImageSizeBytes: number;
  config: ArticleMonetizationConfig;
  uploadDenialReason: string | null;
}

export async function getArticleMonetizationConfig(
  client?: SupabaseClient
): Promise<ArticleMonetizationConfig> {
  if (!isSupabaseConfigured()) return DEFAULT_ARTICLE_MONETIZATION_CONFIG;

  try {
    const db =
      client ??
      (process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient());
    const { data } = await db
      .from("admin_settings")
      .select("setting_value")
      .eq("setting_key", "article_monetization_config")
      .maybeSingle();

    const raw = (data?.setting_value ?? {}) as Partial<ArticleMonetizationConfig>;
    return {
      author_plan_enabled: raw.author_plan_enabled ?? true,
      author_plan_amount_paise: Number(raw.author_plan_amount_paise ?? 149900),
      author_plan_validity_days: Number(raw.author_plan_validity_days ?? 365),
      grace_period_days: Number(raw.grace_period_days ?? 7),
      max_images_per_article: Number(raw.max_images_per_article ?? 10),
      max_image_size_bytes: Number(raw.max_image_size_bytes ?? 5 * 1024 * 1024),
      max_author_storage_bytes: Number(raw.max_author_storage_bytes ?? 500 * 1024 * 1024),
      require_paid_for_author_uploads: raw.require_paid_for_author_uploads ?? true,
    };
  } catch {
    return DEFAULT_ARTICLE_MONETIZATION_CONFIG;
  }
}

export function isSubscriptionWithinGrace(
  sub: Pick<ArticleSubscriptionRecord, "status" | "ends_at">,
  graceDays: number,
  now = new Date()
): { valid: boolean; inGracePeriod: boolean; graceEndsAt: string } {
  const endMs = new Date(sub.ends_at).getTime();
  const graceMs = endMs + Math.max(0, graceDays) * 86400_000;
  const graceEndsAt = new Date(graceMs).toISOString();

  if (sub.status === "cancelled" || sub.status === "expired") {
    return { valid: false, inGracePeriod: false, graceEndsAt };
  }

  const nowMs = now.getTime();
  if (nowMs <= endMs) {
    return { valid: true, inGracePeriod: false, graceEndsAt };
  }
  if (nowMs <= graceMs) {
    return { valid: true, inGracePeriod: true, graceEndsAt };
  }
  return { valid: false, inGracePeriod: false, graceEndsAt };
}

export async function getAuthorMediaEntitlement(
  userId: string,
  isEditorialStaff: boolean,
  client?: SupabaseClient
): Promise<AuthorMediaEntitlement> {
  const config = await getArticleMonetizationConfig(client);

  if (!isSupabaseConfigured()) {
    return {
      canAuthorArticles: false,
      canUploadMedia: false,
      isEditorialStaff,
      isApprovedAuthor: false,
      authorStatus: null,
      hasActivePaidSubscription: false,
      inGracePeriod: false,
      activeSubscription: null,
      graceEndsAt: null,
      storageUsedBytes: 0,
      storageQuotaBytes: config.max_author_storage_bytes,
      maxImagesPerArticle: config.max_images_per_article,
      maxImageSizeBytes: config.max_image_size_bytes,
      config,
      uploadDenialReason: "Database not configured.",
    };
  }

  const db =
    client ??
    (process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient());

  const [{ data: authorRow }, { data: moduleCfgRow }] = await Promise.all([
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

  const allowExternal =
    (moduleCfgRow?.setting_value as { allow_approved_authors?: boolean } | null)
      ?.allow_approved_authors ?? true;

  const authorStatus = (authorRow as { status?: string } | null)?.status ?? null;
  const isApprovedAuthor = Boolean(
    allowExternal &&
      authorRow?.is_approved_author &&
      (!authorStatus || authorStatus === "approved")
  );
  const canAuthorArticles = isEditorialStaff || isApprovedAuthor;

  if (!canAuthorArticles) {
    return {
      canAuthorArticles: false,
      canUploadMedia: false,
      isEditorialStaff,
      isApprovedAuthor: false,
      authorStatus,
      hasActivePaidSubscription: false,
      inGracePeriod: false,
      activeSubscription: null,
      graceEndsAt: null,
      storageUsedBytes: 0,
      storageQuotaBytes: config.max_author_storage_bytes,
      maxImagesPerArticle: config.max_images_per_article,
      maxImageSizeBytes: config.max_image_size_bytes,
      config,
      uploadDenialReason:
        authorStatus === "suspended"
          ? "Your author privileges are currently suspended. Contact editorial administration."
          : "Approved author privileges are required before uploading article images.",
    };
  }

  const [{ data: subsData }, { data: mediaData }] = await Promise.all([
    db
      .from("article_subscriptions")
      .select("*")
      .eq("user_id", userId)
      .order("ends_at", { ascending: false })
      .limit(5),
    db
      .from("article_media")
      .select("file_size_bytes")
      .eq("uploaded_by", userId)
      .eq("is_deleted", false),
  ]);

  const storageUsedBytes = (mediaData ?? []).reduce(
    (sum, r) => sum + Number((r as { file_size_bytes?: number }).file_size_bytes ?? 0),
    0
  );

  const subscriptions = (subsData ?? []) as ArticleSubscriptionRecord[];
  const now = new Date();
  let activeSub: ArticleSubscriptionRecord | null = null;
  let inGracePeriod = false;
  let graceEndsAt: string | null = null;

  for (const sub of subscriptions) {
    const check = isSubscriptionWithinGrace(sub, config.grace_period_days, now);
    if (check.valid) {
      activeSub = sub;
      inGracePeriod = check.inGracePeriod;
      graceEndsAt = check.graceEndsAt;
      break;
    }
  }

  const hasActivePaidSubscription = Boolean(activeSub);
  const effectiveQuotaBytes = activeSub?.storage_quota_bytes ?? config.max_author_storage_bytes;
  const effectiveMaxImages = activeSub?.max_images_per_article ?? config.max_images_per_article;
  const effectiveMaxSize = activeSub?.max_image_size_bytes ?? config.max_image_size_bytes;

  let canUploadMedia = false;
  let uploadDenialReason: string | null = null;

  if (isEditorialStaff) {
    canUploadMedia = true;
  } else if (!canAuthorArticles) {
    uploadDenialReason =
      authorStatus === "suspended"
        ? "Your author privileges are currently suspended. Contact editorial administration."
        : "Approved author privileges are required before uploading article images.";
  } else if (config.require_paid_for_author_uploads && !hasActivePaidSubscription) {
    uploadDenialReason =
      subscriptions.length > 0
        ? "Your Author Media subscription has expired past its grace period. Renew to resume photo uploads."
        : "An active Author Media subscription is required to upload photos to articles.";
  } else {
    canUploadMedia = true;
  }

  return {
    canAuthorArticles,
    canUploadMedia,
    isEditorialStaff,
    isApprovedAuthor,
    authorStatus,
    hasActivePaidSubscription,
    inGracePeriod,
    activeSubscription: activeSub,
    graceEndsAt,
    storageUsedBytes,
    storageQuotaBytes: effectiveQuotaBytes,
    maxImagesPerArticle: effectiveMaxImages,
    maxImageSizeBytes: effectiveMaxSize,
    config,
    uploadDenialReason,
  };
}
