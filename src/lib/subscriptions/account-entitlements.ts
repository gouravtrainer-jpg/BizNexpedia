import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";
import type {
  AccountSubscriptionConfig,
  AccountType,
  ArticleSubscriptionRecord,
  PlanTier,
  Profile,
  SubscriptionRecord,
} from "@/types/database";

export const ACCOUNT_SUBSCRIPTION_SETTING_KEY = "account_subscription_config";

export const DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG: AccountSubscriptionConfig = {
  individual_premium_amount_paise: 29900, // ₹299/year
  business_premium_amount_paise: 49900,   // ₹499/year
  validity_days: 365,
  grace_period_days: 0, // Immediate revert to Free on expiry
  individual_free_max_gallery_images: 0,
  individual_premium_max_gallery_images: 10,
  business_free_max_gallery_images: 0,
  business_premium_max_gallery_images: 10,
  max_images_per_article: 10,
  max_image_size_bytes: 5 * 1024 * 1024,
  max_premium_storage_bytes: 500 * 1024 * 1024,
};

export type PlanCode =
  | "individual_free"
  | "individual_premium_annual"
  | "business_free"
  | "business_premium_annual";

export interface FeatureAccessItem {
  label: string;
  enabled: boolean;
}

export interface UserAccountEntitlement {
  userId: string;
  accountType: AccountType;
  planTier: PlanTier;
  planCode: PlanCode;
  planLabel: string;
  upgradePricePaise: number;
  validityDays: number;
  isPremiumActive: boolean;
  isExpired: boolean;
  subscriptionStatus: "free" | "active" | "expiring" | "expired" | "cancelled";
  startsAt: string | null;
  expiresAt: string | null;
  grantSource: "razorpay" | "manual_admin" | null;
  grantReason: string | null;
  isEditorialStaff: boolean;
  isApprovedExternalAuthor: boolean;
  isSuspendedAuthor: boolean;
  canCreateArticleDraft: boolean;
  canSubmitArticle: boolean;
  canPublishArticle: boolean;
  canUploadProfilePrimaryPhoto: boolean;
  canUploadAdditionalMedia: boolean;
  maxGalleryImages: number;
  canUploadArticleImages: boolean;
  maxImagesPerArticle: number;
  maxImageSizeBytes: number;
  storageQuotaBytes: number;
  storageUsedBytes: number;
  canReceivePublicReviews: boolean;
  canDisplayPremiumContact: boolean;
  canAccessVisitorAnalytics: boolean;
  config: AccountSubscriptionConfig;
  featureList: FeatureAccessItem[];
}

export function normalizeAccountType(raw: unknown): AccountType | null {
  if (raw === "individual" || raw === "business") return raw;
  return null;
}

export function inferAccountTypeFromCategorySlug(slug?: string | null): AccountType {
  return slug === "individual" || slug === "doctor" ? "individual" : "business";
}

export function isSubscriptionActiveAt(
  sub: { status?: string | null; ends_at?: string | null },
  now: Date = new Date()
): boolean {
  if (!sub || (sub.status !== "active" && sub.status !== "expiring")) {
    return false;
  }
  if (!sub.ends_at) return false;
  const endsMs = new Date(sub.ends_at).getTime();
  return Number.isFinite(endsMs) && endsMs > now.getTime();
}

/**
 * Single source of truth for whether a profile badge should display Premium.
 * Never trusts stale `profiles.subscription_status` flags directly — always verifies
 * active, unexpired subscription records.
 */
export function isProfileEntitledToPremiumBadge(params: {
  accountIsPremiumActive: boolean;
  profileSubscriptions?: Array<{ status?: string | null; ends_at?: string | null }>;
  now?: Date;
}): boolean {
  if (params.accountIsPremiumActive) {
    return true;
  }
  const now = params.now ?? new Date();
  return (params.profileSubscriptions ?? []).some((sub) =>
    isSubscriptionActiveAt(sub, now)
  );
}

