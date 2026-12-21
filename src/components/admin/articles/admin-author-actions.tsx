"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, HelpCircle, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AdminAuthorApplicationActions({
  applicationId,
}: {
  applicationId: string;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function act(action: "approve" | "reject" | "request_more_info") {
    setBusy(action);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/articles/authors/${applicationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "Action failed");
        return;
      }
      setNote("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Reviewer note / feedback (required for reject or more info)..."
        className="h-8 text-xs"
      />
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="royal" disabled={Boolean(busy)} onClick={() => void act("approve")} className="h-7 px-2.5 text-xs">
          {busy === "approve" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          Approve
        </Button>
        <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void act("request_more_info")} className="h-7 px-2.5 text-xs">
          <HelpCircle className="h-3 w-3 text-amber-600" />
          Request Info
        </Button>
        <Button size="sm" variant="destructive" disabled={Boolean(busy)} onClick={() => void act("reject")} className="h-7 px-2.5 text-xs">
          <XCircle className="h-3 w-3" />
          Reject
        </Button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

export function AdminAuthorStatusControls({
  authorId,
  isSuspended,
}: {
  authorId: string;
  isSuspended: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setErr(null);
    try {
      const action = isSuspended ? "restore" : "suspend";
      const res = await fetch(`/api/admin/articles/authors/${authorId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: reason }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr(d.error || "Failed");
        return;
      }
      setReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        {!isSuspended && (
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional)"
            className="h-7 w-40 text-xs"
          />
        )}
        <Button
          size="sm"
          variant={isSuspended ? "royal" : "outline"}
          disabled={busy}
          onClick={() => void toggle()}
          className="h-7 px-2.5 text-xs"
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : isSuspended ? (
            <RotateCcw className="h-3 w-3" />
          ) : (
            <Ban className="h-3 w-3 text-red-600" />
          )}
          {isSuspended ? "Restore Author" : "Suspend"}
        </Button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

export function AdminArticleReportActions({ reportId }: { reportId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function mark(status: "reviewed" | "dismissed") {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/articles/reports/${reportId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex gap-1.5">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void mark("reviewed")} className="h-7 px-2 text-xs">
        Mark Reviewed
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void mark("dismissed")} className="h-7 px-2 text-xs">
        Dismiss
      </Button>
    </div>
  );
}
