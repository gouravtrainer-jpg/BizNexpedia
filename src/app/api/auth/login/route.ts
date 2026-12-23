import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { resolvePostAuthRedirectPath } from "@/lib/auth/oauth";
import { createClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";
import type { AppRole } from "@/types/database";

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter a valid email and password." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = getClientIp(request);

  const [ipRl, acctRl] = await Promise.all([
    checkRateLimit(`auth:login:ip:${ip}`, 25, 15 * 60_000),
    checkRateLimit(`auth:login:acct:${ip}:${email}`, 10, 15 * 60_000),
  ]);

  if (!ipRl.allowed || !acctRl.allowed) {
    const retryAfter = Math.max(ipRl.retryAfterSeconds, acctRl.retryAfterSeconds);
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      }
    );
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });

    if (error) {
      return NextResponse.json(
        { error: "Invalid email or password, or email not verified yet." },
        { status: 401 }
      );
    }

    let redirectTo = "/dashboard";
    if (data?.user && typeof supabase.from === "function") {
      await ensureUserProfile(supabase, data.user).catch(() => null);
      const { data: roleRows } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id);
      const roles = ((roleRows ?? []).map((r) => (r as { role: AppRole }).role)) as AppRole[];
      redirectTo = resolvePostAuthRedirectPath({ roles });
    }

    return NextResponse.json({ ok: true, redirectTo });
  } catch (err) {
    console.error("[POST /api/auth/login] Sign-in error:", err);
    return NextResponse.json(
      { error: "Unable to complete sign-in right now." },
      { status: 500 }
    );
  }
}
