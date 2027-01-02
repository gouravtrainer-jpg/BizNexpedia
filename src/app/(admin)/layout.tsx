import type { Metadata } from "next";
import { Suspense } from "react";
import { requireEditorialOrAdminUser } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { AdminShell } from "@/components/layout/admin-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireEditorialOrAdminUser();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });

  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading Admin Portal...</div>}>
      <AdminShell
        userName={ctx.profile?.full_name ?? ""}
        userEmail={ctx.email}
        avatarUrl={ctx.profile?.avatar_url ?? null}
        accountType={entitlement.accountType}
        isPremiumActive={entitlement.isPremiumActive}
        planLabel={entitlement.planLabel}
        roles={ctx.roles}
      >
        {children}
      </AdminShell>
    </Suspense>
  );
}
