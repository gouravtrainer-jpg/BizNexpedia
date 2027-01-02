import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { getCurrentUserContext } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { buildOrganizationJsonLd, serializeJsonLd } from "@/lib/seo";

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getCurrentUserContext();
  const entitlement = ctx
    ? await getUserAccountEntitlement(ctx.userId, {
        isEditorialStaff: ctx.isEditorialStaff,
        isAdmin: ctx.isAdmin,
      })
    : null;
  const organizationJsonLd = buildOrganizationJsonLd();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(organizationJsonLd),
        }}
      />
      <PublicNavbar
        isAuthenticated={Boolean(ctx)}
        isStaff={Boolean(ctx?.isEditorialStaff)}
        user={
          ctx && entitlement
            ? {
                name: ctx.profile?.full_name ?? "",
                email: ctx.email,
                avatarUrl: ctx.profile?.avatar_url ?? null,
                accountType: entitlement.accountType,
                isPremiumActive: entitlement.isPremiumActive,
                planLabel: entitlement.planLabel,
              }
            : null
        }
      />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
