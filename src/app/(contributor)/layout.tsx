import type { Metadata } from "next";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { ContributorShell } from "@/components/layout/contributor-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ContributorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAuthenticatedUser();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });

  return (
    <ContributorShell
      userName={ctx.profile?.full_name ?? ""}
      userEmail={ctx.email}
      avatarUrl={ctx.profile?.avatar_url ?? null}
      accountType={entitlement.accountType}
      isPremiumActive={entitlement.isPremiumActive}
      planLabel={entitlement.planLabel}
      isStaff={ctx.isEditorialStaff}
    >
      {children}
    </ContributorShell>
  );
}
