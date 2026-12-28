import { requireAdminUser } from "@/lib/auth/rbac";
import { getAccountSubscriptionConfig } from "@/lib/subscriptions/account-entitlements";
import { getManualPaymentInstructions } from "@/lib/subscriptions/manual-requests";
import { getEffectivePaymentGatewaySettings } from "@/lib/razorpay/gateway-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryPricingRow } from "@/components/admin/category-pricing-row";
import { ManualPaymentSettingsPanel } from "@/components/admin/manual-payment-settings-panel";
import { PaymentGatewaySettingsPanel } from "@/components/admin/payment-gateway-settings-panel";
import { SubscriptionSettingsPanel } from "@/components/admin/subscription-settings-panel";
import type { Category } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const ctx = await requireAdminUser();
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    admin = await createClient();
  }

  const [{ data: categories }, accountConfig, manualInstructions, gatewaySettings] = await Promise.all([
    admin.from("categories").select("*").order("sort_order"),
    getAccountSubscriptionConfig(admin),
    getManualPaymentInstructions(admin),
    getEffectivePaymentGatewaySettings(admin),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Platform Settings
        </h1>
        <p className="text-sm text-slate-600">
          Configure Individual &amp; Business Premium prices (INR), 365-day duration, media upload limits, and category rules.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Account Subscriptions &amp; Media Limits (Individual &amp; Business)
          </CardTitle>
          <CardDescription>
            Controls authoritative server-side Razorpay checkout prices (production: ₹399/yr Individual, ₹599/yr Business), subscription validity days, and Free/Premium media limits.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!ctx.isAdmin ? (
            <p className="text-sm text-slate-500">
              Administrator privileges are required to modify subscription settings.
            </p>
          ) : (
            <SubscriptionSettingsPanel
              initialConfig={accountConfig}
              isSuperAdmin={ctx.isSuperAdmin}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Dual Payment Gateway &amp; Tax Configuration
          </CardTitle>
          <CardDescription>
            Independently enable or disable Manual Payment and Razorpay Online Payment, view gateway health, and set optional GST/tax percentage.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!ctx.isAdmin ? (
            <p className="text-sm text-slate-500">
              Administrator privileges are required to modify payment gateway settings.
            </p>
          ) : (
            <PaymentGatewaySettingsPanel initialGateway={gatewaySettings} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Manual Payment Instructions (UPI / Bank Transfer)
          </CardTitle>
          <CardDescription>
            Configure the real UPI or bank transfer details displayed to users when Manual Payment is enabled. Leave blank if payment details should be shared only via support.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!ctx.isAdmin ? (
            <p className="text-sm text-slate-500">
              Administrator privileges are required to modify manual payment settings.
            </p>
          ) : (
            <ManualPaymentSettingsPanel
              initialInstructions={manualInstructions}
              paymentMode={gatewaySettings.envMode}
              manualEnabled={gatewaySettings.manualEnabled}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Directory Category Overrides (INR)</CardTitle>
          <CardDescription>
            Base profile listing fees per directory category. Individual and Business profiles allow free creation and manage Premium upgrades via Account Subscriptions above.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!ctx.isAdmin ? (
            <p className="text-sm text-slate-500">
              Administrator privileges are required to modify platform pricing settings.
            </p>
          ) : (
            ((categories as Category[]) ?? []).map((cat) => (
              <CategoryPricingRow key={cat.id} category={cat} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
