"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RoleToggleControls({
  userId,
  currentRoles,
  isSuperAdmin,
}: {
  userId: string;
  currentRoles: string[];
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isSuperAdmin) {
    return <span className="text-xs text-slate-400">Super Admin required</span>;
  }

  async function toggleRole(role: "editor" | "admin", hasRole: boolean) {
    setError(null);
    setLoading(role);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          role,
          action: hasRole ? "revoke" : "grant",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed");
        return;
      }
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-1.5">
        {(["editor", "admin"] as const).map((r) => {
          const has = currentRoles.includes(r);
          return (
            <Button
              key={r}
              size="sm"
              variant={has ? "royal" : "outline"}
              disabled={Boolean(loading)}
              onClick={() => toggleRole(r, has)}
              className="h-7 px-2 text-xs"
            >
              {loading === r ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              {has ? `Revoke ${r}` : `Grant ${r}`}
            </Button>
          );
        })}
      </div>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
