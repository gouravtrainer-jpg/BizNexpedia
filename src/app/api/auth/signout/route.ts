import { NextResponse } from "next/server";
import { resolveSafeAppOrigin } from "@/lib/auth/oauth";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

export async function POST(request: Request) {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  const origin = resolveSafeAppOrigin(request);
  return NextResponse.redirect(`${origin}/auth/login`, { status: 302 });
}
