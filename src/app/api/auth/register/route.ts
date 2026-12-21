import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { registerSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Supabase environment variables are missing. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`auth:register:${ip}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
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
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid registration details." },
      { status: 400 }
    );
  }

  const { fullName, email, password, phoneCountryCode, phoneNumber, accountType, redirectTo } = parsed.data;
  const normalizedAccountType = accountType === "business" ? "business" : "individual";
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;
  const safeNext =
    redirectTo &&
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/\\")
      ? redirectTo
      : "/dashboard";

  try {
    const supabase = await createClient();
    const { data: signUpData, error } = await supabase.auth.signUp({
      email: email.toLowerCase(),
      password,
      options: {
        emailRedirectTo: `${appOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        data: {
          full_name: fullName,
          phone_country_code: phoneCountryCode,
          phone_number: phoneNumber ?? "",
          account_type: normalizedAccountType,
        },
      },
    });

    if (!error && signUpData?.user && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      await ensureUserProfile(supabase, signUpData.user).catch(() => null);
    }

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("already") || msg.includes("registered")) {
        return NextResponse.json(
          { error: "An account with this email is already registered." },
          { status: 409 }
        );
      }
      if (msg.includes("rate limit")) {
        return NextResponse.json(
          { error: "Registration rate limit reached. Please wait a few minutes." },
          { status: 429 }
        );
      }
      console.error("[POST /api/auth/register] Sign-up error:", error.message);
      return NextResponse.json(
        { error: "Could not create account. Please verify your details and try again." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/auth/register] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to complete registration right now." },
      { status: 500 }
    );
  }
}
