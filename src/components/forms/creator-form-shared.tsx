"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FilePlus2,
  Loader2,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import {
  getIndiaCitySeedOptions,
  getIndiaStatesAndUts,
  isIndiaCountry,
} from "@/lib/india/locations";
import { normalizeSlugSegment } from "@/lib/profiles/iac-wka-shared";
import type { ContributorProfileEditStatus } from "@/lib/profiles/edit-requests";
import { ProfileEditRequestControls } from "@/components/dashboard/profile-edit-request-controls";
import { SectionImagePicker } from "@/components/forms/section-image-picker";
import { EditorialStatusBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  Category,
  CorrectionNote,
  Profile,
  ProfileEditRequestRecord,
} from "@/types/database";

export interface AdditionalInfoDraftSection {
  localId: string;
  title: string;
  content: string;
  imageUrl: string;
  link: string;
}

export function getDescendingYearOptions(minYear = 1945): number[] {
  const current = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = current; y >= minYear; y -= 1) {
    years.push(y);
  }
  return years;
}

export function validateProfileImageFile(file: File): string | null {
  const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
  const maxBytes = 5 * 1024 * 1024;
  if (!allowedMimes.has(file.type)) {
    return `Unsupported file type (${file.type || "unknown"}). Please upload JPG, PNG, or WebP.`;
  }
  if (file.size <= 0) return "Selected image is empty.";
  if (file.size > maxBytes) return "Image size exceeds the 5 MB limit.";
  return null;
}

export async function parseFormApiResponse(res: Response): Promise<{
  ok: boolean;
  message: string;
  data: Record<string, unknown>;
}> {
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  const issues = Array.isArray(data.issues)
    ? (data.issues as string[]).filter((s) => typeof s === "string")
    : [];
  const message =
    (typeof data.error === "string" && data.error) ||
    issues[0] ||
    (res.ok ? "" : `Request failed (${res.status}).`);
  return { ok: res.ok, message, data };
}

