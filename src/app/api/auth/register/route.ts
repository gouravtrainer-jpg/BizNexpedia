import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { resolveSafeAppOrigin } from "@/lib/auth/oauth";
import { getEmailSenderConfig, sendAuthOtpEmail } from "@/lib/email/resend";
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

  try {
    const emailRedirectTo = `${appOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const userMetadata = {
      full_name: fullName,
      phone_country_code: phoneCountryCode,
      phone_number: phoneNumber ?? "",
      account_type: normalizedAccountType,
    };

    const senderConfig = getEmailSenderConfig();
    let createdNewUserIdForRollback: string | null = null;

    if (senderConfig.configured && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const admin = createAdminClient();
        if (typeof admin.auth?.admin?.generateLink === "function") {
          let alreadyConfirmed = false;
          if (typeof admin.auth?.admin?.listUsers === "function") {
            const { data: listed } = await admin.auth.admin.listUsers({
              page: 1,
              perPage: 200,
            });
            const match = listed?.users?.find(
              (u) => (u.email ?? "").trim().toLowerCase() === normalizedEmail
            );
            if (match?.email_confirmed_at) {
              alreadyConfirmed = true;
            }
          }

          if (alreadyConfirmed) {
            return NextResponse.json(
              {
                error:
                  "An account with this email is already registered (for example via Google Sign-In or password). Please sign in or reset your password.",
              },
              { status: 409 }
            );
          }

          const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
            type: "signup",
            email: normalizedEmail,
            password,
            options: {
              redirectTo: emailRedirectTo,
              data: userMetadata,
            },
          });

          if (!linkError && linkData?.user && linkData.properties?.email_otp) {
            createdNewUserIdForRollback = linkData.user.id;
            const mailResult = await sendAuthOtpEmail({
              to: normalizedEmail,
              fullName,
              otpCode: linkData.properties.email_otp,
              purpose: "signup",
            });

            if (mailResult.sent) {
              const supabase = await createClient();
              await ensureUserProfile(supabase, linkData.user).catch(() => null);
              return NextResponse.json(
                {
                  ok: true,
                  email: normalizedEmail,
                  requiresEmailOtp: true,
                  deliveryChannel: "resend",
                  redirectTo: safeNext,
                },
                { status: 201 }
              );
            }

            if (typeof admin.auth?.admin?.deleteUser === "function") {
              await admin.auth.admin.deleteUser(linkData.user.id).catch(() => null);
              createdNewUserIdForRollback = null;
            }
          }
        }
      } catch (resendErr) {
        console.error(
          "[POST /api/auth/register] Resend OTP delivery failed, falling back to Supabase Auth:",
          resendErr
        );
        if (createdNewUserIdForRollback) {
          try {
            const admin = createAdminClient();
            if (typeof admin.auth?.admin?.deleteUser === "function") {
              await admin.auth.admin.deleteUser(createdNewUserIdForRollback).catch(() => null);
            }
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    }

    const supabase = await createClient();
    const { data: signUpData, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo,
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
          {
            error:
              "Verification email cooldown or rate limit reached. Please wait 60 seconds and try again.",
          },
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
