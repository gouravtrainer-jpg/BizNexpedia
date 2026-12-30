"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, Power, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfileSubcategoryRecord } from "@/types/database";

interface CategoryMeta {
  id: string;
  slug: string;
  name: string;
  id_prefix: string;
}

export function AdminSubcategoryManager({
  categories,
  initialItems,
}: {
  categories: CategoryMeta[];
  initialItems: ProfileSubcategoryRecord[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<ProfileSubcategoryRecord[]>(initialItems);
  const [newCategorySlug, setNewCategorySlug] = useState<"iac" | "wka">("iac");
  const [newLabel, setNewLabel] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  async function callApi(payload: Record<string, unknown>) {
    setErr(null);
    setMsg(null);
    const res = await fetch("/api/admin/subcategories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || "Action failed");
    }
    return json as { item?: ProfileSubcategoryRecord };
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setCreating(true);
    try {
      const json = await callApi({
        action: "create",
        categorySlug: newCategorySlug,
        label: newLabel.trim(),
      });
      if (json.item) {
        setItems((prev) => {
          const exists = prev.some((x) => x.id === json.item!.id);
          return exists
            ? prev.map((x) => (x.id === json.item!.id ? json.item! : x))
            : [...prev, json.item!];
        });
      }
      setNewLabel("");
      setMsg("Category option added and activated.");
      router.refresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to add option");
    } finally {
      setCreating(false);
    }
  }

  async function handleAction(
    id: string,
    payload: Record<string, unknown>,
    successText: string
  ) {
    setBusyId(id);
    try {
      const json = await callApi({ id, ...payload });
      if (json.item) {
        setItems((prev) => prev.map((x) => (x.id === id ? json.item! : x)));
      }
      setMsg(successText);
      router.refresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  const pendingItems = items.filter((i) => i.status === "pending");

  return (
    <div className="space-y-6">
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {msg}
        </div>
      )}

      {/* Pending Custom Category Requests */}
      <Card className="border-amber-200 bg-white">
        <CardHeader>
          <CardTitle className="text-base text-navy-900">
            Pending Custom Category Requests ({pendingItems.length})
          </CardTitle>
          <CardDescription>
            Submitted when contributors select &ldquo;Other&rdquo; and specify a category on IAC or WKA profiles. Unapproved custom categories never become publicly selectable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {pendingItems.length === 0 ? (
            <p className="text-xs text-slate-500">No pending custom category requests.</p>
          ) : (
            pendingItems.map((item) => {
              const cat = categoryById.get(item.category_id);
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs"
                >
                  <div>
                    <Badge variant="gold" className="mr-2">
                      {cat?.id_prefix || "CAT"}
                    </Badge>
                    <strong className="text-sm text-navy-900">{item.label}</strong>
                    {item.requested_profile_id && (
                      <span className="ml-2 text-slate-500">
                        Profile ID: <span className="font-mono">{item.requested_profile_id}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="royal"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void handleAction(
                          item.id,
                          { action: "approve_request" },
                          `Approved "${item.label}" and added to active options.`
                        )
                      }
                    >
                      {busyId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Approve &amp; Activate
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void handleAction(
                          item.id,
                          { action: "reject_request" },
                          `Declined custom category "${item.label}".`
                        )
                      }
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Add New Active Category Option */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base text-navy-900">
            Add Category Option (IAC / WKA)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Parent Module</Label>
              <select
                value={newCategorySlug}
                onChange={(e) => setNewCategorySlug(e.target.value as "iac" | "wka")}
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium"
              >
                <option value="iac">IAC – Influencers, Artists &amp; Celebrities</option>
                <option value="wka">WKA – Wonder Kids &amp; Young Achievers</option>
              </select>
            </div>
            <div className="min-w-[240px] flex-1 space-y-1">
              <Label className="text-xs">Category Label</Label>
              <Input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g., Stand-up Comedian / Para-Athlete"
                className="h-9 text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant="royal" disabled={creating || !newLabel.trim()}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Add Option
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Active & Inactive Category Options */}
      {categories.map((cat) => {
        const list = items.filter((i) => i.category_id === cat.id && i.status === "approved");
        return (
          <Card key={cat.id}>
            <CardHeader>
              <CardTitle className="text-base text-navy-900">
                {cat.id_prefix} – {cat.name} ({list.length})
              </CardTitle>
              <CardDescription>
                Edit labels or activate/deactivate options visible in contributor dropdowns.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100">
              {list.map((opt) => (
                <div key={opt.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    {editingId === opt.id ? (
                      <>
                        <Input
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          className="h-8 w-64 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="royal"
                          disabled={busyId === opt.id}
                          onClick={async () => {
                            await handleAction(
                              opt.id,
                              { action: "update", label: editLabel },
                              `Updated category label to "${editLabel}".`
                            );
                            setEditingId(null);
                          }}
                        >
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-navy-900">{opt.label}</span>
                        <Badge variant={opt.is_active ? "success" : "neutral"}>
                          {opt.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </>
                    )}
                  </div>
                  {editingId !== opt.id && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingId(opt.id);
                          setEditLabel(opt.label);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === opt.id}
                        onClick={() =>
                          void handleAction(
                            opt.id,
                            { action: "toggle_active", isActive: !opt.is_active },
                            `${opt.is_active ? "Deactivated" : "Activated"} "${opt.label}".`
                          )
                        }
                      >
                        <Power className="h-3.5 w-3.5" />
                        {opt.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
