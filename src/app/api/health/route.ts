import { NextResponse } from "next/server";
import {
  getConfiguredPaymentMode,
  hasRazorpayWebhookSecret,
  isRazorpayConfigured,
} from "@/lib/razorpay/client";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "biznexpedia",
      paymentMode: getConfiguredPaymentMode(),
      razorpayConfigured: isRazorpayConfigured(),
      webhookConfigured: hasRazorpayWebhookSecret(),
      databaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
