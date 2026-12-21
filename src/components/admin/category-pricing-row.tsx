"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInrFromPaise } from "@/lib/india/constants";
import type { Category } from "@/types/database";

export function CategoryPricingRow({ category }: { category: Category }) {
  const router = useRouter();
  const [isPaid, setIsPaid] = useState(category.is_paid_required);
  const [amountRupees, setAmountRupees] = useState(
    String(Math.round(category.default_plan_amount_paise / 100))
  );
  const [validityDays, setValidityDays] = useState(String(category.validity_days));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaved(false);
    setSaving(true);
    try {
      const amountPaise = Math.max(0, Math.round(Number(amountRupees || "0") * 100));
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categorySlug: category.slug,
          isPaidRequired: isPaid,
          amountPaise: isPaid ? amountPaise : 0,
          validityDays: Math.max(1, Number(validityDays || "365")),
        }),
      });
      if (res.ok) {
        setSaved(true);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
      <div>
        <p className="font-semibold text-navy-900">
          {category.name} ({category.id_prefix})
        </p>
        <p className="text-xs text-slate-500">
          Current: {isPaid ? formatInrFromPaise(Number(amountRupees) * 100) : "Free / Exempt"} ·{" "}
          {validityDays} days
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-navy-800">
          <input
            type="checkbox"
            checked={isPaid}
            onChange={(e) => setIsPaid(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Paid Required
        </label>

        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-500">₹</span>
          <Input
            type="number"
            disabled={!isPaid}
            value={isPaid ? amountRupees : "0"}
            onChange={(e) => setAmountRupees(e.target.value)}
            className="h-8 w-24 text-xs"
          />
        </div>

        <div className="flex items-center gap-1">
          <Input
            type="number"
            value={validityDays}
            onChange={(e) => setValidityDays(e.target.value)}
            className="h-8 w-20 text-xs"
          />
          <span className="text-xs text-slate-500">days</span>
        </div>

        <Button size="sm" variant="royal" onClick={save} disabled={saving} className="h-8">
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : saved ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save
        </Button>
      </div>
    </div>
  );
}