export async function getAccountSubscriptionConfig(
  client?: SupabaseClient
): Promise<AccountSubscriptionConfig> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG;
  }

  try {
    const db =
      client ??
      (process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient());

    const { data: rows } = await db
      .from("admin_settings")
      .select("setting_key, setting_value")
      .in("setting_key", [ACCOUNT_SUBSCRIPTION_SETTING_KEY, "article_monetization_config"]);

    const map = new Map<string, Record<string, unknown>>();
    for (const row of rows ?? []) {
      map.set(row.setting_key, (row.setting_value ?? {}) as Record<string, unknown>);
    }

    const primary = map.get(ACCOUNT_SUBSCRIPTION_SETTING_KEY) ?? {};
    const legacy = map.get("article_monetization_config") ?? {};

    return {
      individual_premium_amount_paise: Number(
        primary.individual_premium_amount_paise ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.individual_premium_amount_paise
      ),
      business_premium_amount_paise: Number(
        primary.business_premium_amount_paise ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.business_premium_amount_paise
      ),
      validity_days: Number(
        primary.validity_days ??
          legacy.author_plan_validity_days ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.validity_days
      ),
      grace_period_days: Number(
        primary.grace_period_days ?? DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.grace_period_days
      ),
      individual_free_max_gallery_images: Number(
        primary.individual_free_max_gallery_images ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.individual_free_max_gallery_images
      ),
      individual_premium_max_gallery_images: Number(
        primary.individual_premium_max_gallery_images ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.individual_premium_max_gallery_images
      ),
      business_free_max_gallery_images: Number(
        primary.business_free_max_gallery_images ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.business_free_max_gallery_images
      ),
      business_premium_max_gallery_images: Number(
        primary.business_premium_max_gallery_images ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.business_premium_max_gallery_images
      ),
      max_images_per_article: Number(
        primary.max_images_per_article ??
          legacy.max_images_per_article ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.max_images_per_article
      ),
      max_image_size_bytes: Number(
        primary.max_image_size_bytes ??
          legacy.max_image_size_bytes ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.max_image_size_bytes
      ),
      max_premium_storage_bytes: Number(
        primary.max_premium_storage_bytes ??
          legacy.max_author_storage_bytes ??
          DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG.max_premium_storage_bytes
      ),
    };
  } catch {
    return DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG;
  }
}

