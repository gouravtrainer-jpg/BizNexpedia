import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import {
  mapOAuthCallbackErrorKey,
  resolvePostAuthRedirectPath,
  resolveSafeAppOrigin,
  sanitizeAuthRedirectPath,
} from "@/lib/auth/oauth";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";
import type { AppRole } from "@/types/database";

async function fetchRolesForUser(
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
  if (!reader) {
    return ["contributor"];
  }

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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = resolveSafeAppOrigin(request);

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`auth:callback:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const oauthError = searchParams.get("error");
  const oauthErrorCode = searchParams.get("error_code");
  const oauthErrorDesc = searchParams.get("error_description");
  if (oauthError || oauthErrorCode) {
    const errorKey = mapOAuthCallbackErrorKey({
      error: oauthError,
      errorCode: oauthErrorCode,
      errorDescription: oauthErrorDesc,
    });
    return NextResponse.redirect(`${origin}/auth/login?error=${errorKey}`);
  }

  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");
  const safeNext = sanitizeAuthRedirectPath(rawNext, "/dashboard");

  if (code && isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      const errorKey = mapOAuthCallbackErrorKey({
        error: error.message,
        errorCode: (error as { code?: string }).code ?? null,
      });
      return NextResponse.redirect(`${origin}/auth/login?error=${errorKey}`);
    }

    if (data?.user) {
      const email = (data.user.email ?? "").trim();
      const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      const provider = (data.user.app_metadata as Record<string, unknown> | undefined)
        ?.provider;
      const isGoogleMissingOrUnverified =
        !email || (provider === "google" && meta.email_verified === false);

      if (isGoogleMissingOrUnverified) {
        await supabase.auth.signOut().catch(() => null);
        return NextResponse.redirect(`${origin}/auth/login?error=google_missing_email`);
      }

      await ensureUserProfile(supabase, data.user).catch(() => null);
      const roles = await fetchRolesForUser(data.user.id, supabase);
      const finalDestination = resolvePostAuthRedirectPath({
        requestedNext: rawNext,
        roles,
      });
      return NextResponse.redirect(`${origin}${finalDestination}`);
    }

    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_failed`);
}
