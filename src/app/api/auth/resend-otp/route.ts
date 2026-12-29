import { NextResponse } from "next/server";
import { resolveSafeAppOrigin, sanitizeAuthRedirectPath } from "@/lib/auth/oauth";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { resendOtpSchema } from "@/lib/validation/schemas";
import { isSupabaseConfigured } from "@/lib/utils";

async function isEmailAlreadyConfirmed(email: string): Promise<boolean> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  try {
    const admin = createAdminClient();
    const listApi = admin.auth?.admin?.listUsers;
    if (typeof listApi !== "function") return false;
    const { data, error } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (error || !data?.users) return false;
    const match = data.users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === email
    );
    return Boolean(match?.email_confirmed_at);
  } catch {
    return false;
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
  const rl = await checkRateLimit(`auth:resend-otp:${ip}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many resend requests. Please wait a few minutes." },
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

  const parsed = resendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter a valid email address." },
      { status: 400 }
    );
  }

  const { email, redirectTo } = parsed.data;
  const normalizedEmail = email.toLowerCase();
  const appOrigin = resolveSafeAppOrigin(request);
  const safeNext = sanitizeAuthRedirectPath(redirectTo, "/dashboard");

  try {
    // Prevent false "new code sent" UX when user already verified via link/OAuth
    if (await isEmailAlreadyConfirmed(normalizedEmail)) {
      return NextResponse.json(
        {
          error:
            "This email address is already verified. Please sign in with your email and password.",
          alreadyVerified: true,
        },
        { status: 409 }
      );
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: normalizedEmail,
      options: {
        emailRedirectTo: `${appOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (
        error.status === 429 ||
        msg.includes("rate limit") ||
        msg.includes("only request this after") ||
        msg.includes("security purposes")
      ) {
        return NextResponse.json(
          { error: "Please wait 60 seconds before requesting another verification code." },
          { status: 429 }
        );
      }
      console.error("[POST /api/auth/resend-otp] Resend error:", error.message);
      return NextResponse.json(
        { error: "Could not resend verification code. Please try again later." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error("[POST /api/auth/resend-otp] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to resend verification code right now." },
      { status: 500 }
    );
  }
}
