import { NextResponse } from "next/server";
import { z } from "zod";
import { getEmailSenderConfig, sendTransactionalEmail } from "@/lib/email/resend";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const subscribeSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
});

/**
 * Newsletter opt-in endpoint.
 * Active ONLY when Resend email delivery (RESEND_API_KEY + EMAIL_FROM) is configured.
 */
export async function POST(request: Request) {
  if (!getEmailSenderConfig().configured) {
    return NextResponse.json(
      { error: "Newsletter email delivery is not configured yet." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const rl = await checkRateLimit(`article:newsletter:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many subscription requests." }, { status: 429 });
  }

  const parsed = subscribeSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email address." },
      { status: 400 }
    );
  }

  const result = await sendTransactionalEmail({
    to: parsed.data.email.toLowerCase(),
    subject: "Welcome to BizNexpedia Knowledge Digest",
    text: "Thank you for subscribing to BizNexpedia's editorial knowledge digest.",
  });

  if (!result.sent) {
    return NextResponse.json(
      { error: "Unable to confirm newsletter subscription right now." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
