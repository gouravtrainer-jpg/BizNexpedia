"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileLock2,
  Loader2,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BRAND_ADDITIONAL_REGISTRATION_OPTIONS,
  BRAND_MAIN_REGISTRATIONS,
  getAdditionalRegistrationOption,
  getRegistrationYearOptions,
  validateAndNormalizeBrandRegistrations,
  validateRegistrationDocumentFile,
  type BrandRegistrationInput,
} from "@/lib/profiles/brand-registrations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  BrandAdditionalRegistrationType,
  BrandMainRegistrationType,
  BrandRegistrationRecord,
  BrandRegistrationVerificationStatus,
} from "@/types/database";

export interface Section8MainSlotState {
  id?: string;
  registration_type: BrandMainRegistrationType;
  registration_number: string;
  registration_year: string;
  verification_status?: BrandRegistrationVerificationStatus;
  verification_notes?: string;
  verified_at?: string | null;
}

export interface Section8AdditionalEntryState {
  clientKey: string;
  id?: string;
  registration_type: BrandAdditionalRegistrationType;
  registration_name: string;
  registration_number: string;
  registration_year: string;
  issuing_authority: string;
  valid_from: string;
  valid_until: string;
  supporting_document_path: string;
  supporting_document_name: string;
  supporting_document_mime: string;
  supporting_document_size_bytes: number;
  pendingFile?: File | null;
  additional_information: string;
  verification_status?: BrandRegistrationVerificationStatus;
  verification_notes?: string;
  verified_at?: string | null;
}

export function buildInitialSection8State(
  records: BrandRegistrationRecord[] = []
): {
  mainSlots: Section8MainSlotState[];
  additionalEntries: Section8AdditionalEntryState[];
} {
  const mainMap = new Map<string, BrandRegistrationRecord>();
  const additionalList: Section8AdditionalEntryState[] = [];

  for (const row of records) {
    if (row.registration_group === "main") {
      mainMap.set(row.registration_type, row);
    } else {
      additionalList.push({
        clientKey: row.id,
        id: row.id,
        registration_type: row.registration_type as BrandAdditionalRegistrationType,
        registration_name: row.registration_name,
        registration_number: row.registration_number,
        registration_year: row.registration_year ? String(row.registration_year) : "",
        issuing_authority: row.issuing_authority ?? "",
        valid_from: row.valid_from ?? "",
        valid_until: row.valid_until ?? "",
        supporting_document_path: row.supporting_document_path ?? "",
        supporting_document_name: row.supporting_document_name ?? "",
        supporting_document_mime: row.supporting_document_mime ?? "",
        supporting_document_size_bytes: row.supporting_document_size_bytes ?? 0,
        pendingFile: null,
        additional_information: row.additional_information ?? "",
        verification_status: row.verification_status,
        verification_notes: row.verification_notes,
        verified_at: row.verified_at,
      });
    }
  }

  const mainSlots: Section8MainSlotState[] = BRAND_MAIN_REGISTRATIONS.map((def) => {
    const match = mainMap.get(def.type);
    return {
      id: match?.id,
      registration_type: def.type,
      registration_number: match?.registration_number ?? "",
      registration_year: match?.registration_year ? String(match.registration_year) : "",
      verification_status: match?.verification_status,
      verification_notes: match?.verification_notes,
      verified_at: match?.verified_at,
    };
  });

  return { mainSlots, additionalEntries: additionalList };
}

export function buildRegistrationsSyncPayload(
  mainSlots: Section8MainSlotState[],
  additionalEntries: Section8AdditionalEntryState[]
): BrandRegistrationInput[] {
  const items: BrandRegistrationInput[] = [];

  for (const slot of mainSlots) {
    const def = BRAND_MAIN_REGISTRATIONS.find((d) => d.type === slot.registration_type);
    items.push({
      ...(slot.id ? { id: slot.id } : {}),
      registration_group: "main",
      registration_type: slot.registration_type,
      registration_name: def?.label ?? slot.registration_type,
      registration_number: slot.registration_number,
      registration_year: slot.registration_year || null,
    });
  }

  for (const entry of additionalEntries) {
    items.push({
      ...(entry.id ? { id: entry.id } : {}),
      registration_group: "additional",
      registration_type: entry.registration_type,
      registration_name: entry.registration_name,
      registration_number: entry.registration_number,
      registration_year: entry.registration_year || null,
      issuing_authority: entry.issuing_authority,
      valid_from: entry.valid_from || null,
      valid_until: entry.valid_until || null,
      supporting_document_bucket: "verification-documents",
      supporting_document_path: entry.supporting_document_path,
      supporting_document_name: entry.supporting_document_name,
      supporting_document_mime: entry.supporting_document_mime,
      supporting_document_size_bytes: entry.supporting_document_size_bytes,
      additional_information: entry.additional_information,
    });
  }

  return items;
}

