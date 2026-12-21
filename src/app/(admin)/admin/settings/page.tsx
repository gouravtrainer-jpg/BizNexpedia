import { requireAdminUser } from "@/lib/auth/rbac";
import { getAccountSubscriptionConfig } from "@/lib/subscriptions/account-entitlements";
import { getManualPaymentInstructions } from "@/lib/subscriptions/manual-requests";
import { getConfiguredPaymentMode } from "@/lib/razorpay/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryPricingRow } from "@/components/admin/category-pricing-row";
import { ManualPaymentSettingsPanel } from "@/components/admin/manual-payment-settings-panel";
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

  const [{ data: categories }, accountConfig, manualInstructions] = await Promise.all([
    admin.from("categories").select("*").order("sort_order"),
    getAccountSubscriptionConfig(admin),
    getManualPaymentInstructions(admin),
  ]);
  const paymentMode = getConfiguredPaymentMode();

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
            Controls authoritative server-side Razorpay checkout prices (defaults: ₹299/yr Individual, ₹499/yr Business), subscription validity days, and Free/Premium media limits.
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
            Manual Payment Instructions (UPI / Bank Transfer)
          </CardTitle>
          <CardDescription>
            Configure the real UPI or bank transfer details displayed to users while <code className="font-mono">PAYMENT_MODE=manual</code> is active. Leave blank if payment details should be shared only via support.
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
              paymentMode={paymentMode}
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
