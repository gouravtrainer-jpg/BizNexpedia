import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/utils";

const trackSchema = z.object({
  profileId: z.string().uuid(),
  eventType: z.enum(["view", "contact_click"]),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Analytics service is unavailable." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid analytics payload." },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);

  try {
    const rl = await checkRateLimit(`analytics:track:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many requests." },
        { status: 429 }
      );
    }
  } catch (err) {
    console.error("[POST /api/analytics/track] Rate limit check failed:", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { ok: false, error: "Unable to record analytics event." },
      { status: 500 }
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.warn("[POST /api/analytics/track] Service client unavailable.");
    return NextResponse.json(
      { ok: false, error: "Analytics service is unavailable." },
      { status: 503 }
    );
  }

  try {
    const { profileId, eventType } = parsed.data;
    const viewerHash = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);

    const { data: recorded, error } = await admin.rpc("record_profile_analytics_event", {
      p_profile_id: profileId,
      p_event_type: eventType,
      p_viewer_hash: viewerHash,
      p_referrer: request.headers.get("referer") ?? "",
      p_user_agent: request.headers.get("user-agent") ?? "",
    });

    if (error) {
      console.error("[POST /api/analytics/track] RPC error:", {
        profileId,
        code: error.code,
        message: error.message,
      });
      return NextResponse.json(
        { ok: false, error: "Unable to record analytics event." },
        { status: 500 }
      );
    }

    if (!recorded) {
      return NextResponse.json(
        { ok: false, error: "Profile not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/analytics/track] Unexpected error:", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { ok: false, error: "Unable to record analytics event." },
      { status: 500 }
    );
  }
}
