"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, HelpCircle, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function VerificationReviewActions({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState<string | null>(null);

  async function decide(decision: "verified" | "rejected" | "more_info_required") {
    setLoading(decision);
    try {
      await fetch(`/api/admin/verification/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reviewerNotes: notes,
          moreInfoRequest: decision === "more_info_required" ? notes : "",
        }),
      });
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Reviewer note or additional info request..."
        className="h-9 text-xs"
      />
      <div className="flex shrink-0 gap-1.5">
        <Button
          size="sm"
          variant="royal"
          disabled={Boolean(loading)}
          onClick={() => decide("verified")}
        >
          {loading === "verified" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BadgeCheck className="h-3.5 w-3.5" />}
          Verify
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(loading)}
          onClick={() => decide("more_info_required")}
        >
          <HelpCircle className="h-3.5 w-3.5 text-amber-600" /> Ask Info
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={Boolean(loading)}
          onClick={() => decide("rejected")}
        >
          <XCircle className="h-3.5 w-3.5" /> Reject
        </Button>
      </div>
    </div>
  );
}
