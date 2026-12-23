import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeExternalUrl } from "@/lib/utils";
import type { AccountType, UserProfile } from "@/types/database";

export function deriveAccountTypeFromUser(user: User): AccountType {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return meta.account_type === "business" ? "business" : "individual";
}

export function extractProfileSeedFromUser(user: User): {
  email: string;
  fullName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  avatarUrl: string | null;
  accountType: AccountType;
} {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = (user.email ?? "").trim().toLowerCase();

  const rawFullName =
    typeof meta.full_name === "string" && meta.full_name.trim().length > 0
      ? meta.full_name.trim()
      : typeof meta.name === "string" && meta.name.trim().length > 0
      ? meta.name.trim()
      : "";

  const fullName = rawFullName || email.split("@")[0] || "Member";

  const phoneCountryCode =
    typeof meta.phone_country_code === "string" && meta.phone_country_code.trim().length > 0
      ? meta.phone_country_code.trim()
      : "+91";
  const phoneNumber =
    typeof meta.phone_number === "string" ? meta.phone_number.trim() : "";

  const rawAvatarCandidate =
    typeof meta.avatar_url === "string" && meta.avatar_url.trim().length > 0
      ? meta.avatar_url.trim()
      : typeof meta.picture === "string" && meta.picture.trim().length > 0
      ? meta.picture.trim()
      : null;

  const avatarUrl = rawAvatarCandidate
    ? sanitizeExternalUrl(rawAvatarCandidate)
    : null;

  return {
    email,
    fullName,
    phoneCountryCode,
    phoneNumber,
    avatarUrl,
    accountType: deriveAccountTypeFromUser(user),
  };
}

/**
 * Ensures every authenticated Supabase user has exactly one matching row in `public.user_profiles`
 * and at least a base `contributor` role in `public.user_roles`, idempotently without overwriting
 * existing user customization, roles, subscriptions, or creating duplicate entries.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: User,
  adminOverride?: SupabaseClient
): Promise<UserProfile | null> {
  if (!user?.id) return null;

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

  const seed = extractProfileSeedFromUser(user);

  const { data: existing } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (existing) {
    const existingRow = existing as UserProfile;
    const backfillPatch: Partial<Pick<UserProfile, "avatar_url" | "full_name">> = {};

    if (!existingRow.avatar_url && seed.avatarUrl) {
      backfillPatch.avatar_url = seed.avatarUrl;
    }
    if ((!existingRow.full_name || existingRow.full_name.trim().length === 0) && seed.fullName) {
      backfillPatch.full_name = seed.fullName;
    }

    if (Object.keys(backfillPatch).length > 0) {
      try {
        const tableApi = writer.from("user_profiles");
        if (typeof tableApi?.update === "function") {
          const { data: updated } = await tableApi
            .update(backfillPatch)
            .eq("id", user.id)
            .select("*")
            .maybeSingle();
          if (updated) {
            return updated as UserProfile;
          }
        }
      } catch {
        // Non-fatal: preserve existing record cleanly
      }
    }

    return existingRow;
  }

  const insertWithAccountType = {
    id: user.id,
    full_name: seed.fullName,
    email: seed.email,
    account_type: seed.accountType,
    phone_country_code: seed.phoneCountryCode,
    phone_number: seed.phoneNumber,
    avatar_url: seed.avatarUrl,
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
      full_name: seed.fullName,
      email: seed.email,
      phone_country_code: seed.phoneCountryCode,
      phone_number: seed.phoneNumber,
      avatar_url: seed.avatarUrl,
    };
    res = await writer
      .from("user_profiles")
      .upsert(basePayload, { onConflict: "id", ignoreDuplicates: true })
      .select("*")
      .maybeSingle();
  }

  // Assign default contributor role ONLY (never automatically assign admin/super_admin)
  await writer
    .from("user_roles")
    .upsert(
      { user_id: user.id, role: "contributor" },
      { onConflict: "user_id,role", ignoreDuplicates: true }
    );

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