export function computeEntitlementFromState(params: {
  userId: string;
  accountType: AccountType;
  isEditorialStaff?: boolean;
  isAdmin?: boolean;
  isApprovedExternalAuthor?: boolean;
  isSuspendedAuthor?: boolean;
  articleSubscriptions?: Partial<ArticleSubscriptionRecord & { grant_source?: string; grant_reason?: string }>[];
  legacySubscriptions?: Partial<SubscriptionRecord>[];
  storageUsedBytes?: number;
  config?: AccountSubscriptionConfig;
  now?: Date;
}): UserAccountEntitlement {
  const now = params.now ?? new Date();
  const config = params.config ?? DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG;
  const accountType = params.accountType;
  const isEditorialStaff = Boolean(params.isEditorialStaff);
  const isAdmin = Boolean(params.isAdmin);
  const isApprovedExternalAuthor = Boolean(params.isApprovedExternalAuthor);
  const isSuspendedAuthor = Boolean(params.isSuspendedAuthor);

  const artSubs = params.articleSubscriptions ?? [];
  const legacySubs = params.legacySubscriptions ?? [];

  const activeArtSub = artSubs.find((s) => isSubscriptionActiveAt(s, now)) ?? null;
  const activeLegacySub = !activeArtSub
    ? legacySubs.find((s) => isSubscriptionActiveAt(s, now)) ?? null
    : null;

  const activeSub = activeArtSub ?? activeLegacySub;
  const isPremiumActive = Boolean(activeSub);
  const latestHistorical = artSubs[0] ?? legacySubs[0] ?? null;
  const hasAnyHistorical = Boolean(latestHistorical);
  const isExpired = !isPremiumActive && hasAnyHistorical;

  const subscriptionStatus: UserAccountEntitlement["subscriptionStatus"] = isPremiumActive
    ? activeSub?.status === "expiring"
      ? "expiring"
      : "active"
    : latestHistorical?.status === "cancelled"
    ? "cancelled"
    : isExpired
    ? "expired"
    : "free";

  const planTier: PlanTier = isPremiumActive ? "premium" : "free";
  const planCode: PlanCode =
    accountType === "business"
      ? isPremiumActive
        ? "business_premium_annual"
        : "business_free"
      : isPremiumActive
      ? "individual_premium_annual"
      : "individual_free";

  const planLabel =
    accountType === "business"
      ? isPremiumActive
        ? "Business Premium"
        : "Business Free"
      : isPremiumActive
      ? "Individual Premium"
      : "Individual Free";

  const upgradePricePaise =
    accountType === "business"
      ? config.business_premium_amount_paise
      : config.individual_premium_amount_paise;

  const maxGalleryImages = isEditorialStaff
    ? 20
    : isPremiumActive
    ? accountType === "business"
      ? config.business_premium_max_gallery_images
      : config.individual_premium_max_gallery_images
    : accountType === "business"
    ? config.business_free_max_gallery_images
    : config.individual_free_max_gallery_images;

  const canCreateArticleDraft = !isSuspendedAuthor;
  const canSubmitArticle =
    !isSuspendedAuthor &&
    (isEditorialStaff ||
      accountType === "business" ||
      isPremiumActive ||
      isApprovedExternalAuthor);
  const canPublishArticle = isAdmin;

  const canUploadProfilePrimaryPhoto = true;
  const canUploadAdditionalMedia = isEditorialStaff || isPremiumActive;
  const canUploadArticleImages = isEditorialStaff || isPremiumActive;
  const canReceivePublicReviews =
    isEditorialStaff || accountType === "business" || isPremiumActive;
  const canDisplayPremiumContact = isPremiumActive;

  const rawGrantSource = (activeArtSub as { grant_source?: string } | null)?.grant_source;
  const grantSource: UserAccountEntitlement["grantSource"] = isPremiumActive
    ? rawGrantSource === "manual_admin" || !activeSub?.payment_id
      ? "manual_admin"
      : "razorpay"
    : null;

  const featureList: FeatureAccessItem[] =
    accountType === "individual"
      ? [
          { label: "Profile photo & basic profile management", enabled: true },
          { label: "Create & save article drafts", enabled: canCreateArticleDraft },
          { label: "Submit articles for editorial review", enabled: canSubmitArticle },
          { label: "Additional gallery & article image uploads", enabled: canUploadAdditionalMedia },
          { label: "Public star ratings & written reviews", enabled: canReceivePublicReviews },
          {
            label: "Display phone, WhatsApp, Instagram, website & Google Maps",
            enabled: canDisplayPremiumContact,
          },
        ]
      : [
          { label: "Business profile & logo upload", enabled: true },
          { label: "Create & submit articles for editorial approval", enabled: canSubmitArticle },
          { label: "Public ratings & reviews", enabled: canReceivePublicReviews },
          { label: "Additional gallery & article image uploads", enabled: canUploadAdditionalMedia },
          {
            label: "Display phone, WhatsApp, Instagram, social links, website & Google Maps",
            enabled: canDisplayPremiumContact,
          },
        ];

  return {
    userId: params.userId,
    accountType,
    planTier,
    planCode,
    planLabel,
    upgradePricePaise,
    validityDays: config.validity_days,
    isPremiumActive,
    isExpired,
    subscriptionStatus,
    startsAt: activeSub?.starts_at ?? null,
    expiresAt: activeSub?.ends_at ?? null,
    grantSource,
    grantReason: (activeArtSub as { grant_reason?: string } | null)?.grant_reason ?? null,
    isEditorialStaff,
    isApprovedExternalAuthor,
    isSuspendedAuthor,
    canCreateArticleDraft,
    canSubmitArticle,
    canPublishArticle,
    canUploadProfilePrimaryPhoto,
    canUploadAdditionalMedia,
    maxGalleryImages,
    canUploadArticleImages,
    maxImagesPerArticle: activeArtSub?.max_images_per_article ?? config.max_images_per_article,
    maxImageSizeBytes: activeArtSub?.max_image_size_bytes ?? config.max_image_size_bytes,
    storageQuotaBytes: activeArtSub?.storage_quota_bytes ?? config.max_premium_storage_bytes,
    storageUsedBytes: params.storageUsedBytes ?? 0,
    canReceivePublicReviews,
    canDisplayPremiumContact,
    canAccessVisitorAnalytics: false,
    config,
    featureList,
  };
}

async function safeLookup<D>(
  run: () => PromiseLike<{ data: D | null }>,
  fallbackData: D | null
): Promise<{ data: D | null }> {
  try {
    const res = await run();
    return { data: res?.data ?? fallbackData };
  } catch {
    return { data: fallbackData };
  }
}

