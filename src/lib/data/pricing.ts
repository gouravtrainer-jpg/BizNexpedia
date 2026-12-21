import { DEFAULT_CATEGORIES } from "@/lib/data/categories";
import { DEFAULT_ARTICLE_MONETIZATION_CONFIG } from "@/lib/articles/entitlements";
import {
  DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG,
  getAccountSubscriptionConfig,
} from "@/lib/subscriptions/account-entitlements";
import type { AccountSubscriptionConfig, ArticleMonetizationConfig } from "@/types/database";

export interface DirectoryPlanItem {
  slug: string;
  name: string;
  singularName: string;
  description: string;
  idPrefix: string;
  isPaidRequired: boolean;
  amountPaise: number;
  validityDays: number;
}

export interface PlatformPricingOverview {
  accountConfig: AccountSubscriptionConfig;
  directoryPlans: DirectoryPlanItem[];
  authorPlan: ArticleMonetizationConfig;
}

export async function getPlatformPricingOverview(): Promise<PlatformPricingOverview> {
  const accountConfig = await getAccountSubscriptionConfig().catch(
    () => DEFAULT_ACCOUNT_SUBSCRIPTION_CONFIG
  );

  const directoryPlans: DirectoryPlanItem[] = DEFAULT_CATEGORIES.map((cat) => ({
    slug: cat.slug,
    name: cat.name,
    singularName: cat.singular_name,
    description: cat.description,
    idPrefix: cat.id_prefix,
    isPaidRequired: false,
    amountPaise: 0,
    validityDays: accountConfig.validity_days,
  }));

  const authorPlan: ArticleMonetizationConfig = {
    ...DEFAULT_ARTICLE_MONETIZATION_CONFIG,
    author_plan_amount_paise: accountConfig.business_premium_amount_paise,
    author_plan_validity_days: accountConfig.validity_days,
    grace_period_days: accountConfig.grace_period_days,
    max_images_per_article: accountConfig.max_images_per_article,
    max_image_size_bytes: accountConfig.max_image_size_bytes,
    max_author_storage_bytes: accountConfig.max_premium_storage_bytes,
  };

  return {
    accountConfig,
    directoryPlans,
    authorPlan,
  };
}
