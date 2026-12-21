import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AccountType, UserProfile } from "@/types/database";

export function deriveAccountTypeFromUser(user: User): AccountType {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return meta.account_type === "business" ? "business" : "individual";
}

/**
 * Ensures every authenticated Supabase user has exactly one matching row in `public.user_profiles`
 * and at least a base `contributor` role in `public.user_roles`, idempotently without overwriting
 * existing user customization or creating duplicate entries.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: User,
  adminOverride?: SupabaseClient
): Promise<UserProfile | null> {
  if (!user?.id) return null;

  const { data: existing } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (existing) {
    return existing as UserProfile;
  }

  let writer: SupabaseClient = supabase;
  if (adminOverride) {
    writer = adminOverride;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      writer = createAdminClient();
    } catch {
      writer = supabase;
    }
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = (user.email ?? "").toLowerCase();
  const fullName =
    typeof meta.full_name === "string" && meta.full_name.trim().length > 0
      ? meta.full_name.trim()
      : email.split("@")[0] || "Member";
  const phoneCountryCode =
    typeof meta.phone_country_code === "string" && meta.phone_country_code.trim().length > 0
      ? meta.phone_country_code.trim()
      : "+91";
  const phoneNumber =
    typeof meta.phone_number === "string" ? meta.phone_number.trim() : "";
  const avatarUrl =
    typeof meta.avatar_url === "string" && meta.avatar_url.trim().length > 0
      ? meta.avatar_url.trim()
      : null;
  const accountType = deriveAccountTypeFromUser(user);

  const insertWithAccountType = {
    id: user.id,
    full_name: fullName,
    email,
    account_type: accountType,
    phone_country_code: phoneCountryCode,
    phone_number: phoneNumber,
    avatar_url: avatarUrl,
  };

  let res = await writer
    .from("user_profiles")
    .upsert(insertWithAccountType, { onConflict: "id", ignoreDuplicates: true })
    .select("*")
    .maybeSingle();

  if (
    res.error &&
    (res.error.code === "42703" || (res.error.message ?? "").includes("account_type"))
  ) {
    const basePayload = {
      id: user.id,
      full_name: fullName,
      email,
      phone_country_code: phoneCountryCode,
      phone_number: phoneNumber,
      avatar_url: avatarUrl,
    };
    res = await writer
      .from("user_profiles")
      .upsert(basePayload, { onConflict: "id", ignoreDuplicates: true })
      .select("*")
      .maybeSingle();
  }

  // Ensure default contributor role exists idempotently
  await writer
    .from("user_roles")
    .upsert({ user_id: user.id, role: "contributor" }, { onConflict: "user_id,role", ignoreDuplicates: true });

  if (res.data) {
    return res.data as UserProfile;
  }

  const { data: reloaded } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return (reloaded as UserProfile) ?? null;
}
