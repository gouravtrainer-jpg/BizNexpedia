import type { SupabaseClient } from "@supabase/supabase-js";
import { slugifySubcategoryLabel } from "@/lib/profiles/iac-wka-shared";

export async function fetchApprovedSubcategoryLabels(
  client: SupabaseClient,
  categoryId: string
): Promise<string[] | undefined> {
  try {
    const queryBuilder = client.from("profile_subcategories") as unknown as {
      select?: (cols: string) => {
        eq: (c: string, v: unknown) => {
          eq: (c: string, v: unknown) => {
            eq: (c: string, v: unknown) => {
              order: (c: string, opts: { ascending: boolean }) => PromiseLike<{
                data?: Array<{ label: string }> | null;
                error?: unknown;
              }>;
            };
          };
        };
      };
    };
    if (typeof queryBuilder?.select !== "function") return undefined;

    const { data, error } = await queryBuilder
      .select("label")
      .eq("category_id", categoryId)
      .eq("status", "approved")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !Array.isArray(data) || data.length === 0) {
      return undefined;
    }
    return data.map((row) => row.label).filter(Boolean);
  } catch {
    return undefined;
  }
}

export async function recordPendingCustomSubcategory(params: {
  client: SupabaseClient;
  categoryId: string;
  label: string;
  userId: string;
  profileId: string;
}): Promise<void> {
  const cleanLabel = params.label.trim().slice(0, 140);
  const slug = slugifySubcategoryLabel(cleanLabel);
  if (!cleanLabel || !slug) return;

  try {
    const table = params.client.from("profile_subcategories") as unknown as {
      select?: (cols: string) => {
        eq: (c: string, v: unknown) => {
          eq: (c: string, v: unknown) => {
            maybeSingle: () => PromiseLike<{
              data?: { id: string; status: string } | null;
            }>;
          };
        };
      };
      insert?: (row: Record<string, unknown>) => PromiseLike<{ error?: unknown }>;
    };

    if (typeof table?.select !== "function" || typeof table?.insert !== "function") {
      return;
    }

    const { data: existing } = await table
      .select("id, status")
      .eq("category_id", params.categoryId)
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      return;
    }

    await table.insert({
      category_id: params.categoryId,
      label: cleanLabel,
      slug,
      status: "pending",
      is_active: false,
      sort_order: 500,
      requested_by_user_id: params.userId,
      requested_profile_id: params.profileId,
    });
  } catch {
    // Non-fatal if migration hasn't run yet in mock environments
  }
}
