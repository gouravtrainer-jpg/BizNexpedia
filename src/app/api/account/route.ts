import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const profileUpdateSchema = z.object({
  mode: z.literal("profile").optional().default("profile"),
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
  phoneCountryCode: z.string().trim().min(2).max(8),
  phoneNumber: z.string().trim().max(20).optional().default(""),
  accountType: z.enum(["individual", "business"]).optional(),
});

const passwordUpdateSchema = z.object({
  mode: z.literal("password"),
  currentPassword: z.string().min(6, "Current password is required.").max(128),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  }).catch(() => null);

  return NextResponse.json({
    userId: ctx.userId,
    email: ctx.email,
    roles: ctx.roles,
    accountType: entitlement?.accountType ?? ctx.profile?.account_type ?? "individual",
    profile: ctx.profile,
  });
}

export async function PATCH(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  try {
    const rl = await checkRateLimit(`account:update:${ctx.userId}:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many account update attempts. Please wait." },
        { status: 429 }
      );
    }
  } catch (err) {
    console.error("[PATCH /api/account] Rate limit failure:", err);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const supabase = await createClient();

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { mode?: unknown }).mode === "password"
  ) {
    const parsedPw = passwordUpdateSchema.safeParse(body);
    if (!parsedPw.success) {
      return NextResponse.json(
        { error: parsedPw.error.issues[0]?.message || "Invalid password input." },
        { status: 400 }
      );
    }

    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: ctx.email,
      password: parsedPw.data.currentPassword,
    });
    if (verifyErr) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 401 }
      );
    }

    const { error: pwErr } = await supabase.auth.updateUser({
      password: parsedPw.data.newPassword,
    });
    if (pwErr) {
      console.error("[PATCH /api/account] Password update error:", pwErr.message);
      return NextResponse.json(
        { error: "Unable to update password right now." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, mode: "password" });
  }

  const parsedProfile = profileUpdateSchema.safeParse(body);
  if (!parsedProfile.success) {
    return NextResponse.json(
      { error: parsedProfile.error.issues[0]?.message || "Invalid account profile details." },
      { status: 400 }
    );
  }

  const { fullName, phoneCountryCode, phoneNumber, accountType } = parsedProfile.data;
  const currentAccountType =
    ctx.profile?.account_type === "business" ? "business" : "individual";

  if (accountType && accountType !== currentAccountType && !ctx.isAdmin) {
    return NextResponse.json(
      {
        error:
          "Account type cannot be changed directly. Contact support or an administrator for account tier updates.",
      },
      { status: 403 }
    );
  }

  const updateRow: Record<string, unknown> = {
    full_name: fullName,
    phone_country_code: phoneCountryCode,
    phone_number: phoneNumber || "",
  };

  let updatedProfile: Record<string, unknown> | null = null;
  let updErr: { code?: string; message?: string } | null = null;

  if (accountType && accountType !== currentAccountType && ctx.isAdmin) {
    try {
      const admin = createAdminClient();
      const res = await admin
        .from("user_profiles")
        .update({ ...updateRow, account_type: accountType })
        .eq("id", ctx.userId)
        .select("*")
        .maybeSingle();
      updatedProfile = res.data as Record<string, unknown> | null;
      updErr = res.error;
    } catch {
      return NextResponse.json(
        { error: "Administrative service client is unavailable." },
        { status: 503 }
      );
    }
  } else {
    const res = await supabase
      .from("user_profiles")
      .update(updateRow)
      .eq("id", ctx.userId)
      .select("*")
      .maybeSingle();
    updatedProfile = res.data as Record<string, unknown> | null;
    updErr = res.error;
  }

  if (updErr) {
    console.error("[PATCH /api/account] user_profiles update failed:", updErr.message);
    return NextResponse.json(
      { error: "Failed to save account settings." },
      { status: 500 }
    );
  }

  await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      phone_country_code: phoneCountryCode,
      phone_number: phoneNumber || "",
    },
  });

  return NextResponse.json({
    ok: true,
    mode: "profile",
    accountType:
      ctx.isAdmin && accountType
        ? accountType
        : currentAccountType,
    profile: updatedProfile ?? ctx.profile,
  });
}
