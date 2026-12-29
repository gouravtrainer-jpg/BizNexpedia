import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { resolvePostAuthRedirectPath } from "@/lib/auth/oauth";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { verifyOtpSchema } from "@/lib/validation/schemas";
import { isSupabaseConfigured } from "@/lib/utils";
import type { AppRole } from "@/types/database";

async function fetchRolesForVerifiedUser(
  userId: string,
  sessionClient: SupabaseClient
): Promise<AppRole[]> {
  let reader: SupabaseClient | null = null;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      reader = createAdminClient();
    } catch {
      reader = null;
    }
  }
  if (!reader && typeof sessionClient.from === "function") {
    reader = sessionClient;
  }
  if (!reader) return ["contributor"];

  try {
    const { data } = await reader
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const roles = (data ?? []).map((row) => (row as { role: AppRole }).role);
    return roles.length > 0 ? roles : ["contributor"];
  } catch {
    return ["contributor"];
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`auth:verify-otp:${ip}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a few minutes." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = verifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid verification code." },
      { status: 400 }
    );
  }

  const { email, token, type, redirectTo } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token,
      type,
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("rate limit")) {
        return NextResponse.json(
          { error: "Too many attempts. Please wait a moment and try again." },
          { status: 429 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Invalid or expired verification code. Please check the code or request a new one.",
        },
        { status: 400 }
      );
    }

    if (data?.user) {
      await ensureUserProfile(supabase, data.user).catch(() => null);
      if (type === "recovery") {
        return NextResponse.json(
          { ok: true, redirectTo: "/auth/reset-password" },
          { status: 200 }
        );
      }
      const roles = await fetchRolesForVerifiedUser(data.user.id, supabase);
      const finalDestination = resolvePostAuthRedirectPath({
        requestedNext: redirectTo ?? "/dashboard",
        roles,
      });
      return NextResponse.json({ ok: true, redirectTo: finalDestination }, { status: 200 });
    }

    return NextResponse.json(
      { ok: true, redirectTo: type === "recovery" ? "/auth/reset-password" : "/dashboard" },
      { status: 200 }
    );
  } catch (err) {
    console.error("[POST /api/auth/verify-otp] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to verify email code right now." },
      { status: 500 }
    );
  }
}
