"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import type {
  ArticleAuthorRecord,
  ArticleCategory,
  ArticleMonetizationConfig,
  ArticleTag,
} from "@/types/database";

export function ArticleTaxonomyManager({
  categories,
  tags,
  authors,
  initialConfig,
  initialMonetization,
}: {
  categories: ArticleCategory[];
  tags: ArticleTag[];
  authors: ArticleAuthorRecord[];
  initialConfig: {
    allow_approved_authors: boolean;
    comment_moderation_mode: "immediate" | "pre_moderated";
    review_moderation_mode: "immediate" | "pre_moderated";
  };
  initialMonetization: ArticleMonetizationConfig;
}) {
  const router = useRouter();
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catParentId, setCatParentId] = useState("");
  const [tagName, setTagName] = useState("");
  const [authorEmail, setAuthorEmail] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorCreds, setAuthorCreds] = useState("");

  const [allowAuthors, setAllowAuthors] = useState(initialConfig.allow_approved_authors);
  const [commentMode, setCommentMode] = useState<"immediate" | "pre_moderated">(
    initialConfig.comment_moderation_mode
  );
  const [reviewMode, setReviewMode] = useState<"immediate" | "pre_moderated">(
    initialConfig.review_moderation_mode
  );

  const [planEnabled, setPlanEnabled] = useState(initialMonetization.author_plan_enabled);
  const [requirePaidUploads, setRequirePaidUploads] = useState(
    initialMonetization.require_paid_for_author_uploads
  );
  const [amountRupees, setAmountRupees] = useState(
    Math.round(initialMonetization.author_plan_amount_paise / 100)
  );
  const [validityDays, setValidityDays] = useState(
    initialMonetization.author_plan_validity_days
  );
  const [graceDays, setGraceDays] = useState(initialMonetization.grace_period_days);
  const [maxImgs, setMaxImgs] = useState(initialMonetization.max_images_per_article);
  const [maxSizeMb, setMaxSizeMb] = useState(
    Math.round(initialMonetization.max_image_size_bytes / (1024 * 1024))
  );
  const [quotaMb, setQuotaMb] = useState(
    Math.round(initialMonetization.max_author_storage_bytes / (1024 * 1024))
  );

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function postTaxonomy(payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/admin/articles/taxonomy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Request failed.");
        return;
      }
      setMsg(successText);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteItem(kind: "category" | "tag", id: string) {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/articles/taxonomy?kind=${kind}&id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {err && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}

      {/* Policy Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Publishing & Discussion Moderation Policy</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <label className="flex items-center gap-2 text-sm text-navy-900">
            <input
              type="checkbox"
              checked={allowAuthors}
              onChange={(e) => setAllowAuthors(e.target.checked)}
            />
            Allow Approved External Authors
          </label>
          <div className="space-y-1">
            <Label className="text-xs">Comment Policy</Label>
            <select
              value={commentMode}
              onChange={(e) => setCommentMode(e.target.value as "immediate" | "pre_moderated")}
              className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="immediate">Immediate (Post-Moderated)</option>
              <option value="pre_moderated">Pre-Moderated (Pending First)</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Written Review Policy</Label>
            <select
              value={reviewMode}
              onChange={(e) => setReviewMode(e.target.value as "immediate" | "pre_moderated")}
              className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="immediate">Immediate (Post-Moderated)</option>
              <option value="pre_moderated">Pre-Moderated (Pending First)</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <Button
              size="sm"
              variant="royal"
              disabled={busy}
              onClick={() =>
                void postTaxonomy(
                  {
                    kind: "update_config",
                    allowApprovedAuthors: allowAuthors,
                    commentModerationMode: commentMode,
                    reviewModerationMode: reviewMode,
                  },
                  "Article moderation policy updated."
                )
              }
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Policy Settings
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Author Monetization & Upload Quota Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Author Media Subscription & Photo Upload Limits</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-4">
          <label className="flex items-center gap-2 text-xs font-medium text-navy-900 sm:col-span-2">
            <input
              type="checkbox"
              checked={planEnabled}
              onChange={(e) => setPlanEnabled(e.target.checked)}
            />
            Enable Author Media Annual Subscription Plan
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-navy-900 sm:col-span-2">
            <input
              type="checkbox"
              checked={requirePaidUploads}
              onChange={(e) => setRequirePaidUploads(e.target.checked)}
            />
            Require Active Paid Subscription for Author Photo Uploads
          </label>
          <div className="space-y-1">
            <Label className="text-xs">Plan Price (INR)</Label>
            <Input type="number" min={0} value={amountRupees} onChange={(e) => setAmountRupees(Number(e.target.value) || 0)} className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Validity (Days)</Label>
            <Input type="number" min={1} value={validityDays} onChange={(e) => setValidityDays(Number(e.target.value) || 365)} className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Grace Period (Days)</Label>
            <Input type="number" min={0} value={graceDays} onChange={(e) => setGraceDays(Number(e.target.value) || 0)} className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Max Images / Article</Label>
            <Input type="number" min={1} max={50} value={maxImgs} onChange={(e) => setMaxImgs(Number(e.target.value) || 10)} className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Max Image Size (MB)</Label>
            <Input type="number" min={1} max={20} value={maxSizeMb} onChange={(e) => setMaxSizeMb(Number(e.target.value) || 5)} className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Author Storage Quota (MB)</Label>
            <Input type="number" min={10} max={10240} value={quotaMb} onChange={(e) => setQuotaMb(Number(e.target.value) || 500)} className="h-9 text-xs" />
          </div>
          <div className="flex items-end sm:col-span-2">
            <Button
              size="sm"
              variant="royal"
              disabled={busy}
              onClick={() =>
                void postTaxonomy(
                  {
                    kind: "update_monetization",
                    authorPlanEnabled: planEnabled,
                    authorPlanAmountPaise: Math.max(0, Math.round(amountRupees * 100)),
                    authorPlanValidityDays: validityDays,
                    gracePeriodDays: graceDays,
                    maxImagesPerArticle: maxImgs,
                    maxImageSizeBytes: maxSizeMb * 1024 * 1024,
                    maxAuthorStorageBytes: quotaMb * 1024 * 1024,
                    requirePaidForAuthorUploads: requirePaidUploads,
                  },
                  "Author monetization and media limits saved."
                )
              }
            >
              Save Monetization & Quota Settings
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Categories */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Article Categories & Subcategories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Input placeholder="Category / Subcategory Name" value={catName} onChange={(e) => setCatName(e.target.value)} />
              <Input placeholder="Short Description" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
              <select
                value={catParentId}
                onChange={(e) => setCatParentId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Top-Level Category</option>
                {categories
                  .filter((c) => !c.parent_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Subcategory under: {c.name}
                    </option>
                  ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || catName.trim().length < 2}
                onClick={async () => {
                  await postTaxonomy(
                    {
                      kind: "create_category",
                      name: catName,
                      description: catDesc,
                      parentId: catParentId || null,
                    },
                    "Category created."
                  );
                  setCatName("");
                  setCatDesc("");
                  setCatParentId("");
                }}
              >
                <Plus className="h-4 w-4" /> Add Category
              </Button>
            </div>
            <div className="divide-y divide-slate-100">
              {categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <p className="font-medium text-navy-900">{c.name}</p>
                    <p className="text-xs text-slate-500">/{c.slug}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => void deleteItem("category", c.id)}>
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Tags */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Topic Tags</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input placeholder="New Tag Name" value={tagName} onChange={(e) => setTagName(e.target.value)} />
              <Button
                size="sm"
                variant="outline"
                disabled={busy || tagName.trim().length < 2}
                onClick={async () => {
                  await postTaxonomy({ kind: "create_tag", name: tagName }, "Tag added.");
                  setTagName("");
                }}
              >
                Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => (
                <span key={t.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs">
                  #{t.name}
                  <button type="button" onClick={() => void deleteItem("tag", t.id)} className="ml-1 text-red-500">
                    ×
                  </button>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Approved External Authors */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Approved Article Authors</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-4">
            <Input placeholder="User Email *" value={authorEmail} onChange={(e) => setAuthorEmail(e.target.value)} />
            <Input placeholder="Display Name *" value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            <Input placeholder="Credentials (e.g. Policy Fellow)" value={authorCreds} onChange={(e) => setAuthorCreds(e.target.value)} />
            <Button
              size="sm"
              variant="royal"
              disabled={busy || !authorEmail.trim() || !authorName.trim()}
              onClick={async () => {
                await postTaxonomy(
                  {
                    kind: "approve_author",
                    email: authorEmail,
                    displayName: authorName,
                    credentials: authorCreds,
                  },
                  "Approved author added."
                );
                setAuthorEmail("");
                setAuthorName("");
                setAuthorCreds("");
              }}
            >
              Approve Author
            </Button>
          </div>

          <div className="divide-y divide-slate-100">
            {authors.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <p className="font-medium text-navy-900">{a.display_name}</p>
                  <p className="text-xs text-slate-500">{a.credentials || "Approved External Author"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={a.is_approved_author ? "success" : "neutral"}>
                    {a.is_approved_author ? "Active Author" : "Revoked"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void postTaxonomy(
                        { kind: "toggle_author", authorId: a.id, isApproved: !a.is_approved_author },
                        "Author status updated."
                      )
                    }
                  >
                    {a.is_approved_author ? "Revoke" : "Re-Enable"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
