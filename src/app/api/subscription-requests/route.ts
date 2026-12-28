import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { subscriptionRequestCreateSchema } from "@/lib/validation/schemas";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import {
  createManualSubscriptionRequest,
  listUserSubscriptionRequests,
} from "@/lib/subscriptions/manual-requests";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ requests: [] });
  }

  try {
    const requests = await listUserSubscriptionRequests(ctx.userId, admin);
    return NextResponse.json({ requests });
  } catch {
    return NextResponse.json({ error: "Failed to load subscription requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`sub:req:create:${ctx.userId}:${ip}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many manual subscription requests. Please wait before trying again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = subscriptionRequestCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid subscription request details." },
      { status: 400 }
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Subscription request service is temporarily unavailable." },
      { status: 503 }
    );
  }

  const proofPath = parsed.data.proofStoragePath?.trim() ?? "";
  if (proofPath) {
    const expectedPrefix = `${ctx.userId}/payment-proof/`;
    if (!proofPath.startsWith(expectedPrefix) || proofPath.includes("..")) {
      return NextResponse.json(
        { error: "Invalid payment proof attachment path." },
        { status: 400 }
      );
    }
  }

  try {
    const gateway = await getEffectivePaymentGatewaySettings(admin);
    if (!gateway.manualEnabled) {
      return NextResponse.json(
        { error: "Manual payment submissions are currently disabled by administrator." },
        { status: 503 }
      );
    }

    // Authoritatively resolve user's actual account type from centralized entitlements
    const entitlement = await getUserAccountEntitlement(ctx.userId, { client: admin });
    if (entitlement.isPremiumActive) {
      return NextResponse.json(
        { error: "Your Premium subscription is already active." },
        { status: 409 }
      );
    }

    const amountPaise =
      parsed.data.paymentAmountRupees !== null && parsed.data.paymentAmountRupees !== undefined
        ? Math.round(parsed.data.paymentAmountRupees * 100)
        : null;

    const result = await createManualSubscriptionRequest({
      userId: ctx.userId,
      userEmail: ctx.email,
      userName: ctx.profile?.full_name ?? ctx.email,
      accountType: parsed.data.accountType ?? entitlement.accountType,
      paymentMethod: parsed.data.paymentMethod,
      transactionReference: parsed.data.transactionReference,
      paymentAmountPaise: amountPaise,
      paymentDate: parsed.data.paymentDate ?? null,
      proofStoragePath: proofPath,
      note: parsed.data.note,
      ipAddress: ip,
    });

    if (result.conflict) {
      return NextResponse.json({ error: result.conflict }, { status: 409 });
    }

    return NextResponse.json({ ok: true, request: result.request }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/subscription-requests] Error:", err);
    return NextResponse.json(
      { error: "Failed to submit manual subscription request." },
      { status: 500 }
    );
  }
}
