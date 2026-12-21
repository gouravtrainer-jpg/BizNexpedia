"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

export function OpenProofButton({ path, label = "View Payment Proof" }: { path: string; label?: string }) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleOpen() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/subscription-requests/proof?path=${encodeURIComponent(path)}`
      );
      const data = await response.json();
      if (!response.ok || !data.signedUrl) {
        setError(data.error || "Unable to open payment proof.");
        return;
      }
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      setError("Network error while loading signed proof URL.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <Button type="button" variant="outline" size="sm" disabled={loading} onClick={handleOpen}>
        {loading ? "Opening..." : label}
      </Button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </div>
  );
}
