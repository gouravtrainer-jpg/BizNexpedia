"use client";

import { useRef, useState } from "react";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface SectionImagePickerProps {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (nextUrl: string) => void;
  onEnsureProfileId: () => Promise<string | null>;
}

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function SectionImagePicker({
  label,
  value,
  disabled = false,
  onChange,
  onEnsureProfileId,
}: SectionImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileSelect(file: File | undefined) {
    if (!file || disabled) return;
    setErrorMsg(null);

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setErrorMsg("Only JPG, PNG, and WebP images are permitted.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      setErrorMsg("Image must be smaller than 5 MB.");
      return;
    }

    setUploading(true);
    try {
      const pid = await onEnsureProfileId();
      if (!pid) {
        setErrorMsg("Save basic profile details first to upload an image.");
        return;
      }

      const fd = new FormData();
      fd.append("file", file);
      fd.append("purpose", "section_item");
      fd.append("profileId", pid);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.publicUrl) {
        setErrorMsg(json.error || "Image upload failed.");
        return;
      }
      onChange(String(json.publicUrl));
    } catch {
      setErrorMsg("Network error uploading image.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-slate-700">{label} (Optional)</Label>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt={label} className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-4 w-4 text-slate-400" />
          )}
        </div>
        <Input
          disabled={disabled}
          value={value}
          onChange={(e) => {
            setErrorMsg(null);
            onChange(e.target.value);
          }}
          placeholder="https://... or upload image"
          className="min-w-[160px] flex-1 bg-white text-xs"
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleFileSelect(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {!disabled && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {value ? "Replace" : "Upload"}
          </Button>
        )}
        {!disabled && value && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange("")}
            aria-label={`Remove ${label}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-red-600" />
          </Button>
        )}
      </div>
      {errorMsg && <p className="text-[11px] text-red-600">{errorMsg}</p>}
    </div>
  );
}
