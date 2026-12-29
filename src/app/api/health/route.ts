import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getConfiguredPaymentMode,
  hasRazorpayWebhookSecret,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import { getEmailSenderConfig } from "@/lib/email/resend";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  const databaseConfigured = isSupabaseConfigured();
  const emailSender = getEmailSenderConfig();
  const emailConfigured = emailSender.configured;
  const cronConfigured = Boolean(
    process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 16
  );

  let databaseReachable: boolean | null = null;
  if (
    databaseConfigured &&
    process.env.NODE_ENV !== "test" &&
    process.env.VITEST !== "true"
  ) {
    try {
      const supabase = await createClient();
      const probe = supabase
        .from("categories")
        .select("id", { count: "exact", head: true })
        .limit(1);
      const timeout = new Promise<{ error: { message: string } }>((resolve) =>
        setTimeout(() => resolve({ error: { message: "timeout" } }), 2500)
      );
      const res = await Promise.race([probe, timeout]);
      databaseReachable = !res.error;
    } catch {
      databaseReachable = false;
    }
  }

  const isHealthy = databaseReachable !== false;

  return NextResponse.json(
    {
      ok: isHealthy,
      status: isHealthy ? "healthy" : "degraded",
      service: "biznexpedia",
      version: process.env.npm_package_version || "0.1.0",
      paymentMode: getConfiguredPaymentMode(),
      razorpayConfigured: isRazorpayConfigured(),
      webhookConfigured: hasRazorpayWebhookSecret(),
      databaseConfigured,
      databaseReachable,
      emailConfigured,
      emailSenderWarning: emailSender.isFreeMailDomain
        ? "free_mail_domain_unverified"
        : emailSender.isSandboxSender
        ? "sandbox_sender_only"
        : null,
      cronConfigured,
      rateLimitBackend:
        process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
          ? "upstash_redis"
          : databaseConfigured
          ? "supabase_postgres"
          : "memory_fallback",
      timestamp: new Date().toISOString(),
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