export async function getUserAccountEntitlement(
  userId: string,
  options?: {
    client?: SupabaseClient;
    isEditorialStaff?: boolean;
    isAdmin?: boolean;
    fallbackAccountType?: AccountType;
  }
): Promise<UserAccountEntitlement> {
  const isEditorialStaff = Boolean(options?.isEditorialStaff);
  const isAdmin = Boolean(options?.isAdmin);

  if (!isSupabaseConfigured()) {
    return computeEntitlementFromState({
      userId,
      accountType: options?.fallbackAccountType ?? "individual",
      isEditorialStaff,
      isAdmin,
    });
  }

  let db = options?.client;
  if (!db) {
    try {
      db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
    } catch {
      db = await createClient();
    }
  }

  const config = await getAccountSubscriptionConfig(db);

  const [
    userProfileRes,
    rolesRes,
    authorRowRes,
    artSubsRes,
    legacySubsRes,
    mediaRes,
    profilesCatRes,
    authUserRes,
  ] = await Promise.all([
    safeLookup(
      () => db.from("user_profiles").select("*").eq("id", userId).maybeSingle(),
      null
    ),
    safeLookup(
      () => db.from("user_roles").select("role").eq("user_id", userId),
      []
    ),
    safeLookup(
      () =>
        db
          .from("article_authors")
          .select("id, is_approved_author, status")
          .eq("user_id", userId)
          .maybeSingle(),
      null
    ),
    safeLookup(
      () =>
        db
          .from("article_subscriptions")
          .select("*")
          .eq("user_id", userId)
          .order("ends_at", { ascending: false })
          .limit(10),
      []
    ),
    safeLookup(
      () =>
        db
          .from("subscriptions")
          .select("*")
          .eq("user_id", userId)
          .order("ends_at", { ascending: false })
          .limit(10),
      []
    ),
    safeLookup(
      () =>
        db
          .from("article_media")
          .select("file_size_bytes")
          .eq("uploaded_by", userId)
          .eq("is_deleted", false),
      []
    ),
    safeLookup(
      () =>
        db
          .from("profiles")
          .select("category:categories(slug)")
          .eq("owner_user_id", userId)
          .is("deleted_at", null)
          .limit(5),
      []
    ),
    typeof db.auth?.getUser === "function"
      ? db.auth.getUser().catch(() => ({ data: { user: null } }))
      : Promise.resolve({ data: { user: null } }),
  ]);

  const roleList = (rolesRes.data ?? []).map((r) =>
    String((r as { role?: string }).role ?? "")
  );
  const resolvedIsAdmin =
    isAdmin || roleList.includes("admin") || roleList.includes("super_admin");
  const resolvedIsEditorialStaff =
    isEditorialStaff || resolvedIsAdmin || roleList.includes("editor");

  const userProfile = userProfileRes.data as { account_type?: string } | null;
  const authUser = authUserRes?.data?.user;
  const authMetaType =
    authUser?.id === userId
      ? normalizeAccountType((authUser.user_metadata as Record<string, unknown> | undefined)?.account_type)
      : null;

  const artSubs = (artSubsRes.data ?? []) as ArticleSubscriptionRecord[];
  const legacySubs = (legacySubsRes.data ?? []) as SubscriptionRecord[];

  let inferredFromSub: AccountType | null = null;
  const latestSubCode = artSubs[0]?.plan_code;
  if (latestSubCode === "business_premium_annual") inferredFromSub = "business";
  else if (latestSubCode === "individual_premium_annual") inferredFromSub = "individual";

  let inferredFromProfiles: AccountType | null = null;
  const ownedSlugs = (profilesCatRes.data ?? []).map((p) => {
    const cat = Array.isArray((p as { category?: unknown }).category)
      ? (p as { category: Array<{ slug?: string }> }).category[0]
      : (p as { category?: { slug?: string } | null }).category;
    return cat?.slug;
  });
  if (ownedSlugs.some((s) => s && s !== "individual" && s !== "doctor")) {
    inferredFromProfiles = "business";
  }

  const accountType: AccountType =
    normalizeAccountType(userProfile?.account_type) ??
    authMetaType ??
    inferredFromSub ??
    options?.fallbackAccountType ??
    inferredFromProfiles ??
    "individual";

  const authorRow = authorRowRes.data as { is_approved_author?: boolean; status?: string } | null;
  const isSuspendedAuthor = authorRow?.status === "suspended";
  const isApprovedExternalAuthor = Boolean(
    authorRow?.is_approved_author && (!authorRow.status || authorRow.status === "approved")
  );

  const storageUsedBytes = (mediaRes.data ?? []).reduce(
    (sum, r) => sum + Number((r as { file_size_bytes?: number }).file_size_bytes ?? 0),
    0
  );

  return computeEntitlementFromState({
    userId,
    accountType,
    isEditorialStaff: resolvedIsEditorialStaff,
    isAdmin: resolvedIsAdmin,
    isApprovedExternalAuthor,
    isSuspendedAuthor,
    articleSubscriptions: artSubs,
    legacySubscriptions: legacySubs,
    storageUsedBytes,
    config,
  });
}

