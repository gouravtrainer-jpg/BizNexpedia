import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import {
  adminManualPaymentInstructionsSchema,
  adminPaymentGatewayConfigSchema,
  adminSubscriptionConfigUpdateSchema,
} from "@/lib/validation/schemas";
import { ACCOUNT_SUBSCRIPTION_SETTING_KEY } from "@/lib/subscriptions/account-entitlements";
import { MANUAL_PAYMENT_INSTRUCTIONS_KEY } from "@/lib/subscriptions/manual-requests";
import { PAYMENT_GATEWAY_CONFIG_KEY } from "@/lib/razorpay/gateway-settings";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const settingsUpdateSchema = z.object({
  categorySlug: z.string().min(2),
  isPaidRequired: z.boolean(),
  amountPaise: z.number().int().min(0).max(50_000_000),
  validityDays: z.number().int().min(1).max(3650),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const rawBody = await request.json().catch(() => ({}));

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Administrative service client is unavailable." },
      { status: 503 }
    );
  }

  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    (rawBody as { mode?: unknown }).mode === "account_subscriptions"
  ) {
    if (!auth.ctx.isSuperAdmin) {
      return NextResponse.json(
        { error: "Only Super Administrators can modify platform subscription pricing and media limits." },
        { status: 403 }
      );
    }

    const parsedSub = adminSubscriptionConfigUpdateSchema.safeParse(rawBody);
    if (!parsedSub.success) {
      return NextResponse.json(
        { error: parsedSub.error.issues[0]?.message || "Invalid subscription settings" },
        { status: 400 }
      );
    }

    const v = parsedSub.data;
    const individualPaise = Math.max(0, Math.round(v.individualPremiumRupees * 100));
    const businessPaise = Math.max(0, Math.round(v.businessPremiumRupees * 100));

    const nextConfig = {
      individual_premium_amount_paise: individualPaise,
      business_premium_amount_paise: businessPaise,
      validity_days: v.validityDays,
      grace_period_days: v.gracePeriodDays,
      individual_free_max_gallery_images: v.individualFreeMaxGallery,
      individual_premium_max_gallery_images: v.individualPremiumMaxGallery,
      business_free_max_gallery_images: v.businessFreeMaxGallery,
      business_premium_max_gallery_images: v.businessPremiumMaxGallery,
      max_images_per_article: v.maxImagesPerArticle,
      max_image_size_bytes: v.maxImageSizeMb * 1024 * 1024,
      max_premium_storage_bytes: v.maxPremiumStorageMb * 1024 * 1024,
    };

    const { error: upsertErr } = await admin
      .from("admin_settings")
      .upsert(
        {
          setting_key: ACCOUNT_SUBSCRIPTION_SETTING_KEY,
          setting_value: nextConfig,
          is_public: true,
          updated_by: auth.ctx.userId,
        },
        { onConflict: "setting_key" }
      );

    if (upsertErr) {
      return NextResponse.json({ error: "Failed to save subscription settings." }, { status: 500 });
    }

    // Keep article_monetization_config synced cleanly for Author Media compatibility
    await admin.from("admin_settings").upsert(
      {
        setting_key: "article_monetization_config",
        setting_value: {
          author_plan_enabled: true,
          author_plan_amount_paise: businessPaise,
          author_plan_validity_days: v.validityDays,
          grace_period_days: v.gracePeriodDays,
          max_images_per_article: v.maxImagesPerArticle,
          max_image_size_bytes: v.maxImageSizeMb * 1024 * 1024,
          max_author_storage_bytes: v.maxPremiumStorageMb * 1024 * 1024,
          require_paid_for_author_uploads: true,
        },
        is_public: true,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.settings.account_subscriptions_updated",
      entityType: "admin_settings",
      entityId: ACCOUNT_SUBSCRIPTION_SETTING_KEY,
      details: nextConfig,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, config: nextConfig });
  }

  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    (rawBody as { mode?: unknown }).mode === "manual_payment_instructions"
  ) {
    const parsedManual = adminManualPaymentInstructionsSchema.safeParse(rawBody);
    if (!parsedManual.success) {
      return NextResponse.json(
        { error: parsedManual.error.issues[0]?.message || "Invalid manual payment instructions." },
        { status: 400 }
      );
    }

    const m = parsedManual.data;
    const nextInstructions = {
      enabled: m.enabled,
      beneficiary_name: m.beneficiaryName,
      upi_id: m.upiId,
      bank_name: m.bankName,
      account_number: m.accountNumber,
      ifsc_code: m.ifscCode,
      instructions_note: m.instructionsNote,
      support_contact: m.supportContact,
    };

    const { error: mpErr } = await admin.from("admin_settings").upsert(
      {
        setting_key: MANUAL_PAYMENT_INSTRUCTIONS_KEY,
        setting_value: nextInstructions,
        is_public: false,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );

    if (mpErr) {
      return NextResponse.json(
        { error: "Failed to save manual payment instructions." },
        { status: 500 }
      );
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.settings.manual_payment_instructions_updated",
      entityType: "admin_settings",
      entityId: MANUAL_PAYMENT_INSTRUCTIONS_KEY,
      details: {
        enabled: nextInstructions.enabled,
        hasUpi: Boolean(nextInstructions.upi_id),
        hasBankDetails: Boolean(nextInstructions.bank_name && nextInstructions.account_number),
      },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, instructions: nextInstructions });
  }

  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    (rawBody as { mode?: unknown }).mode === "payment_gateway_config"
  ) {
    const parsedGateway = adminPaymentGatewayConfigSchema.safeParse(rawBody);
    if (!parsedGateway.success) {
      return NextResponse.json(
        { error: parsedGateway.error.issues[0]?.message || "Invalid payment gateway settings." },
        { status: 400 }
      );
    }

    const g = parsedGateway.data;
    if (!g.manualEnabled && !g.razorpayEnabled) {
      return NextResponse.json(
        { error: "Keep at least one payment method enabled (Manual or Razorpay)." },
        { status: 400 }
      );
    }

    const nextGateway = {
      manual_enabled: g.manualEnabled,
      razorpay_enabled: g.razorpayEnabled,
      tax_percent: Math.round(g.taxPercent * 100) / 100,
    };

    const { error: gwErr } = await admin.from("admin_settings").upsert(
      {
        setting_key: PAYMENT_GATEWAY_CONFIG_KEY,
        setting_value: nextGateway,
        is_public: true,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );

    if (gwErr) {
      return NextResponse.json(
        { error: "Failed to save payment gateway configuration." },
        { status: 500 }
      );
    }

    await logAuditEvent({
      actorId: auth.ctx.userId,
      actorRole: auth.ctx.roles[0] ?? "admin",
      action: "admin.settings.payment_gateway_updated",
      entityType: "admin_settings",
      entityId: PAYMENT_GATEWAY_CONFIG_KEY,
      details: nextGateway,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, config: nextGateway });
  }

  const parsed = settingsUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid pricing configuration" }, { status: 400 });
  }

  const { categorySlug, isPaidRequired, amountPaise, validityDays } = parsed.data;

  await admin
    .from("categories")
    .update({
      is_paid_required: isPaidRequired,
      default_plan_amount_paise: amountPaise,
      validity_days: validityDays,
    })
    .eq("slug", categorySlug);

  // Sync admin_settings pricing_config
  const { data: existingSetting } = await admin
    .from("admin_settings")
    .select("setting_value")
    .eq("setting_key", "pricing_config")
    .maybeSingle();

  const currentVal = (existingSetting?.setting_value ?? { currency: "INR", plans: {} }) as {
    currency?: string;
    plans?: Record<string, unknown>;
  };
  const nextPlans = {
    ...(currentVal.plans ?? {}),
    [categorySlug]: {
      paid_required: isPaidRequired,
      amount_paise: amountPaise,
      validity_days: validityDays,
      label: isPaidRequired ? `${categorySlug} Annual Plan` : "Exempt / Free Listing",
    },
  };

  await admin
    .from("admin_settings")
    .upsert(
      {
        setting_key: "pricing_config",
        setting_value: { ...currentVal, plans: nextPlans },
        is_public: true,
        updated_by: auth.ctx.userId,
      },
      { onConflict: "setting_key" }
    );

  await logAuditEvent({
    actorId: auth.ctx.userId,
    actorRole: auth.ctx.roles[0] ?? "admin",
    action: "admin.settings.pricing_updated",
    entityType: "categories",
    entityId: categorySlug,
    details: { isPaidRequired, amountPaise, validityDays },
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true });
}
