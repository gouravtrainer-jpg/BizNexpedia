import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { isSupabaseConfigured } from "@/lib/utils";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  email: z.string().trim().email("Enter a valid email address.").max(180),
  topic: z.enum([
    "general",
    "registration",
    "editorial",
    "verification",
    "billing",
    "razorpay",
    "refund_cancellation",
    "articles",
    "technical",
    "partnerships",
    "correction",
  ]),
  subject: z.string().trim().min(4, "Subject must be at least 4 characters.").max(180),
  message: z.string().trim().min(15, "Please describe your request (min 15 characters).").max(3000),
  biznexId: z.string().trim().max(40).optional().default(""),
  website: z.string().optional().default(""), // honeypot
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Please review the support form fields." },
      { status: 400 }
    );
  }

  // Silently accept honeypot bot submissions without hitting downstream APIs
  if (parsed.data.website.trim().length > 0) {
    return NextResponse.json({ ok: true }, { status: 202 });
  }

  const ip = getClientIp(request);
  try {
    const rl = await checkRateLimit(`contact:submit:${ip}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many support requests submitted. Please wait before trying again." },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }
  } catch (err) {
    console.error("[POST /api/contact] Rate limit check failed:", err);
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();
  const supportTo = (process.env.SUPPORT_EMAIL || "hello@biznexpedia.com").trim();
  const hasServiceRole = Boolean(isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY);

  let emailDelivered = false;
  let adminNotified = false;

  if (resendKey && emailFrom && supportTo) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [supportTo],
          reply_to: parsed.data.email,
          subject: `[BizNexpedia Support · ${parsed.data.topic}] ${parsed.data.subject}`,
          text: [
            `Name: ${parsed.data.name}`,
            `Email: ${parsed.data.email}`,
            `Topic: ${parsed.data.topic}`,
            parsed.data.biznexId ? `BizNexpedia ID: ${parsed.data.biznexId}` : null,
            "",
            parsed.data.message,
          ]
            .filter((line) => line !== null)
            .join("\n"),
        }),
      });
      emailDelivered = resp.ok;
      if (!resp.ok) {
        console.error("[POST /api/contact] Resend API returned non-OK:", resp.status);
      }
    } catch (err) {
      console.error("[POST /api/contact] Resend send error:", err);
    }
  }

  if (hasServiceRole) {
    try {
      const admin = createAdminClient();
      const { data: adminRoles } = await admin
        .from("user_roles")
        .select("user_id")
        .in("role", ["admin", "super_admin"]);

      const adminIds = Array.from(
        new Set((adminRoles ?? []).map((r) => r.user_id).filter(Boolean))
      );

      if (adminIds.length > 0) {
        await admin.from("notifications").insert(
          adminIds.map((uid) => ({
            user_id: uid,
            type: "support_inquiry",
            title: `Support (${parsed.data.topic}): ${parsed.data.subject.slice(0, 80)}`,
            message: `From ${parsed.data.name} (${parsed.data.email})${
              parsed.data.biznexId ? ` [${parsed.data.biznexId}]` : ""
            }: ${parsed.data.message.slice(0, 260)}`,
            action_url: "/admin/notifications",
            is_read: false,
            email_status: emailDelivered ? "sent" : "not_configured",
          }))
        );
        adminNotified = true;
      }

      await logAuditEvent({
        actorRole: "public",
        action: "support.inquiry_submitted",
        entityType: "support_request",
        details: {
          topic: parsed.data.topic,
          subject: parsed.data.subject,
          senderEmail: parsed.data.email,
          biznexId: parsed.data.biznexId || null,
          emailDelivered,
        },
        ipAddress: ip,
      });
    } catch (err) {
      console.error("[POST /api/contact] Admin notification dispatch failed:", err);
    }
  }

  if (!emailDelivered && !adminNotified) {
    return NextResponse.json(
      {
        error:
          `Support desk relay is currently unavailable. Please email ${supportTo || "hello@biznexpedia.com"} directly while server email credentials are configured.`,
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      emailDelivered,
      adminNotified,
    },
    { status: 201 }
  );
}
