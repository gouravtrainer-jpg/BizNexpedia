import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter a valid email address." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = getClientIp(request);

  const [ipRl, acctRl] = await Promise.all([
    checkRateLimit(`auth:forgot:ip:${ip}`, 10, 15 * 60_000),
    checkRateLimit(`auth:forgot:acct:${ip}:${email}`, 5, 15 * 60_000),
  ]);

  if (!ipRl.allowed || !acctRl.allowed) {
    const retryAfter = Math.max(ipRl.retryAfterSeconds, acctRl.retryAfterSeconds);
    return NextResponse.json(
      { error: "Too many password reset requests. Please try again shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      }
    );
  }

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appOrigin}/auth/callback?next=/auth/reset-password`,
    });

    if (error) {
      console.error("[POST /api/auth/forgot-password] Reset email error:", error.message);
    }

    // Always return success response on valid input to prevent email enumeration
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/auth/forgot-password] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to process password reset right now." },
      { status: 500 }
    );
  }
}
