import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { resolveSafeAppOrigin } from "@/lib/auth/oauth";
import { sendRegistrationOtpEmail } from "@/lib/email/auth-otp";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { registerSchema } from "@/lib/validation/schemas";
import { isSupabaseConfigured } from "@/lib/utils";

function isAlreadyRegisteredMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("already") ||
    lower.includes("registered") ||
    lower.includes("exists")
  );
}

function isRateLimitError(msg: string, status?: number): boolean {
  const lower = msg.toLowerCase();
  return (
    status === 429 ||
    lower.includes("rate limit") ||
    lower.includes("security purposes") ||
    lower.includes("only request this after")
  );
}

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

  const { fullName, email, password, phoneCountryCode, phoneNumber, accountType, redirectTo } =
    parsed.data;
  const normalizedEmail = email.toLowerCase();
  const normalizedAccountType = accountType === "business" ? "business" : "individual";
  const appOrigin = resolveSafeAppOrigin(request);
  const safeNext =
    redirectTo &&
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/\\")
      ? redirectTo
      : "/dashboard";
  const emailCallbackUrl = `${appOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
  const userMetadata = {
    full_name: fullName,
    phone_country_code: phoneCountryCode,
    phone_number: phoneNumber ?? "",
    account_type: normalizedAccountType,
  };

  try {
    const supabase = await createClient();
    const canSendOtpViaResend = Boolean(
      process.env.RESEND_API_KEY?.trim() &&
        process.env.EMAIL_FROM?.trim() &&
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    );

    if (canSendOtpViaResend) {
      try {
        const admin = createAdminClient();
        const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
          type: "signup",
          email: normalizedEmail,
          password,
          options: {
            redirectTo: emailCallbackUrl,
            data: userMetadata,
          },
        });

        if (!linkErr && linkData?.user) {
          await ensureUserProfile(supabase, linkData.user).catch(() => null);
          const otpCode = linkData.properties?.email_otp?.trim();
          if (otpCode) {
            const mailResult = await sendRegistrationOtpEmail({
              to: normalizedEmail,
              fullName,
              otpCode,
            });
            if (mailResult.sent) {
              return NextResponse.json(
                {
                  ok: true,
                  email: normalizedEmail,
                  requiresEmailOtp: true,
                  otpDelivery: "resend",
                  redirectTo: safeNext,
                },
                { status: 201 }
              );
            }
          }

          // If Resend failed transiently after user creation, fall back to Supabase resend
          await supabase.auth
            .resend({
              type: "signup",
              email: normalizedEmail,
              options: { emailRedirectTo: emailCallbackUrl },
            })
            .catch(() => null);

          return NextResponse.json(
            {
              ok: true,
              email: normalizedEmail,
              requiresEmailOtp: true,
              otpDelivery: "supabase",
              redirectTo: safeNext,
            },
            { status: 201 }
          );
        }

        if (linkErr && !isAlreadyRegisteredMessage(linkErr.message)) {
          if (isRateLimitError(linkErr.message, linkErr.status)) {
            return NextResponse.json(
              { error: "Registration rate limit reached. Please wait a few minutes." },
              { status: 429 }
            );
          }
          console.error("[POST /api/auth/register] Admin generateLink error:", linkErr.message);
          return NextResponse.json(
            { error: "Could not create account. Please verify your details and try again." },
            { status: 400 }
          );
        }
      } catch (adminErr) {
        console.warn(
          "[POST /api/auth/register] Resend OTP path fallback to standard signUp:",
          adminErr instanceof Error ? adminErr.message : adminErr
        );
      }
    }

    const { data: signUpData, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo: emailCallbackUrl,
        data: userMetadata,
      },
    });

    if (error) {
      if (isAlreadyRegisteredMessage(error.message)) {
        return NextResponse.json(
          {
            error:
              "An account with this email is already registered (for example via Google Sign-In or password). Please sign in or reset your password.",
          },
          { status: 409 }
        );
      }
      if (isRateLimitError(error.message, error.status)) {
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

    // Supabase returns empty identities[] on repeated sign-up of an already-confirmed account
    // and intentionally sends NO confirmation email. Surface a clear 409 instead of a false success.
    if (
      signUpData?.user &&
      Array.isArray(signUpData.user.identities) &&
      signUpData.user.identities.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "An account with this email is already registered (for example via Google Sign-In or email/password). Please Sign In or use Forgot Password.",
        },
        { status: 409 }
      );
    }

    if (signUpData?.user && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      await ensureUserProfile(supabase, signUpData.user).catch(() => null);
    }

    return NextResponse.json(
      {
        ok: true,
        email: normalizedEmail,
        requiresEmailOtp: !signUpData?.session,
        otpDelivery: "supabase",
        redirectTo: safeNext,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/auth/register] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to complete registration right now." },
      { status: 500 }
    );
  }
}
