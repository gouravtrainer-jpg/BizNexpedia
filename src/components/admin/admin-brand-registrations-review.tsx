"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Clock,
  ExternalLink,
  FileLock2,
  HelpCircle,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { formatIstDateTime } from "@/lib/india/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  BrandRegistrationRecord,
  BrandRegistrationVerificationStatus,
} from "@/types/database";

function RegStatusBadge({ status }: { status: BrandRegistrationVerificationStatus }) {
  if (status === "verified") {
    return (
      <Badge variant="success" className="gap-1">
        <BadgeCheck className="h-3 w-3" /> Verified
      </Badge>
    );
  }
  if (status === "rejected") {
    return <Badge variant="danger">Rejected</Badge>;
  }
  if (status === "more_info_required") {
    return <Badge variant="warning">Correction Needed</Badge>;
  }
  return <Badge variant="neutral">Pending</Badge>;
}

function RegistrationReviewRow({
  profileId,
  registration,
  isAdmin,
}: {
  profileId: string;
  registration: BrandRegistrationRecord;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(registration.verification_notes ?? "");
  const [correctionNote, setCorrectionNote] = useState("");
  const [loadingDecision, setLoadingDecision] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function submitDecision(decision: BrandRegistrationVerificationStatus) {
    setFeedback(null);
    setLoadingDecision(decision);
    try {
      const res = await fetch(
        `/api/admin/profiles/${profileId}/registrations/${registration.id}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            verificationNotes: notes,
            correctionNote,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(data.error || "Failed to update verification status.");
        return;
      }
      setFeedback(`Status updated to ${decision.replace(/_/g, " ")}.`);
      setCorrectionNote("");
      router.refresh();
    } finally {
      setLoadingDecision(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={registration.registration_group === "main" ? "royal" : "neutral"}>
              {registration.registration_group === "main" ? "Main Statutory" : "Additional"}
            </Badge>
            <h4 className="text-sm font-semibold text-navy-900">
              {registration.registration_name}
            </h4>
            <RegStatusBadge status={registration.verification_status} />
          </div>
          <p className="mt-1 font-mono text-xs font-semibold text-navy-900">
            {registration.registration_number}
            {registration.registration_year ? ` · Year: ${registration.registration_year}` : ""}
          </p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
            {registration.issuing_authority && (
              <span>
                <strong>Authority:</strong> {registration.issuing_authority}
              </span>
            )}
            {(registration.valid_from || registration.valid_until) && (
              <span>
                <strong>Validity:</strong> {registration.valid_from || "—"} to{" "}
                {registration.valid_until || "Present"}
              </span>
            )}
            {registration.verified_at && (
              <span>
                <strong>Verified:</strong> {formatIstDateTime(registration.verified_at, true)}
              </span>
            )}
          </div>
          {registration.additional_information && (
            <p className="mt-1.5 text-slate-700">{registration.additional_information}</p>
          )}
        </div>

        {registration.supporting_document_path && (
          <a
            href={`/api/profiles/${profileId}/registrations/document?path=${encodeURIComponent(
              registration.supporting_document_path
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-slate-100"
          >
            <FileLock2 className="h-3.5 w-3.5 text-royal-600" />
            {registration.supporting_document_name || "View Private Document"}
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {feedback && (
        <p className="rounded border border-royal-200 bg-royal-50 px-2.5 py-1 text-[11px] font-medium text-royal-800">
          {feedback}
        </p>
      )}

      {isAdmin && (
        <div className="space-y-2 border-t border-slate-200/80 pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-[11px]">Verification Notes (Internal &amp; Editor View)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes visible on contributor registration card..."
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Correction Request Note (Optional)</Label>
              <Input
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                placeholder="Adds correction note if Rejected or More Info Needed..."
                className="h-8 bg-white text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="royal"
              disabled={Boolean(loadingDecision)}
              onClick={() => void submitDecision("verified")}
            >
              {loadingDecision === "verified" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BadgeCheck className="h-3.5 w-3.5" />
              )}
              Mark Verified
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={Boolean(loadingDecision)}
              onClick={() => void submitDecision("more_info_required")}
            >
              {loadingDecision === "more_info_required" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
              )}
              Request Correction
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={Boolean(loadingDecision)}
              onClick={() => void submitDecision("pending")}
            >
              {loadingDecision === "pending" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-slate-600" />
              )}
              Set Pending
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={Boolean(loadingDecision)}
              onClick={() => void submitDecision("rejected")}
            >
              {loadingDecision === "rejected" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              Reject
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminBrandRegistrationsReview({
  profileId,
  registrations,
  isAdmin,
}: {
  profileId: string;
  registrations: BrandRegistrationRecord[];
  isAdmin: boolean;
}) {
  return (
    <Card className="border-royal-200 bg-white">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-navy-900">
              <ShieldCheck className="h-4 w-4 text-royal-600" />
              Brand Business Registrations &amp; Certifications ({registrations.length})
            </CardTitle>
            <CardDescription>
              Inspect submitted statutory numbers and private documents. Only admin-verified entries display a Verified badge publicly.
            </CardDescription>
          </div>
          <Badge variant="royal">Section 8 Verification</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-4">
        {registrations.length === 0 ? (
          <p className="text-xs text-slate-500">
            No statutory business registrations or certifications submitted for this Brand profile yet.
          </p>
        ) : (
          registrations.map((reg) => (
            <RegistrationReviewRow
              key={reg.id}
              profileId={profileId}
              registration={reg}
              isAdmin={isAdmin}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
