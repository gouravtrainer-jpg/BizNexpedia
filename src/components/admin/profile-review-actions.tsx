"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  EyeOff,
  FileWarning,
  Globe,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { EditorialStatus, PublicationStatus } from "@/types/database";

export function ProfileReviewActions({
  profileId,
  editorialStatus,
  publicationStatus,
  isFeatured,
  isAdmin,
}: {
  profileId: string;
  editorialStatus: EditorialStatus;
  publicationStatus: PublicationStatus;
  isFeatured: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [fieldKey, setFieldKey] = useState("");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runAction(
    action: string,
    extra?: { isFeatured?: boolean; featuredRank?: number | null }
  ) {
    setError(null);
    setLoadingAction(action);
    try {
      const res = await fetch(`/api/admin/profiles/${profileId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          note: note.trim() || undefined,
          fieldKey: fieldKey.trim() || undefined,
          ...extra,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed");
        return;
      }
      setNote("");
      setFieldKey("");
      router.refresh();
    } catch {
      setError("Network error while performing action.");
    } finally {
      setLoadingAction(null);
    }
  }

  return (
    <Card className="border-navy-200 bg-white">
      <CardHeader>
        <CardTitle className="text-base">Editorial & Publication Controls</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="reviewNote">Review / Correction / Rejection Note</Label>
            <Textarea
              id="reviewNote"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Required when requesting corrections, rejecting, or suspending..."
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fieldKey">Target Field Key (Optional for Corrections)</Label>
            <Input
              id="fieldKey"
              value={fieldKey}
              onChange={(e) => setFieldKey(e.target.value)}
              placeholder="e.g., overview, website_url, cin_or_udyam"
            />
          </div>
        </div>

        {/* Editorial Actions */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {editorialStatus === "submitted" && (
            <Button
              size="sm"
              variant="outline"
              disabled={Boolean(loadingAction)}
              onClick={() => runAction("start_review")}
            >
              {loadingAction === "start_review" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Start Review
            </Button>
          )}

          {["submitted", "under_review"].includes(editorialStatus) && (
            <>
              <Button
                size="sm"
                variant="royal"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("approve")}
              >
                <CheckCircle2 className="h-4 w-4" /> Approve Editorial
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("request_changes")}
              >
                <FileWarning className="h-4 w-4 text-amber-600" /> Request Corrections
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("reject")}
              >
                <XCircle className="h-4 w-4" /> Reject
              </Button>
            </>
          )}
        </div>

        {/* Publication Actions (Admin only) */}
        {isAdmin && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {publicationStatus !== "published" && editorialStatus === "approved" && (
              <Button
                size="sm"
                variant="default"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("publish")}
              >
                <Globe className="h-4 w-4 text-emerald-400" /> Publish Live
              </Button>
            )}

            {publicationStatus === "published" && (
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("unpublish")}
              >
                <EyeOff className="h-4 w-4" /> Unpublish
              </Button>
            )}

            {publicationStatus !== "suspended" && (
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("suspend")}
              >
                <ShieldAlert className="h-4 w-4 text-red-600" /> Suspend
              </Button>
            )}

            {publicationStatus !== "archived" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("archive")}
              >
                <Archive className="h-4 w-4" /> Archive
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(loadingAction)}
                onClick={() => runAction("restore")}
              >
                <RotateCcw className="h-4 w-4" /> Restore
              </Button>
            )}

            <Button
              size="sm"
              variant={isFeatured ? "gold" : "outline"}
              disabled={Boolean(loadingAction)}
              onClick={() => runAction("toggle_featured", { isFeatured: !isFeatured })}
            >
              <Star className="h-4 w-4" />
              {isFeatured ? "Featured (Click to Unfeature)" : "Mark Featured"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
