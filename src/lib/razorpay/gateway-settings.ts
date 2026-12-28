import type { SupabaseClient } from "@supabase/supabase-js";
import * as razorpayClient from "@/lib/razorpay/client";
import type { PaymentGatewayConfig, PaymentGatewayMode } from "@/types/database";

export const PAYMENT_GATEWAY_CONFIG_KEY = "payment_gateway_config";

export const DEFAULT_PAYMENT_GATEWAY_CONFIG: PaymentGatewayConfig = {
  manual_enabled: true,
  razorpay_enabled: false,
  tax_percent: 0,
};

export interface EffectivePaymentGatewaySettings {
  envMode: PaymentGatewayMode;
  dbConfig: PaymentGatewayConfig;
  hasDbConfig: boolean;
  manualEnabled: boolean;
  razorpayEnabledInAdmin: boolean;
  razorpayActive: boolean;
  hasCredentials: boolean;
  keyIdsMatch: boolean;
  webhookConfigured: boolean;
  keyMode: "test" | "live" | "unconfigured";
  taxPercent: number;
  envOverrideBlockingOnline: boolean;
}

function safeEnvMode(): PaymentGatewayMode {
  try {
    if (typeof razorpayClient.getConfiguredPaymentMode === "function") {
      return razorpayClient.getConfiguredPaymentMode();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  const explicit = process.env.PAYMENT_MODE?.trim().toLowerCase();
  if (explicit === "manual") return "manual";
  if (explicit === "razorpay") return "razorpay";
  if (explicit === "both") return "both";
  return safeIsRazorpayConfigured() ? "razorpay" : "manual";
}

function safeIsRazorpayConfigured(): boolean {
  try {
    if (typeof razorpayClient.isRazorpayConfigured === "function") {
      return razorpayClient.isRazorpayConfigured();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  return false;
}

function safeHasCredentials(): boolean {
  try {
    if (typeof razorpayClient.hasRazorpayCredentials === "function") {
      return razorpayClient.hasRazorpayCredentials();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  return safeIsRazorpayConfigured();
}

function safeHasWebhookSecret(): boolean {
  try {
    if (typeof razorpayClient.hasRazorpayWebhookSecret === "function") {
      return razorpayClient.hasRazorpayWebhookSecret();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  const s = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";
  return Boolean(s && !s.includes("your_webhook"));
}

function safeKeyMode(): "test" | "live" | "unconfigured" {
  try {
    if (typeof razorpayClient.getRazorpayKeyMode === "function") {
      return razorpayClient.getRazorpayKeyMode();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  return safeHasCredentials() ? "test" : "unconfigured";
}

function safeKeyIdsMatch(): boolean {
  try {
    if (typeof razorpayClient.doRazorpayKeyIdsMatch === "function") {
      return razorpayClient.doRazorpayKeyIdsMatch();
    }
  } catch {
    // Partial test mock
  }
  return true;
}

export async function getPaymentGatewayConfig(
  client?: SupabaseClient
): Promise<{ config: PaymentGatewayConfig; hasDbConfig: boolean }> {
  const envMode = safeEnvMode();
  const fallback: PaymentGatewayConfig = {
    manual_enabled: envMode === "manual" || envMode === "both",
    razorpay_enabled: safeIsRazorpayConfigured(),
    tax_percent: 0,
  };

  if (!client) {
    return { config: fallback, hasDbConfig: false };
  }

  try {
    const { data, error } = await client
      .from("admin_settings")
      .select("setting_value")
      .eq("setting_key", PAYMENT_GATEWAY_CONFIG_KEY)
      .maybeSingle();

    if (error || !data?.setting_value || typeof data.setting_value !== "object") {
      return { config: fallback, hasDbConfig: false };
    }

    const raw = data.setting_value as Partial<PaymentGatewayConfig>;
    return {
      hasDbConfig: true,
      config: {
        manual_enabled: raw.manual_enabled !== undefined ? Boolean(raw.manual_enabled) : true,
        razorpay_enabled: Boolean(raw.razorpay_enabled),
        tax_percent: Math.max(0, Math.min(28, Number(raw.tax_percent ?? 0) || 0)),
      },
    };
  } catch {
    return { config: fallback, hasDbConfig: false };
  }
}

/**
 * Resolves effective Dual Payment status combining server env safety locks
 * (PAYMENT_MODE + Razorpay credentials) with Admin-configurable toggles.
 */
export async function getEffectivePaymentGatewaySettings(
  client?: SupabaseClient
): Promise<EffectivePaymentGatewaySettings> {
  const envMode = safeEnvMode();
  const hasCredentials = safeHasCredentials();
  const keyIdsMatch = safeKeyIdsMatch();
  const webhookConfigured = safeHasWebhookSecret();
  const keyMode = safeKeyMode();
  const { config: dbConfig, hasDbConfig } = await getPaymentGatewayConfig(client);

  const manualEnabled = hasDbConfig ? dbConfig.manual_enabled : true;
  const razorpayEnabledInAdmin = hasDbConfig
    ? dbConfig.razorpay_enabled
    : safeIsRazorpayConfigured();
  const envAllowsRazorpay = envMode !== "manual" && safeIsRazorpayConfigured();
  const razorpayActive = hasDbConfig
    ? envAllowsRazorpay && dbConfig.razorpay_enabled
    : envAllowsRazorpay;

  return {
    envMode,
    dbConfig,
    hasDbConfig,
    manualEnabled,
    razorpayEnabledInAdmin,
    razorpayActive,
    hasCredentials,
    keyIdsMatch,
    webhookConfigured,
    keyMode,
    taxPercent: dbConfig.tax_percent,
    envOverrideBlockingOnline: !envAllowsRazorpay && razorpayEnabledInAdmin,
  };
}

export function safeGetRazorpayKeyId(): string {
  try {
    if (typeof razorpayClient.getRazorpayKeyId === "function") {
      return razorpayClient.getRazorpayKeyId();
    }
  } catch {
    // Partial test mock of @/lib/razorpay/client
  }
  return (
    process.env.RAZORPAY_KEY_ID?.trim() ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ||
    ""
  );
}

export function calculateTaxBreakdown(baseAmountPaise: number, taxPercent: number) {
  const safeBase = Math.max(0, Math.round(baseAmountPaise));
  const safeRate = Math.max(0, Math.min(28, Number(taxPercent) || 0));
  const taxAmountPaise = Math.round((safeBase * safeRate) / 100);
  return {
    baseAmountPaise: safeBase,
    taxPercent: safeRate,
    taxAmountPaise,
    totalAmountPaise: safeBase + taxAmountPaise,
  };
}
