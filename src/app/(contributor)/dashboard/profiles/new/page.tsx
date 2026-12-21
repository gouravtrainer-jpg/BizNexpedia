import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { DynamicProfileEditor } from "@/components/forms/dynamic-profile-editor";
import type { Category, CategoryField } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function NewProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  await requireAuthenticatedUser();
  const { category } = await searchParams;
  const supabase = await createClient();

  const [{ data: categories }, { data: fields }] = await Promise.all([
    supabase.from("categories").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("category_fields").select("*").order("sort_order"),
  ]);

  return (
    <DynamicProfileEditor
      categories={(categories as Category[]) ?? []}
      categoryFields={(fields as CategoryField[]) ?? []}
      initialCategorySlug={category}
    />
  );
}
