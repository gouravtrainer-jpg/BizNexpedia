import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const subscribeSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
});

/**
 * Newsletter opt-in endpoint.
 * Active ONLY when Resend email delivery (RESEND_API_KEY + EMAIL_FROM) is configured.
 */
export async function POST(request: Request) {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();

  if (!resendKey || !emailFrom) {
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

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [parsed.data.email.toLowerCase()],
        subject: "Welcome to BizNexpedia Knowledge Digest",
        text: "Thank you for subscribing to BizNexpedia's editorial knowledge digest.",
      }),
    });

    if (!resp.ok) {
      return NextResponse.json(
        { error: "Unable to confirm newsletter subscription right now." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to contact newsletter email provider." },
      { status: 502 }
    );
  }
}