export function useLocationCityOptions(params: {
  country: string;
  state: string;
  cityQuery: string;
}) {
  const isIndiaLocation = isIndiaCountry(params.country);
  const stateOptions = useMemo(() => getIndiaStatesAndUts().map((s) => s.name), []);
  const seedOptions = useMemo(
    () => (isIndiaLocation ? getIndiaCitySeedOptions(params.state, "") : []),
    [isIndiaLocation, params.state]
  );

  const [fetchedCities, setFetchedCities] = useState<string[]>([]);
  const [queriedCities, setQueriedCities] = useState<string[]>([]);
  const [citiesLoading, setCitiesLoading] = useState(false);

  useEffect(() => {
    if (!isIndiaLocation || !params.state.trim()) {
      setFetchedCities([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCitiesLoading(true);
      try {
        const qs = new URLSearchParams({
          type: "cities",
          country: params.country || "India",
          state: params.state.trim(),
          limit: "400",
        });
        const res = await fetch(`/api/locations?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as { items?: string[] };
        if (!controller.signal.aborted && Array.isArray(json.items)) {
          setFetchedCities(json.items);
        }
      } catch {
        // Seed options remain available
      } finally {
        if (!controller.signal.aborted) setCitiesLoading(false);
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isIndiaLocation, params.country, params.state]);

  useEffect(() => {
    const clean = params.cityQuery.trim();
    if (!isIndiaLocation || !params.state.trim() || clean.length < 2) {
      setQueriedCities([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          type: "cities",
          country: params.country || "India",
          state: params.state.trim(),
          q: clean,
          limit: "150",
        });
        const res = await fetch(`/api/locations?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as { items?: string[] };
        if (!controller.signal.aborted && Array.isArray(json.items)) {
          setQueriedCities(json.items);
        }
      } catch {
        // Non-fatal
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isIndiaLocation, params.cityQuery, params.country, params.state]);

  const cityOptions = useMemo(() => {
    if (!isIndiaLocation) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of [...seedOptions, ...fetchedCities, ...queriedCities]) {
      const clean = item.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      list.push(clean);
    }
    return list;
  }, [fetchedCities, isIndiaLocation, queriedCities, seedOptions]);

  return { isIndiaLocation, stateOptions, cityOptions, citiesLoading };
}

export function CreatorFormHeader(props: {
  title: string;
  subtitle: string;
  categories: Category[];
  selectedCategoryId: string;
  isEditing: boolean;
  initialProfile?: Profile | null;
  profileId: string | null;
  canEdit: boolean;
  saving: boolean;
  submitting: boolean;
  previewing: boolean;
  autosaveLabel?: string;
  categoryPendingMigration?: boolean;
  editStatus?: ContributorProfileEditStatus | null;
  latestEditRequest?: ProfileEditRequestRecord | null;
  editRequestHistory?: ProfileEditRequestRecord[];
  correctionNotes?: CorrectionNote[];
  onSelectCategoryId: (id: string) => void;
  onSaveDraft: () => void;
  onPreview: () => void;
  onSubmitForReview: () => void;
  sectionLinks: ReadonlyArray<{ id: string; label: string }>;
}) {
  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-2xl font-bold text-navy-900">
                {props.title}
              </h1>
              {props.initialProfile && (
                <>
                  <Badge variant="outline">{props.initialProfile.biznex_id}</Badge>
                  <EditorialStatusBadge status={props.initialProfile.editorial_status} />
                </>
              )}
              {props.autosaveLabel && (
                <Badge variant="neutral" className="text-[11px]">
                  {props.autosaveLabel}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">{props.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!props.isEditing && (
              <div className="flex items-center gap-2">
                <Label htmlFor="creatorCategorySwitcher" className="text-xs font-medium text-slate-600">
                  Category:
                </Label>
                <select
                  id="creatorCategorySwitcher"
                  value={props.selectedCategoryId}
                  onChange={(e) => props.onSelectCategoryId(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 focus:border-royal-500 focus:outline-none"
                >
                  {props.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id_prefix} – {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!props.canEdit || props.saving || props.previewing}
              onClick={props.onPreview}
            >
              {props.previewing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
              Preview
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!props.canEdit || props.saving || props.submitting}
              onClick={props.onSaveDraft}
            >
              {props.saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Draft
            </Button>

            <Button
              type="button"
              variant="royal"
              size="sm"
              disabled={!props.canEdit || props.submitting || props.saving}
              onClick={props.onSubmitForReview}
            >
              {props.submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Submit for Review
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {props.sectionLinks.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-navy-800 hover:text-white"
            >
              {sec.label}
            </a>
          ))}
        </div>
      </div>

      {props.categoryPendingMigration && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            Database migration <code className="font-mono">202612300001_iac_wka_profile_modules.sql</code>{" "}
            is pending on this environment. Apply it in Supabase before saving drafts for this category.
          </div>
        </div>
      )}

      {props.initialProfile && (
        <ProfileEditRequestControls
          profileId={props.initialProfile.id}
          displayName={props.initialProfile.display_name}
          biznexId={props.initialProfile.biznex_id}
          editorialStatus={props.initialProfile.editorial_status}
          latestRequest={props.latestEditRequest ?? null}
          requestHistory={props.editRequestHistory ?? []}
        />
      )}

      {props.correctionNotes && props.correctionNotes.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/70">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4" />
              Editorial Correction Notes ({props.correctionNotes.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-amber-900">
            {props.correctionNotes.map((n) => (
              <div key={n.id} className="rounded-md border border-amber-200 bg-white px-3 py-2">
                {n.field_key && (
                  <span className="mr-1.5 font-mono font-semibold text-amber-800">
                    [{n.field_key}]
                  </span>
                )}
                {n.note}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}

export function AdditionalInfoSectionsCard(props: {
  id: string;
  sectionNumber: number;
  sections: AdditionalInfoDraftSection[];
  canEdit: boolean;
  onChange: (next: AdditionalInfoDraftSection[]) => void;
  onEnsureProfileId: () => Promise<string | null>;
}) {
  function addSection() {
    props.onChange([
      ...props.sections,
      {
        localId: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: "",
        content: "",
        imageUrl: "",
        link: "",
      },
    ]);
  }

  function updateSection(idx: number, patch: Partial<AdditionalInfoDraftSection>) {
    props.onChange(
      props.sections.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  }

  function removeSection(idx: number) {
    props.onChange(props.sections.filter((_, i) => i !== idx));
  }

  return (
    <Card id={props.id} className="scroll-mt-24 border-slate-200 bg-white">
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
            <FilePlus2 className="h-4 w-4 text-royal-600" />
            Section {props.sectionNumber} – Additional Information (Repeatable)
          </CardTitle>
          <CardDescription>
            Add optional custom encyclopedia sections with supporting image and reference link.
          </CardDescription>
        </div>
        {props.canEdit && (
          <Button type="button" variant="outline" size="sm" onClick={addSection}>
            <Plus className="h-4 w-4" />
            Add More
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {props.sections.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No additional sections added yet. Click <strong>Add More</strong> to create one.
          </p>
        ) : (
          props.sections.map((sec, idx) => (
            <div
              key={sec.localId}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-navy-800">
                  Additional Section #{idx + 1}
                </span>
                {props.canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removeSection(idx)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    Delete
                  </Button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Section Title <span className="text-red-500">*</span>
                </Label>
                <Input
                  disabled={!props.canEdit}
                  value={sec.title}
                  onChange={(e) => updateSection(idx, { title: e.target.value })}
                  placeholder="e.g., Philanthropy, Training Philosophy, Upcoming Projects"
                  className="bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Description <span className="text-red-500">*</span>
                </Label>
                <Textarea
                  rows={3}
                  disabled={!props.canEdit}
                  value={sec.content}
                  onChange={(e) => updateSection(idx, { content: e.target.value })}
                  placeholder="Write detailed factual information for this section..."
                  className="bg-white"
                />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <SectionImagePicker
                  label="Supporting Image"
                  value={sec.imageUrl}
                  disabled={!props.canEdit}
                  onChange={(nextUrl) => updateSection(idx, { imageUrl: nextUrl })}
                  onEnsureProfileId={props.onEnsureProfileId}
                />
                <div className="space-y-1.5">
                  <Label className="text-xs">Reference Link (Optional)</Label>
                  <Input
                    disabled={!props.canEdit}
                    value={sec.link}
                    onChange={(e) => updateSection(idx, { link: e.target.value })}
                    placeholder="https://..."
                    className="bg-white text-xs"
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function CreatorSeoSubmissionCard(props: {
  id: string;
  sectionNumber: number;
  seoTitle: string;
  seoDescription: string;
  keywordsText: string;
  slug: string;
  slugEdited: boolean;
  displayName: string;
  declarationAccepted: boolean;
  declarationText: string;
  canEdit: boolean;
  saving: boolean;
  submitting: boolean;
  profileId: string | null;
  onChangeSeoTitle: (v: string) => void;
  onChangeSeoDescription: (v: string) => void;
  onChangeKeywordsText: (v: string) => void;
  onChangeSlug: (v: string, markEdited: boolean) => void;
  onToggleDeclaration: (v: boolean) => void;
  onSaveDraft: () => void;
  onSubmitForReview: () => void;
}) {
  const effectivePreviewSlug =
    normalizeSlugSegment(props.slug) || normalizeSlugSegment(props.displayName) || "your-profile-slug";

  return (
    <Card id={props.id} className="scroll-mt-24 border-slate-200 bg-white">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-bold text-navy-900">
          <CheckCircle2 className="h-4 w-4 text-royal-600" />
          Section {props.sectionNumber} – SEO &amp; Submission
        </CardTitle>
        <CardDescription>
          Configure search engine metadata, public URL slug, and final accuracy declaration.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="creatorSeoTitle">Meta Title (Optional)</Label>
            <Input
              id="creatorSeoTitle"
              disabled={!props.canEdit}
              value={props.seoTitle}
              maxLength={120}
              onChange={(e) => props.onChangeSeoTitle(e.target.value)}
              placeholder="Custom search engine title"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="creatorSlug">
              Profile URL Slug <span className="text-red-500">*</span>
            </Label>
            <Input
              id="creatorSlug"
              disabled={!props.canEdit}
              value={props.slug}
              maxLength={120}
              onChange={(e) =>
                props.onChangeSlug(normalizeSlugSegment(e.target.value), true)
              }
              placeholder="e.g., arjun-mehta-singer"
              className="font-mono text-xs"
            />
            <p className="text-[11px] text-slate-500">
              Preview URL:{" "}
              <span className="font-mono text-royal-700">
                https://biznexpedia.com/profiles/{effectivePreviewSlug}
              </span>
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="creatorSeoDesc">Meta Description (Optional)</Label>
          <Textarea
            id="creatorSeoDesc"
            rows={2}
            disabled={!props.canEdit}
            value={props.seoDescription}
            maxLength={240}
            onChange={(e) => props.onChangeSeoDescription(e.target.value)}
            placeholder="Concise summary for search engines (up to 240 characters)"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="creatorKeywords">Keywords (Optional, comma-separated)</Label>
          <Input
            id="creatorKeywords"
            disabled={!props.canEdit}
            value={props.keywordsText}
            onChange={(e) => props.onChangeKeywordsText(e.target.value)}
            placeholder="e.g., classical musician, National Award, Mumbai"
          />
        </div>

        <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
          <input
            type="checkbox"
            disabled={!props.canEdit}
            checked={props.declarationAccepted}
            onChange={(e) => props.onToggleDeclaration(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-500"
          />
          <span>
            <strong className="text-navy-900">
              Information Accuracy Declaration <span className="text-red-500">*</span>:
            </strong>{" "}
            {props.declarationText}
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <Link href="/dashboard/profiles" className="text-xs font-medium text-slate-600 hover:underline">
            Cancel &amp; return to My Profiles
          </Link>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!props.canEdit || props.saving || props.submitting}
              onClick={props.onSaveDraft}
            >
              {props.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Draft
            </Button>
            <Button
              type="button"
              variant="royal"
              disabled={!props.canEdit || props.submitting || props.saving}
              onClick={props.onSubmitForReview}
            >
              {props.submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Submit Profile for Review
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