function VerificationStatusPill({ status }: { status?: BrandRegistrationVerificationStatus }) {
  if (!status) return null;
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
  return <Badge variant="neutral">Pending Review</Badge>;
}

interface BrandSection8RegistrationsProps {
  profileId: string | null;
  canEdit: boolean;
  mainSlots: Section8MainSlotState[];
  additionalEntries: Section8AdditionalEntryState[];
  onMainSlotsChange: (next: Section8MainSlotState[]) => void;
  onAdditionalEntriesChange: (next: Section8AdditionalEntryState[]) => void;
  onSaveIndependently: () => Promise<void>;
  onUploadDocument: (
    file: File
  ) => Promise<{
    storagePath: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
  }>;
  savingRegistrations?: boolean;
  fieldErrors?: Record<string, string>;
  sectionError?: string | null;
  sectionSuccess?: string | null;
  declarationAccepted?: boolean;
  onDeclarationChange?: (accepted: boolean) => void;
}

export function BrandSection8Registrations({
  profileId,
  canEdit,
  mainSlots,
  additionalEntries,
  onMainSlotsChange,
  onAdditionalEntriesChange,
  onSaveIndependently,
  onUploadDocument,
  savingRegistrations = false,
  fieldErrors = {},
  sectionError = null,
  sectionSuccess = null,
  declarationAccepted = false,
  onDeclarationChange,
}: BrandSection8RegistrationsProps) {
  const yearOptions = useMemo(() => getRegistrationYearOptions(), []);

  const [addingOpen, setAddingOpen] = useState(false);
  const [selectedAddType, setSelectedAddType] = useState<BrandAdditionalRegistrationType | "">("");
  const [draftEntry, setDraftEntry] = useState<Section8AdditionalEntryState | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [editingClientKey, setEditingClientKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const draftDocInputRef = useRef<HTMLInputElement | null>(null);

  function updateMainSlot(
    type: BrandMainRegistrationType,
    patch: Partial<Section8MainSlotState>
  ) {
    onMainSlotsChange(
      mainSlots.map((slot) =>
        slot.registration_type === type ? { ...slot, ...patch } : slot
      )
    );
  }

  function handleSelectAddType(nextType: string) {
    const typed = nextType as BrandAdditionalRegistrationType | "";
    setSelectedAddType(typed);
    setDraftError(null);
    if (!typed) {
      setDraftEntry(null);
      return;
    }

    const opt = getAdditionalRegistrationOption(typed);
    setDraftEntry({
      clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      registration_type: typed,
      registration_name: typed === "other" ? "" : opt.label,
      registration_number: "",
      registration_year: "",
      issuing_authority: opt.defaultAuthority,
      valid_from: "",
      valid_until: "",
      supporting_document_path: "",
      supporting_document_name: "",
      supporting_document_mime: "",
      supporting_document_size_bytes: 0,
      pendingFile: null,
      additional_information: "",
    });
  }

  async function handleDocumentPicked(
    file: File | undefined,
    target: "draft" | string
  ) {
    if (!file) return;
    setDraftError(null);

    const fileErr = validateRegistrationDocumentFile(file);
    if (fileErr) {
      setDraftError(fileErr);
      return;
    }

    if (!profileId) {
      if (target === "draft") {
        setDraftEntry((prev) =>
          prev
            ? {
                ...prev,
                pendingFile: file,
                supporting_document_name: file.name,
                supporting_document_mime: file.type,
                supporting_document_size_bytes: file.size,
              }
            : null
        );
      } else {
        onAdditionalEntriesChange(
          additionalEntries.map((item) =>
            item.clientKey === target
              ? {
                  ...item,
                  pendingFile: file,
                  supporting_document_name: file.name,
                  supporting_document_mime: file.type,
                  supporting_document_size_bytes: file.size,
                }
              : item
          )
        );
      }
      return;
    }

    setUploadingKey(target);
    try {
      const uploaded = await onUploadDocument(file);
      if (target === "draft") {
        setDraftEntry((prev) =>
          prev
            ? {
                ...prev,
                pendingFile: null,
                supporting_document_path: uploaded.storagePath,
                supporting_document_name: uploaded.fileName,
                supporting_document_mime: uploaded.mimeType,
                supporting_document_size_bytes: uploaded.fileSizeBytes,
              }
            : null
        );
      } else {
        onAdditionalEntriesChange(
          additionalEntries.map((item) =>
            item.clientKey === target
              ? {
                  ...item,
                  pendingFile: null,
                  supporting_document_path: uploaded.storagePath,
                  supporting_document_name: uploaded.fileName,
                  supporting_document_mime: uploaded.mimeType,
                  supporting_document_size_bytes: uploaded.fileSizeBytes,
                }
              : item
          )
        );
      }
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Document upload failed.");
    } finally {
      setUploadingKey(null);
    }
  }

  function handleCommitDraftEntry() {
    if (!draftEntry) return;
    setDraftError(null);

    const check = validateAndNormalizeBrandRegistrations({
      items: buildRegistrationsSyncPayload(mainSlots, [...additionalEntries, draftEntry]),
    });

    if (!check.ok) {
      setDraftError(check.errors[0] || "Please check registration fields.");
      return;
    }

    onAdditionalEntriesChange([...additionalEntries, draftEntry]);
    setDraftEntry(null);
    setSelectedAddType("");
    setAddingOpen(false);
  }

  function handleUpdateEntry(
    clientKey: string,
    patch: Partial<Section8AdditionalEntryState>
  ) {
    onAdditionalEntriesChange(
      additionalEntries.map((item) =>
        item.clientKey === clientKey ? { ...item, ...patch } : item
      )
    );
  }

  function handleRemoveEntry(clientKey: string) {
    onAdditionalEntriesChange(
      additionalEntries.filter((item) => item.clientKey !== clientKey)
    );
    if (editingClientKey === clientKey) setEditingClientKey(null);
    setConfirmDeleteKey(null);
  }

  return (
    <Card id="brand-sec-8">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-royal-600" />
              Section 8 — Business Registrations &amp; Certifications
            </CardTitle>
            <CardDescription className="mt-1">
              Add your official business registrations, government recognitions, statutory licences and industry certifications to establish business credibility and transparency.
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              type="button"
              variant="royal"
              size="sm"
              onClick={() => {
                setAddingOpen(true);
                setDraftError(null);
              }}
            >
              <Plus className="h-4 w-4" /> + Add Registration
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {sectionError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{sectionError}</span>
          </div>
        )}
        {sectionSuccess && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{sectionSuccess}</span>
          </div>
        )}

        {/* Four Fixed Main Registrations */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-navy-900">
              Primary Statutory &amp; Government Registrations (Optional)
            </h3>
            <p className="text-xs text-slate-500">
              Leave any registration blank if not applicable to your brand. Text, letters, hyphens, and slashes are supported.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {BRAND_MAIN_REGISTRATIONS.map((def, idx) => {
              const slot =
                mainSlots.find((s) => s.registration_type === def.type) ?? {
                  registration_type: def.type,
                  registration_number: "",
                  registration_year: "",
                };
              const numError = fieldErrors[`main:${def.type}:number`];
              const yearError = fieldErrors[`main:${def.type}:year`];

              return (
                <div
                  key={def.type}
                  className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {idx + 1}. Main Registration
                      </p>
                      <h4 className="text-sm font-semibold text-navy-900">{def.label}</h4>
                      <p className="text-[11px] text-slate-500">{def.hint}</p>
                    </div>
                    <VerificationStatusPill status={slot.verification_status} />
                  </div>

                  {slot.verification_notes && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      <strong>Reviewer Note:</strong> {slot.verification_notes}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor={`reg-main-num-${def.type}`} className="text-xs">
                        Registration Number
                      </Label>
                      <Input
                        id={`reg-main-num-${def.type}`}
                        type="text"
                        value={slot.registration_number}
                        onChange={(e) =>
                          updateMainSlot(def.type, { registration_number: e.target.value })
                        }
                        disabled={!canEdit}
                        placeholder={def.placeholder}
                        maxLength={120}
                      />
                      {numError && <p className="text-[11px] text-red-600">{numError}</p>}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor={`reg-main-year-${def.type}`} className="text-xs">
                        Registration Year
                      </Label>
                      <select
                        id={`reg-main-year-${def.type}`}
                        value={slot.registration_year}
                        onChange={(e) =>
                          updateMainSlot(def.type, { registration_year: e.target.value })
                        }
                        disabled={!canEdit}
                        className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option value="">Select Year</option>
                        {yearOptions.map((y) => (
                          <option key={y} value={String(y)}>
                            {y}
                          </option>
                        ))}
                      </select>
                      {yearError && <p className="text-[11px] text-red-600">{yearError}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* + Add Registration Modal / Inline Builder */}
        {canEdit && addingOpen && (
          <div className="space-y-4 rounded-xl border-2 border-royal-200 bg-royal-50/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">
                  Add Additional Registration or Certification
                </h3>
                <p className="text-xs text-slate-600">
                  Choose a registration type below to enter details and attach optional private verification proof.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAddingOpen(false);
                  setSelectedAddType("");
                  setDraftEntry(null);
                  setDraftError(null);
                }}
              >
                <X className="h-4 w-4" /> Close
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="add-registration-type-select" className="text-xs font-semibold">
                Select Registration / Certification Type
              </Label>
              <select
                id="add-registration-type-select"
                value={selectedAddType}
                onChange={(e) => handleSelectAddType(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
              >
                <option value="">-- Choose Registration or Certification --</option>
                {BRAND_ADDITIONAL_REGISTRATION_OPTIONS.map((opt) => (
                  <option key={opt.type} value={opt.type}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {draftEntry && (
              <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
                {draftError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {draftError}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-name" className="text-xs">
                      Registration / Certification Name *
                    </Label>
                    <Input
                      id="draft-reg-name"
                      type="text"
                      value={draftEntry.registration_name}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, registration_name: e.target.value } : null
                        )
                      }
                      placeholder={
                        draftEntry.registration_type === "other"
                          ? "Enter custom registration or licence name"
                          : "Registration Name"
                      }
                      maxLength={160}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-number" className="text-xs">
                      Registration / Certificate Number *
                    </Label>
                    <Input
                      id="draft-reg-number"
                      type="text"
                      value={draftEntry.registration_number}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, registration_number: e.target.value } : null
                        )
                      }
                      placeholder={
                        getAdditionalRegistrationOption(draftEntry.registration_type).placeholder
                      }
                      maxLength={120}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-year" className="text-xs">
                      Registration Year
                    </Label>
                    <select
                      id="draft-reg-year"
                      value={draftEntry.registration_year}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, registration_year: e.target.value } : null
                        )
                      }
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                    >
                      <option value="">Select Year</option>
                      {yearOptions.map((y) => (
                        <option key={y} value={String(y)}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-authority" className="text-xs">
                      Issuing Authority (Optional)
                    </Label>
                    <Input
                      id="draft-reg-authority"
                      type="text"
                      value={draftEntry.issuing_authority}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, issuing_authority: e.target.value } : null
                        )
                      }
                      placeholder="Issuing government authority or certifying body"
                      maxLength={180}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-valid-from" className="text-xs">
                      Valid From (Optional)
                    </Label>
                    <Input
                      id="draft-reg-valid-from"
                      type="date"
                      value={draftEntry.valid_from}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, valid_from: e.target.value } : null
                        )
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="draft-reg-valid-until" className="text-xs">
                      Valid Until / Expiry Date (Optional)
                    </Label>
                    <Input
                      id="draft-reg-valid-until"
                      type="date"
                      value={draftEntry.valid_until}
                      onChange={(e) =>
                        setDraftEntry((prev) =>
                          prev ? { ...prev, valid_until: e.target.value } : null
                        )
                      }
                    />
                  </div>
                </div>

                {/* Private Supporting Document Upload */}
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
                        <FileLock2 className="h-3.5 w-3.5 text-royal-600" />
                        Supporting Document Upload (Optional · Private Verification Only)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        PDF, JPG, JPEG, or PNG up to 10 MB. Stored privately — never visible on public profile.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={draftDocInputRef}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          void handleDocumentPicked(f, "draft");
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingKey === "draft"}
                        onClick={() => draftDocInputRef.current?.click()}
                      >
                        {uploadingKey === "draft" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        {draftEntry.supporting_document_name ? "Replace Document" : "Upload Document"}
                      </Button>
                    </div>
                  </div>

                  {draftEntry.supporting_document_name && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-navy-900">
                        <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                        {draftEntry.supporting_document_name}
                        {draftEntry.pendingFile && (
                          <Badge variant="neutral">Staged for draft save</Badge>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftEntry((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  pendingFile: null,
                                  supporting_document_path: "",
                                  supporting_document_name: "",
                                  supporting_document_mime: "",
                                  supporting_document_size_bytes: 0,
                                }
                              : null
                          )
                        }
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="draft-reg-notes" className="text-xs">
                    Additional Information (Optional)
                  </Label>
                  <Textarea
                    id="draft-reg-notes"
                    rows={2}
                    value={draftEntry.additional_information}
                    onChange={(e) =>
                      setDraftEntry((prev) =>
                        prev ? { ...prev, additional_information: e.target.value } : null
                      )
                    }
                    placeholder="Scope of certification, applicable products, jurisdiction, or notes..."
                    maxLength={1200}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDraftEntry(null);
                      setSelectedAddType("");
                      setDraftError(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="royal"
                    size="sm"
                    onClick={handleCommitDraftEntry}
                    disabled={uploadingKey === "draft"}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add to Registrations
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Saved / Staged Additional Registrations List */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-navy-900">
              Additional Registrations &amp; Industry Certifications ({additionalEntries.length})
            </h3>
            {canEdit && !addingOpen && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAddingOpen(true);
                  setDraftError(null);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> + Add Registration
              </Button>
            )}
          </div>

          {additionalEntries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
              No additional registrations or certifications added yet. Use{" "}
              <strong>+ Add Registration</strong> to include Trademark, FSSAI, ISO, CIN, IEC, BIS, GeM, or other licences.
            </div>
          ) : (
            <div className="space-y-3">
              {additionalEntries.map((entry, idx) => {
                const isCardEditing = canEdit && editingClientKey === entry.clientKey;
                const cardErrPrefix = `additional:${idx + mainSlots.length}`;
                const cardError =
                  fieldErrors[`${cardErrPrefix}:name`] ||
                  fieldErrors[`${cardErrPrefix}:number`] ||
                  fieldErrors[`${cardErrPrefix}:year`] ||
                  fieldErrors[`${cardErrPrefix}:valid_until`] ||
                  fieldErrors[`${cardErrPrefix}:document`];

                return (
                  <div
                    key={entry.clientKey}
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-navy-900">
                            {entry.registration_name ||
                              getAdditionalRegistrationOption(entry.registration_type).label}
                          </h4>
                          <VerificationStatusPill status={entry.verification_status} />
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-slate-700">
                          {entry.registration_number}
                          {entry.registration_year ? ` · ${entry.registration_year}` : ""}
                        </p>
                        {entry.issuing_authority && (
                          <p className="text-xs text-slate-500">
                            Issued by {entry.issuing_authority}
                          </p>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setEditingClientKey(isCardEditing ? null : entry.clientKey)
                            }
                          >
                            {isCardEditing ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> Done
                              </>
                            ) : (
                              <>
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </>
                            )}
                          </Button>

                          {confirmDeleteKey === entry.clientKey ? (
                            <div className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1">
                              <span className="text-[11px] font-medium text-red-700">
                                Remove?
                              </span>
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => handleRemoveEntry(entry.clientKey)}
                              >
                                Confirm
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => setConfirmDeleteKey(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${entry.registration_name}`}
                              onClick={() => setConfirmDeleteKey(entry.clientKey)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {cardError && (
                      <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                        {cardError}
                      </div>
                    )}

                    {entry.verification_notes && (
                      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                        <strong>Admin Verification Note:</strong> {entry.verification_notes}
                      </div>
                    )}

                    {!isCardEditing ? (
                      <div className="space-y-1.5 text-xs text-slate-600">
                        {(entry.valid_from || entry.valid_until) && (
                          <p>
                            Validity:{" "}
                            <strong>
                              {entry.valid_from || "—"} to {entry.valid_until || "Present"}
                            </strong>
                          </p>
                        )}
                        {entry.additional_information && (
                          <p className="text-slate-600">{entry.additional_information}</p>
                        )}
                        {entry.supporting_document_name && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-navy-900">
                              <FileLock2 className="h-3 w-3 text-royal-600" />
                              {entry.supporting_document_name} (Private)
                            </span>
                            {profileId && entry.supporting_document_path && (
                              <a
                                href={`/api/profiles/${profileId}/registrations/document?path=${encodeURIComponent(
                                  entry.supporting_document_path
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-royal-700 hover:underline"
                              >
                                View Private Document <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3 border-t border-slate-100 pt-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Registration Name *</Label>
                            <Input
                              type="text"
                              value={entry.registration_name}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, {
                                  registration_name: e.target.value,
                                })
                              }
                              maxLength={160}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Registration Number *</Label>
                            <Input
                              type="text"
                              value={entry.registration_number}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, {
                                  registration_number: e.target.value,
                                })
                              }
                              maxLength={120}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Registration Year</Label>
                            <select
                              value={entry.registration_year}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, {
                                  registration_year: e.target.value,
                                })
                              }
                              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-500"
                            >
                              <option value="">Select Year</option>
                              {yearOptions.map((y) => (
                                <option key={y} value={String(y)}>
                                  {y}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Issuing Authority</Label>
                            <Input
                              type="text"
                              value={entry.issuing_authority}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, {
                                  issuing_authority: e.target.value,
                                })
                              }
                              maxLength={180}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Valid From</Label>
                            <Input
                              type="date"
                              value={entry.valid_from}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, { valid_from: e.target.value })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Valid Until / Expiry Date</Label>
                            <Input
                              type="date"
                              value={entry.valid_until}
                              onChange={(e) =>
                                handleUpdateEntry(entry.clientKey, {
                                  valid_until: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>

                        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-medium text-navy-900">
                              <FileLock2 className="h-3.5 w-3.5 text-royal-600" />
                              {entry.supporting_document_name || "No supporting document attached"}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="cursor-pointer">
                                <input
                                  type="file"
                                  accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = "";
                                    void handleDocumentPicked(f, entry.clientKey);
                                  }}
                                />
                                <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-900 hover:bg-slate-50">
                                  {uploadingKey === entry.clientKey ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Upload className="h-3.5 w-3.5" />
                                  )}
                                  {entry.supporting_document_name ? "Replace" : "Upload PDF/Image"}
                                </span>
                              </label>
                              {entry.supporting_document_name && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    handleUpdateEntry(entry.clientKey, {
                                      pendingFile: null,
                                      supporting_document_path: "",
                                      supporting_document_name: "",
                                      supporting_document_mime: "",
                                      supporting_document_size_bytes: 0,
                                    })
                                  }
                                >
                                  Remove File
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Additional Information</Label>
                          <Textarea
                            rows={2}
                            value={entry.additional_information}
                            onChange={(e) =>
                              handleUpdateEntry(entry.clientKey, {
                                additional_information: e.target.value,
                              })
                            }
                            maxLength={1200}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Independent Save Registrations Control */}
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs text-slate-600">
              Registrations save automatically with your Brand draft and can also be saved independently here.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingRegistrations || Boolean(uploadingKey)}
              onClick={() => void onSaveIndependently()}
            >
              {savingRegistrations ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Registrations
            </Button>
          </div>
        )}

        {/* Submission Declaration */}
        {onDeclarationChange && (
          <div className="rounded-lg border border-royal-200 bg-royal-50/60 p-4">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-navy-900">
              <input
                type="checkbox"
                checked={declarationAccepted}
                onChange={(e) => onDeclarationChange(e.target.checked)}
                disabled={!canEdit}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
              />
              <span>
                I confirm that the brand details, media, and official references provided are accurate to the best of my knowledge and agree to the BizNexPedia{" "}
                <Link href="/terms" className="font-medium text-royal-700 underline">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="font-medium text-royal-700 underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
