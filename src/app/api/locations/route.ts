import { NextResponse } from "next/server";
import { getIndiaCitiesForDistrict } from "@/lib/india/cities-server";
import {
  getIndiaDistrictsForState,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(`locations:read:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many location requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "states";
    const country = searchParams.get("country") || "India";
    const state = searchParams.get("state") || "";
    const district = searchParams.get("district") || "";
    const query = searchParams.get("q") || "";
    const rawLimit = Number(searchParams.get("limit") || "400");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 500)
      : 400;

    if (!isIndiaCountry(country)) {
      return NextResponse.json({
        items: [],
        international: true,
        source: "manual",
      });
    }

    if (type === "states") {
      const states = getIndiaStatesAndUts(query).map((s) => s.name);
      return NextResponse.json({
        items: states,
        source: "india-location-kit",
      });
    }

    if (type === "districts") {
      if (!state.trim()) {
        return NextResponse.json({ items: [], source: "india-location-kit" });
      }
      const districts = getIndiaDistrictsForState(state, query).map((d) => d.name);
      return NextResponse.json({
        items: districts,
        source: "india-location-kit",
      });
    }

    if (type === "cities") {
      if (!state.trim() && !district.trim()) {
        return NextResponse.json({ items: [], source: "india-pincode" });
      }
      const cities = getIndiaCitiesForDistrict({
        state,
        district,
        query,
        limit,
      });
      return NextResponse.json({
        items: cities,
        source: "india-pincode",
      });
    }

    return NextResponse.json(
      { error: "Invalid location query type." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[GET /api/locations] Lookup error:", err);
    return NextResponse.json(
      { error: "Unable to load location suggestions right now.", items: [] },
      { status: 500 }
    );
  }
}
