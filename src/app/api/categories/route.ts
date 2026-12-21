import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ categories: [], fields: [] });
  }

  const supabase = await createClient();
  const [{ data: categories }, { data: fields }] = await Promise.all([
    supabase.from("categories").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("category_fields").select("*").order("sort_order"),
  ]);

  return NextResponse.json({
    categories: categories ?? [],
    fields: fields ?? [],
  });
}
