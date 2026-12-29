interface SendRegistrationOtpEmailInput {
  to: string;
  fullName?: string | null;
  otpCode: string;
}

export interface OtpEmailResult {
  sent: boolean;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Dispatches a clean, inbox-deliverable transactional verification OTP email via Resend
 * when RESEND_API_KEY and EMAIL_FROM are configured in the server environment.
 */
export async function sendRegistrationOtpEmail({
  to,
  fullName,
  otpCode,
}: SendRegistrationOtpEmailInput): Promise<OtpEmailResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();

  if (!resendKey || !emailFrom) {
    return { sent: false, error: "Resend email credentials are not configured." };
  }

  const safeName = escapeHtml((fullName ?? "").trim() || "Contributor");
  const safeCode = escapeHtml(otpCode.trim());
  const fromHeader = emailFrom.includes("<")
    ? emailFrom
    : `BizNexpedia <${emailFrom}>`;

  const html = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px 20px; color: #14243A;">
      <div style="border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; background: #FFFFFF;">
        <div style="background: #102B59; padding: 20px 24px; border-bottom: 3px solid #D4AF37;">
          <h1 style="margin: 0; font-size: 20px; color: #FFFFFF; font-family: Georgia, serif;">BizNexpedia</h1>
          <p style="margin: 4px 0 0; font-size: 12px; color: #F2D98B; letter-spacing: 0.08em; text-transform: uppercase;">Email Verification Code</p>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 12px; font-size: 15px; line-height: 1.6;">Hello ${safeName},</p>
          <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #475569;">
            Enter the verification code below on the registration page to verify your email address and activate your BizNexpedia Contributor account:
          </p>
          <div style="background: #F5F7FB; border: 1px solid #CBD5E1; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
            <span style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.25em; color: #102B59;">${safeCode}</span>
          </div>
          <p style="margin: 0 0 8px; font-size: 12px; color: #64748B; line-height: 1.5;">
            If you did not request this account, you can safely ignore this message.
          </p>
          <p style="margin: 16px 0 0; font-size: 12px; color: #64748B; border-top: 1px solid #F1F5F9; padding-top: 14px;">
            Need help? Contact us at <a href="mailto:hello@biznexpedia.com" style="color: #1D4ED8;">hello@biznexpedia.com</a>
          </p>
        </div>
      </div>
    </div>
  `.trim();

  const text = [
    `Hello ${(fullName ?? "").trim() || "Contributor"},`,
    "",
    `Your BizNexpedia email verification code is: ${otpCode.trim()}`,
    "",
    "Enter this verification code on https://biznexpedia.com/auth/register to activate your Contributor account.",
    "",
    "Need help? Contact hello@biznexpedia.com",
  ].join("\n");

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [to],
        subject: `Your BizNexpedia Verification Code: ${otpCode.trim()}`,
        html,
        text,
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      console.error("[auth-otp] Resend API rejected OTP email:", resp.status, errBody.slice(0, 200));
      return { sent: false, error: `Resend API returned status ${resp.status}` };
    }

    return { sent: true };
  } catch (err) {
    console.error(
      "[auth-otp] Network error calling Resend:",
      err instanceof Error ? err.message : err
    );
    return { sent: false, error: "Network error dispatching verification email." };
  }
}
