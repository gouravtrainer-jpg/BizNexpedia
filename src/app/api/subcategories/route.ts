import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { IAC_PROFESSIONAL_CATEGORY_OPTIONS } from "@/lib/profiles/iac";
import { WKA_TALENT_CATEGORY_OPTIONS } from "@/lib/profiles/wka";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const categorySlug = String(searchParams.get("categorySlug") ?? "").trim().toLowerCase();

  const fallbackOptions =
    categorySlug === "iac"
      ? IAC_PROFESSIONAL_CATEGORY_OPTIONS.filter((x) => x !== "Other")
      : categorySlug === "wka"
      ? WKA_TALENT_CATEGORY_OPTIONS.filter((x) => x !== "Other")
      : [];

  if (!isSupabaseConfigured() || !categorySlug) {
    return NextResponse.json({ options: fallbackOptions });
  }

  try {
    const supabase = await createClient();
    const { data: catRow } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", categorySlug)
      .maybeSingle();

    if (!catRow?.id) {
      return NextResponse.json({ options: fallbackOptions });
    }

    const { data: rows, error } = await supabase
      .from("profile_subcategories")
      .select("id, label, slug, sort_order")
      .eq("category_id", catRow.id)
      .eq("status", "approved")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !rows || rows.length === 0) {
      return NextResponse.json({ options: fallbackOptions });
    }

    return NextResponse.json({
      options: rows.map((r) => r.label),
      items: rows,
    });
  } catch {
    return NextResponse.json({ options: fallbackOptions });
  }
}
