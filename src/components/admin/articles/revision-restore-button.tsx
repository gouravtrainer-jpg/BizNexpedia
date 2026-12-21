"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RevisionRestoreButton({
  articleId,
  revisionId,
  revisionNumber,
  canRestore,
}: {
  articleId: string;
  revisionId: string;
  revisionNumber: number;
  canRestore: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!canRestore) return null;

  async function handleRestore() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/articles/${articleId}/revisions/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisionId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "Restore failed");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void handleRestore()}
        className="h-7 px-2 text-xs"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <History className="h-3 w-3" />}
        Restore #{revisionNumber}
      </Button>
      {err && <span className="text-[10px] text-red-600">{err}</span>}
    </div>
  );
}
