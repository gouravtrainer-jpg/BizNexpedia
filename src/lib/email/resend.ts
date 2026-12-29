const RESEND_API_ENDPOINT = "https://api.resend.com/emails";

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
]);

export type TransactionalEmailErrorCode =
  | "not_configured"
  | "unverified_domain"
  | "sandbox_recipient_restricted"
  | "rate_limited"
  | "unauthorized"
  | "network_error"
  | "provider_error";

export interface EmailSenderConfig {
  configured: boolean;
  apiKey: string | null;
  emailFrom: string | null;
  formattedFrom: string | null;
  senderAddress: string | null;
  senderDomain: string | null;
  isFreeMailDomain: boolean;
  isSandboxSender: boolean;
}

export interface SendTransactionalEmailInput {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface SendTransactionalEmailResult {
  sent: boolean;
  configured: boolean;
  id?: string;
  status?: number;
  errorCode?: TransactionalEmailErrorCode;
  error?: string;
}

function cleanEnvValue(value: string | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^['"]|['"]$/g, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function extractEmailAddress(raw: string): string {
  const angleMatch = raw.match(/<([^<>]+)>/);
  const candidate = (angleMatch ? angleMatch[1] : raw).trim().toLowerCase();
  return candidate;
}

export function getEmailSenderConfig(): EmailSenderConfig {
  const apiKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const emailFrom = cleanEnvValue(process.env.EMAIL_FROM);
  const configured = Boolean(apiKey && emailFrom);

  if (!emailFrom) {
    return {
      configured,
      apiKey,
      emailFrom: null,
      formattedFrom: null,
      senderAddress: null,
      senderDomain: null,
      isFreeMailDomain: false,
      isSandboxSender: false,
    };
  }

  const senderAddress = extractEmailAddress(emailFrom);
  const atIdx = senderAddress.lastIndexOf("@");
  const senderDomain = atIdx > 0 ? senderAddress.slice(atIdx + 1) : null;
  const formattedFrom = emailFrom.includes("<")
    ? emailFrom
    : `BizNexpedia <${senderAddress}>`;

  return {
    configured,
    apiKey,
    emailFrom,
    formattedFrom,
    senderAddress,
    senderDomain,
    isFreeMailDomain: Boolean(senderDomain && FREE_EMAIL_DOMAINS.has(senderDomain)),
    isSandboxSender: senderAddress === "onboarding@resend.dev",
  };
}

function classifyResendError(status: number, message: string): TransactionalEmailErrorCode {
  const lower = message.toLowerCase();
  if (lower.includes("domain is not verified")) {
    return "unverified_domain";
  }
  if (lower.includes("only send testing emails to your own email")) {
    return "sandbox_recipient_restricted";
  }
  if (status === 429) {
    return "rate_limited";
  }
  if (status === 401 || lower.includes("api key is invalid") || lower.includes("restricted")) {
    return "unauthorized";
  }
  return "provider_error";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendTransactionalEmail(
  input: SendTransactionalEmailInput
): Promise<SendTransactionalEmailResult> {
  const config = getEmailSenderConfig();
  if (!config.configured || !config.apiKey || !config.formattedFrom) {
    return {
      sent: false,
      configured: false,
      errorCode: "not_configured",
      error: "RESEND_API_KEY or EMAIL_FROM is not configured.",
    };
  }

  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((item) => item.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return {
      sent: false,
      configured: true,
      errorCode: "provider_error",
      error: "No recipient email address was provided.",
    };
  }

  try {
    const res = await fetch(RESEND_API_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.formattedFrom,
        to: recipients,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
        ...(input.replyTo ? { reply_to: input.replyTo.trim() } : {}),
      }),
    });

    const rawBody = await res.text().catch(() => "");
    let parsed: { id?: string; message?: string; error?: { message?: string } } | null = null;
    if (rawBody) {
      try {
        parsed = JSON.parse(rawBody) as {
          id?: string;
          message?: string;
          error?: { message?: string };
        };
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const errorMessage =
        parsed?.message ||
        parsed?.error?.message ||
        rawBody ||
        `Resend API request failed with status ${res.status}.`;
      const errorCode = classifyResendError(res.status, errorMessage);
      console.error("[email/resend] Delivery rejected:", {
        status: res.status,
        errorCode,
        from: config.senderAddress,
        message: errorMessage,
      });
      return {
        sent: false,
        configured: true,
        status: res.status,
        errorCode,
        error: errorMessage,
      };
    }

    return {
      sent: true,
      configured: true,
      status: res.status,
      ...(parsed?.id ? { id: parsed.id } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error contacting Resend API.";
    console.error("[email/resend] Network exception:", message);
    return {
      sent: false,
      configured: true,
      errorCode: "network_error",
      error: message,
    };
  }
}

export async function sendAuthOtpEmail(params: {
  to: string;
  fullName?: string;
  otpCode: string;
  purpose: "signup" | "recovery";
}): Promise<SendTransactionalEmailResult> {
  const cleanName = params.fullName?.trim();
  const greeting = cleanName ? `Hello ${cleanName},` : "Hello,";
  const isRecovery = params.purpose === "recovery";
  const subject = isRecovery
    ? "BizNexpedia Password Reset Verification Code"
    : "Your BizNexpedia Email Verification Code";
  const title = isRecovery
    ? "Reset Your BizNexpedia Password"
    : "Verify Your BizNexpedia Email";
  const lead = isRecovery
    ? "Enter this verification code on the BizNexpedia password reset page to verify your identity and choose a new password:"
    : "Enter this verification code on the BizNexpedia registration page to verify your email address and activate your account:";

  const text = [
    greeting,
    "",
    lead,
    "",
    `Verification Code: ${params.otpCode}`,
    "",
    "For your security, do not share this code with anyone. If you did not request this email, you can safely ignore it.",
    "",
    "— BizNexpedia Team",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#102B59;padding:20px 24px;color:#ffffff;">
      <div style="font-size:18px;font-weight:700;letter-spacing:0.2px;">BizNexpedia</div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px;">Knowledge. Discovery. Identity.</div>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 12px 0;font-size:20px;color:#102B59;">${escapeHtml(title)}</h1>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(lead)}</p>
      <div style="margin:20px 0;padding:16px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#475569;margin-bottom:6px;">Verification Code</div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#102B59;">${escapeHtml(params.otpCode)}</div>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">For your security, never share this code with anyone. If you did not request this code, you can safely ignore this message.</p>
    </div>
  </div>
</body>
</html>`;

  return sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html,
  });
}
