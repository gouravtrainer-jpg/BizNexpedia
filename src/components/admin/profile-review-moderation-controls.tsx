"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProfileReviewModerationControls({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function runAction(action: "approve" | "reject" | "delete") {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/profiles/reviews/${reviewId}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void runAction("approve")}
        className="h-7 gap-1 border-emerald-300 text-xs text-emerald-700 hover:bg-emerald-50"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
        Approve
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void runAction("reject")}
        className="h-7 gap-1 border-amber-300 text-xs text-amber-800 hover:bg-amber-50"
      >
        <X className="h-3 w-3" />
        Decline
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void runAction("delete")}
        className="h-7 gap-1 border-red-300 text-xs text-red-700 hover:bg-red-50"
      >
        <Trash2 className="h-3 w-3" />
        Delete
      </Button>
    </div>
  );
}
