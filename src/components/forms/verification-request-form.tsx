"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Loader2, ShieldCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface UploadedDoc {
  documentType: string;
  storagePath: string;
  fileName: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  fileSizeBytes: number;
}

export function VerificationRequestForm({
  profiles,
}: {
  profiles: Array<{ id: string; display_name: string; biznex_id: string }>;
}) {
  const router = useRouter();
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [regNumber, setRegNumber] = useState("");
  const [statement, setStatement] = useState("");
  const [docType, setDocType] = useState("Registration Certificate / Official ID");
  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleFileUpload(file: File | undefined) {
    if (!file || !profileId) return;
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("purpose", "verification");
      fd.append("profileId", profileId);

      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Document upload failed");
        return;
      }

      setDocs((prev) => [
        ...prev,
        {
          documentType: docType,
          storagePath: data.storagePath,
          fileName: data.fileName,
          mimeType: data.mimeType,
          fileSizeBytes: data.fileSizeBytes,
        },
      ]);
    } catch {
      setError("Network error uploading verification document.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          officialRegistrationNumber: regNumber,
          applicantStatement: statement,
          documents: docs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit verification request.");
        return;
      }
      setSuccess(true);
      setDocs([]);
      setStatement("");
      setRegNumber("");
      router.refresh();
    } catch {
      setError("Network error submitting verification request.");
    } finally {
      setSubmitting(false);
    }
  }

  if (profiles.length === 0) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-slate-600">
          Create a profile first before applying for optional independent verification.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <ShieldCheck className="h-5 w-5 text-gold-600" />
          Apply for Independent Verification
        </CardTitle>
        <CardDescription>
          Documents are stored in a private encrypted bucket accessible only to authorized administrators — never shown publicly.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {success && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Verification request submitted for confidential review.
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="verProfile">Select Profile</Label>
              <select
                id="verProfile"
                value={profileId}
                onChange={(e) => setProfileId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name} ({p.biznex_id})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="regNum">Official Registration / Reference ID (Private)</Label>
              <Input
                id="regNum"
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                placeholder="e.g., CIN, GSTIN, Trust Reg No., University Code"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="statement">Verification Statement *</Label>
            <Textarea
              id="statement"
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="Explain the supporting evidence proving identity, ownership, or institutional authority..."
            />
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Document Label</Label>
                <Input
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  placeholder="e.g., Certificate of Incorporation"
                />
              </div>
              <div className="flex items-end">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-navy-800 hover:bg-slate-100">
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  Upload Private PDF / Image (Max 10 MB)
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>

            {docs.length > 0 && (
              <ul className="space-y-1.5 text-xs">
                {docs.map((d, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2"
                  >
                    <FileText className="h-4 w-4 text-royal-600" />
                    <span className="font-medium">{d.fileName}</span>
                    <span className="text-slate-500">({d.documentType})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Button type="submit" variant="royal" disabled={submitting || uploading}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Submit Verification Application
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
