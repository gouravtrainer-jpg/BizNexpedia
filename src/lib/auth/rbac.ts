import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ensureUserProfile } from "@/lib/auth/ensure-user-profile";
import { isSupabaseConfigured } from "@/lib/utils";
import type { AppRole, UserProfile } from "@/types/database";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  profile: UserProfile | null;
  roles: AppRole[];
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isEditorialStaff: boolean;
}

export async function getCurrentUserContext(): Promise<AuthenticatedContext | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  let [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from("user_profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
  ]);

  if (!profile) {
    profile = await ensureUserProfile(supabase, user);
    if (!roleRows || roleRows.length === 0) {
      const refreshedRoles = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      roleRows = refreshedRoles.data;
    }
  }

  const roles: AppRole[] =
    roleRows && roleRows.length > 0
      ? (roleRows.map((r) => r.role) as AppRole[])
      : ["contributor"];

  const isSuperAdmin = roles.includes("super_admin");
  const isAdmin = isSuperAdmin || roles.includes("admin");
  const isEditorialStaff = isAdmin || roles.includes("editor");

  return {
    userId: user.id,
    email: user.email ?? "",
    profile: (profile as UserProfile) ?? null,
    roles,
    isAdmin,
    isSuperAdmin,
    isEditorialStaff,
  };
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedContext> {
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    redirect("/auth/login");
  }
  return ctx;
}

export async function requireEditorialOrAdminUser(): Promise<AuthenticatedContext> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isEditorialStaff) {
    redirect("/dashboard?error=unauthorized");
  }
  return ctx;
}

export async function requireAdminUser(): Promise<AuthenticatedContext> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isEditorialStaff) {
    redirect("/dashboard?error=unauthorized");
  }
  if (!ctx.isAdmin) {
    redirect("/admin?error=admin_required");
  }
  return ctx;
}

export async function requireSuperAdminUser(): Promise<AuthenticatedContext> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isEditorialStaff) {
    redirect("/dashboard?error=unauthorized");
  }
  if (!ctx.isSuperAdmin) {
    redirect("/admin?error=super_admin_required");
  }
  return ctx;
}

export async function requireAdminApi(): Promise<
  | { ok: true; ctx: AuthenticatedContext }
  | { ok: false; status: 401 | 403; error: string }
> {
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return { ok: false, status: 401, error: "Authentication required." };
  }
  if (!ctx.isAdmin) {
    return { ok: false, status: 403, error: "Administrator privileges required." };
  }
  return { ok: true, ctx };
}

export async function requireStaffApi(): Promise<
  | { ok: true; ctx: AuthenticatedContext }
  | { ok: false; status: 401 | 403; error: string }
> {
  const ctx = await getCurrentUserContext();
  if (!ctx) {
    return { ok: false, status: 401, error: "Authentication required." };
  }
  if (!ctx.isEditorialStaff) {
    return { ok: false, status: 403, error: "Editorial or administrator privileges required." };
  }
  return { ok: true, ctx };
}
