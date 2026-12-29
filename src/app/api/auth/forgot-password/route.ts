import { NextResponse } from "next/server";
import { resolveSafeAppOrigin } from "@/lib/auth/oauth";
import { getEmailSenderConfig, sendAuthOtpEmail } from "@/lib/email/resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

function isRateLimitError(msg: string, status?: number, code?: string): boolean {
  const lower = `${msg} ${code ?? ""}`.toLowerCase();
  return (
    status === 429 ||
    lower.includes("rate limit") ||
    lower.includes("over_email_send_rate_limit") ||
    lower.includes("only request this after") ||
    lower.includes("security purposes")
  );
}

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

  const appOrigin = resolveSafeAppOrigin(request);
  const resetRedirectTo = `${appOrigin}/auth/callback?next=/auth/reset-password`;

  try {
    if (getEmailSenderConfig().configured && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const admin = createAdminClient();
        if (typeof admin.auth?.admin?.generateLink === "function") {
          const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
            type: "recovery",
            email,
            options: {
              redirectTo: resetRedirectTo,
            },
          });

          if (!linkError && linkData?.properties?.email_otp) {
            const mailResult = await sendAuthOtpEmail({
              to: email,
              fullName:
                typeof linkData.user?.user_metadata?.full_name === "string"
                  ? linkData.user.user_metadata.full_name
                  : undefined,
              otpCode: linkData.properties.email_otp,
              purpose: "recovery",
            });
            if (mailResult.sent) {
              return NextResponse.json({ ok: true, email, deliveryChannel: "resend" });
            }
          } else if (linkError) {
            const errMeta = linkError as { status?: number; code?: string; message: string };
            if (isRateLimitError(errMeta.message, errMeta.status, errMeta.code)) {
              return NextResponse.json(
                {
                  error:
                    "Email delivery limit reached. Please wait before requesting another password reset email (or configure Custom SMTP in Supabase Authentication settings).",
                },
                { status: 429 }
              );
            }
            const lowerMsg = errMeta.message.toLowerCase();
            if (
              lowerMsg.includes("not found") ||
              lowerMsg.includes("unable to find") ||
              lowerMsg.includes("no user")
            ) {
              return NextResponse.json({ ok: true, email });
            }
          }
        }
      } catch (resendErr) {
        console.error(
          "[POST /api/auth/forgot-password] Resend OTP delivery failed, falling back to Supabase Auth:",
          resendErr
        );
      }
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: resetRedirectTo,
    });

    if (error) {
      const errMeta = error as { status?: number; code?: string; message: string };
      console.error("[POST /api/auth/forgot-password] Reset email error:", errMeta.message);

      if (isRateLimitError(errMeta.message, errMeta.status, errMeta.code)) {
        return NextResponse.json(
          {
            error:
              "Email delivery limit reached. Please wait before requesting another password reset email (or configure Custom SMTP in Supabase Authentication settings).",
          },
          { status: 429 }
        );
      }
    }

    // Preserve anti-enumeration on non-rate-limit outcomes while never faking success on 429
    return NextResponse.json({ ok: true, email });
  } catch (err) {
    console.error("[POST /api/auth/forgot-password] Unhandled exception:", err);
    return NextResponse.json(
      { error: "Unable to process password reset right now." },
      { status: 500 }
    );
  }
}
