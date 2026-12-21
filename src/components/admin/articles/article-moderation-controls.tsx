"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, EyeOff, Loader2, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ArticleModerationControls({
  kind,
  itemId,
}: {
  kind: "comment" | "review";
  itemId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function moderate(action: "approve" | "hide" | "reject" | "delete") {
    setBusy(action);
    setError(null);
    const endpoint =
      kind === "comment"
        ? `/api/admin/articles/comments/${itemId}`
        : `/api/admin/articles/reviews/${itemId}`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Action failed");
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void moderate("approve")}>
          {busy === "approve" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 text-emerald-600" />}
          Approve
        </Button>
        <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void moderate("hide")}>
          <EyeOff className="h-3.5 w-3.5 text-amber-600" />
          Hide
        </Button>
        <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void moderate("reject")}>
          <XCircle className="h-3.5 w-3.5 text-red-600" />
          Reject
        </Button>
        <Button size="sm" variant="destructive" disabled={Boolean(busy)} onClick={() => void moderate("delete")}>
          <Trash2 className="h-3.5 w-3.5" />
          Delete
        </Button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