export async function getPublicProfileEntitlementStatus(params: {
  profileId: string;
  categorySlug?: string | null;
  ownerUserId?: string | null;
  db?: SupabaseClient;
}): Promise<{
  accountType: AccountType;
  isPremiumActive: boolean;
  canDisplayPremiumContact: boolean;
  canReceivePublicReviews: boolean;
}> {
  const accountType = inferAccountTypeFromCategorySlug(params.categorySlug);

  if (!isSupabaseConfigured()) {
    return {
      accountType,
      isPremiumActive: false,
      canDisplayPremiumContact: false,
      canReceivePublicReviews: accountType === "business",
    };
  }

  let db = params.db;
  if (!db) {
    try {
      db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
    } catch {
      db = await createClient();
    }
  }

  let ownerUserId = params.ownerUserId ?? null;
  const canUseAdminReads = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const now = new Date();

  try {
    const admin = canUseAdminReads ? createAdminClient() : db;

    if (!ownerUserId) {
      const { data: ownerRow } = await admin
        .from("profiles")
        .select("owner_user_id")
        .eq("id", params.profileId)
        .maybeSingle();
      ownerUserId = (ownerRow as { owner_user_id?: string } | null)?.owner_user_id ?? null;
    }

    const [{ data: profSubs }, { data: ownerArtSubs }] = await Promise.all([
      admin
        .from("subscriptions")
        .select("status, ends_at")
        .eq("profile_id", params.profileId)
        .order("ends_at", { ascending: false })
        .limit(5),
      ownerUserId
        ? admin
            .from("article_subscriptions")
            .select("status, ends_at")
            .eq("user_id", ownerUserId)
            .order("ends_at", { ascending: false })
            .limit(5)
        : Promise.resolve({ data: [] }),
    ]);

    const hasActiveProfileSub = (profSubs ?? []).some((s) => isSubscriptionActiveAt(s, now));
    const hasActiveOwnerSub = (ownerArtSubs ?? []).some((s) => isSubscriptionActiveAt(s, now));
    const isPremiumActive = hasActiveProfileSub || hasActiveOwnerSub;

    return {
      accountType,
      isPremiumActive,
      canDisplayPremiumContact: isPremiumActive,
      canReceivePublicReviews: accountType === "business" || isPremiumActive,
    };
  } catch {
    return {
      accountType,
      isPremiumActive: false,
      canDisplayPremiumContact: false,
      canReceivePublicReviews: accountType === "business",
    };
  }
}

export async function getViewerProfileReviewEligibility(params: {
  profileId: string;
  userId?: string | null;
  isEditorialStaff?: boolean;
  isAdmin?: boolean;
}): Promise<{ isOwnProfile: boolean; canSubmitPaidReview: boolean }> {
  if (!params.userId || !isSupabaseConfigured()) {
    return { isOwnProfile: false, canSubmitPaidReview: false };
  }

  let db: SupabaseClient;
  try {
    db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
  } catch {
    db = await createClient();
  }

  try {
    const [{ data: ownerRow }, viewerEnt] = await Promise.all([
      db
        .from("profiles")
        .select("owner_user_id")
        .eq("id", params.profileId)
        .maybeSingle(),
      getUserAccountEntitlement(params.userId, {
        client: db,
        isEditorialStaff: params.isEditorialStaff,
        isAdmin: params.isAdmin,
      }),
    ]);

    return {
      isOwnProfile: Boolean(
        (ownerRow as { owner_user_id?: string } | null)?.owner_user_id === params.userId
      ),
      canSubmitPaidReview: Boolean(viewerEnt.isPremiumActive),
    };
  } catch {
    return { isOwnProfile: false, canSubmitPaidReview: false };
  }
}

export function redactPublicProfileForEntitlement(
  profile: Profile,
  canDisplayPremiumContact: boolean
): Profile {
  if (canDisplayPremiumContact) {
    return profile;
  }

  return {
    ...profile,
    address_line1: "",
    address_line2: "",
    pin_code: "",
    public_email: "",
    public_phone: "",
    public_phone_country_code: "+91",
    website_url: "",
    social_links: {},
  };
}

/**
 * Fetches the latest verified timestamp (`reviewed_at`) from `verification_requests`
 * when the profile's `verification_status` is `'verified'`. Returns null otherwise.
 * Never returns private verification documents or reviewer notes.
 */
export async function getLatestProfileVerifiedDate(
  profileId: string,
  verificationStatus?: string | null
): Promise<string | null> {
  if (verificationStatus !== "verified" || !isSupabaseConfigured()) {
    return null;
  }

  let db: SupabaseClient;
  try {
    db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient();
  } catch {
    db = await createClient();
  }

  try {
    const { data } = await db
      .from("verification_requests")
      .select("reviewed_at")
      .eq("profile_id", profileId)
      .eq("status", "verified")
      .not("reviewed_at", "is", null)
      .order("reviewed_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return (data as { reviewed_at?: string | null } | null)?.reviewed_at ?? null;
  } catch {
    return null;
  }
}
