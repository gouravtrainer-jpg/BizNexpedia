"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AdminProfileCategoryOverride({
  profileId,
  initialLabel,
  pendingCustomLabel,
  options,
}: {
  profileId: string;
  initialLabel: string;
  pendingCustomLabel?: string;
  options: readonly string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(pendingCustomLabel || initialLabel || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function applyLabel(labelToSet: string) {
    if (!labelToSet.trim()) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/admin/subcategories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_profile_category",
          profileId,
          label: labelToSet.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error || "Failed to update profile category.");
        return;
      }
      setMsg(`Assigned approved category "${labelToSet.trim()}" to profile.`);
      router.refresh();
    } catch {
      setErr("Network error assigning category.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
      <p className="font-semibold text-navy-900">
        Change / Approve Category on This Profile
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={options.includes(selected) ? selected : ""}
          onChange={(e) => {
            if (e.target.value) setSelected(e.target.value);
          }}
          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
        >
          <option value="">Select approved category...</option>
          {options
            .filter((o) => o !== "Other")
            .map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
        </select>
        <Input
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          placeholder="Approved category label"
          className="h-8 w-52 bg-white text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant="royal"
          disabled={busy || !selected.trim()}
          onClick={() => void applyLabel(selected)}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          Assign Category
        </Button>
      </div>
      {msg && <p className="text-emerald-700">{msg}</p>}
      {err && <p className="text-red-600">{err}</p>}
    </div>
  );
}
