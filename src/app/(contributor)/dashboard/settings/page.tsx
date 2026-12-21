import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { getUserAccountEntitlement } from "@/lib/subscriptions/account-entitlements";
import { AccountSettingsForm } from "@/components/forms/account-settings-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Account Settings",
};

export default async function AccountSettingsPage() {
  const ctx = await requireAuthenticatedUser();
  const entitlement = await getUserAccountEntitlement(ctx.userId, {
    isEditorialStaff: ctx.isEditorialStaff,
    isAdmin: ctx.isAdmin,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Account &amp; Profile Settings
        </h1>
        <p className="text-sm text-slate-600">
          Manage your BizNexpedia profile photo, account type, contact details, and password.
        </p>
      </div>

      <AccountSettingsForm
        email={ctx.email}
        roles={ctx.roles}
        initialFullName={ctx.profile?.full_name ?? ""}
        initialPhoneCode={ctx.profile?.phone_country_code ?? "+91"}
        initialPhoneNumber={ctx.profile?.phone_number ?? ""}
        initialAccountType={entitlement.accountType}
        initialAvatarUrl={ctx.profile?.avatar_url ?? null}
        isPremiumActive={entitlement.isPremiumActive}
        planLabel={entitlement.planLabel}
        isExpired={entitlement.isExpired}
        expiresAt={entitlement.expiresAt}
      />
    </div>
  );
}
