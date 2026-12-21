"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Lock, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountSubscriptionConfig } from "@/types/database";

export function SubscriptionSettingsPanel({
  initialConfig,
  isSuperAdmin,
}: {
  initialConfig: AccountSubscriptionConfig;
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [individualRupees, setIndividualRupees] = useState(
    String(Math.round(initialConfig.individual_premium_amount_paise / 100))
  );
  const [businessRupees, setBusinessRupees] = useState(
    String(Math.round(initialConfig.business_premium_amount_paise / 100))
  );
  const [validityDays, setValidityDays] = useState(String(initialConfig.validity_days));
  const [gracePeriodDays, setGracePeriodDays] = useState(
    String(initialConfig.grace_period_days ?? 0)
  );
  const [indFreeGallery, setIndFreeGallery] = useState(
    String(initialConfig.individual_free_max_gallery_images)
  );
  const [indPremGallery, setIndPremGallery] = useState(
    String(initialConfig.individual_premium_max_gallery_images)
  );
  const [bizFreeGallery, setBizFreeGallery] = useState(
    String(initialConfig.business_free_max_gallery_images)
  );
  const [bizPremGallery, setBizPremGallery] = useState(
    String(initialConfig.business_premium_max_gallery_images)
  );
  const [maxImagesPerArticle, setMaxImagesPerArticle] = useState(
    String(initialConfig.max_images_per_article)
  );
  const [maxImageSizeMb, setMaxImageSizeMb] = useState(
    String(Math.max(1, Math.round(initialConfig.max_image_size_bytes / (1024 * 1024))))
  );
  const [maxStorageMb, setMaxStorageMb] = useState(
    String(Math.max(10, Math.round(initialConfig.max_premium_storage_bytes / (1024 * 1024))))
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isSuperAdmin) {
      setError("Only Super Administrators can update platform subscription pricing and limits.");
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "account_subscriptions",
          individualPremiumRupees: Math.max(0, Number(individualRupees || "299")),
          businessPremiumRupees: Math.max(0, Number(businessRupees || "499")),
          validityDays: Math.max(1, Number(validityDays || "365")),
          gracePeriodDays: Math.max(0, Math.min(90, Number(gracePeriodDays || "0"))),
          individualFreeMaxGallery: Math.max(0, Number(indFreeGallery || "0")),
          individualPremiumMaxGallery: Math.max(0, Number(indPremGallery || "10")),
          businessFreeMaxGallery: Math.max(0, Number(bizFreeGallery || "0")),
          businessPremiumMaxGallery: Math.max(0, Number(bizPremGallery || "10")),
          maxImagesPerArticle: Math.max(1, Number(maxImagesPerArticle || "10")),
          maxImageSizeMb: Math.max(1, Number(maxImageSizeMb || "5")),
          maxPremiumStorageMb: Math.max(10, Number(maxStorageMb || "500")),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to update subscription configuration.");
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("Network error saving subscription configuration.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {!isSuperAdmin && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Read-only mode: Only <code className="font-mono font-semibold">super_admin</code>{" "}
            accounts can edit Individual/Business subscription prices, validity duration, grace
            period, or media quota settings.
          </span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saved && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Subscription pricing, duration, grace period, and media limits saved.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="ind-price">Individual Premium (₹ / year)</Label>
          <Input
            id="ind-price"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={individualRupees}
            onChange={(e) => setIndividualRupees(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="biz-price">Business Premium (₹ / year)</Label>
          <Input
            id="biz-price"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={businessRupees}
            onChange={(e) => setBusinessRupees(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sub-days">Subscription Duration (Days)</Label>
          <Input
            id="sub-days"
            type="number"
            min={1}
            disabled={!isSuperAdmin}
            value={validityDays}
            onChange={(e) => setValidityDays(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grace-days">Grace Period (Days)</Label>
          <Input
            id="grace-days"
            type="number"
            min={0}
            max={90}
            disabled={!isSuperAdmin}
            value={gracePeriodDays}
            onChange={(e) => setGracePeriodDays(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="ind-free-gal">Ind Free Extra Images</Label>
          <Input
            id="ind-free-gal"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={indFreeGallery}
            onChange={(e) => setIndFreeGallery(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ind-prem-gal">Ind Premium Gallery</Label>
          <Input
            id="ind-prem-gal"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={indPremGallery}
            onChange={(e) => setIndPremGallery(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="biz-free-gal">Biz Free Extra Images</Label>
          <Input
            id="biz-free-gal"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={bizFreeGallery}
            onChange={(e) => setBizFreeGallery(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="biz-prem-gal">Biz Premium Gallery</Label>
          <Input
            id="biz-prem-gal"
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={bizPremGallery}
            onChange={(e) => setBizPremGallery(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="art-max-img">Max Images per Article</Label>
          <Input
            id="art-max-img"
            type="number"
            min={1}
            disabled={!isSuperAdmin}
            value={maxImagesPerArticle}
            onChange={(e) => setMaxImagesPerArticle(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="max-img-mb">Max File Size (MB)</Label>
          <Input
            id="max-img-mb"
            type="number"
            min={1}
            disabled={!isSuperAdmin}
            value={maxImageSizeMb}
            onChange={(e) => setMaxImageSizeMb(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="max-store-mb">Premium Storage Quota (MB)</Label>
          <Input
            id="max-store-mb"
            type="number"
            min={10}
            disabled={!isSuperAdmin}
            value={maxStorageMb}
            onChange={(e) => setMaxStorageMb(e.target.value)}
          />
        </div>
      </div>

      {isSuperAdmin && (
        <Button type="submit" variant="royal" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Subscription &amp; Media Rules
        </Button>
      )}
    </form>
  );
}
