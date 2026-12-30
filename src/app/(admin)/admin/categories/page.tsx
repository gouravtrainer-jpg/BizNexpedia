import { redirect } from "next/navigation";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AdminSubcategoryManager } from "@/components/admin/admin-subcategory-manager";
import type { ProfileSubcategoryRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminProfileCategoriesPage() {
  const ctx = await requireEditorialOrAdminUser();
  if (!ctx.isAdmin) {
    redirect("/admin");
  }

  let db;
  try {
    db = createAdminClient();
  } catch {
    db = await createClient();
  }

  const { data: cats } = await db
    .from("categories")
    .select("id, slug, name, id_prefix")
    .in("slug", ["iac", "wka"])
    .order("sort_order", { ascending: true });

  const catIds = (cats ?? []).map((c) => c.id);
  const { data: items } =
    catIds.length > 0
      ? await db
          .from("profile_subcategories")
          .select("*")
          .in("category_id", catIds)
          .order("sort_order", { ascending: true })
      : { data: [] };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          IAC &amp; WKA Category Management
        </h1>
        <p className="text-sm text-slate-600">
          Add, edit, activate, and deactivate IAC &amp; WKA profile subcategories, and review contributor-submitted custom category requests.
        </p>
      </div>

      <AdminSubcategoryManager
        categories={(cats ?? []) as Array<{ id: string; slug: string; name: string; id_prefix: string }>}
        initialItems={(items ?? []) as ProfileSubcategoryRecord[]}
      />
    </div>
  );
}
