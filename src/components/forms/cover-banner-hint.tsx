export function CoverBannerInstructions({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={
        compact
          ? "rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600"
          : "rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600"
      }
    >
      <p>
        <strong className="font-semibold text-navy-900">Recommended Size:</strong> 1600 × 400 px
        (wide 4:1 banner; min 1200 × 300 px) · JPG, PNG, or WebP up to 5 MB.
      </p>
      <p className="mt-0.5 text-slate-500">
        Tip: Keep key text or logos centered so nothing gets cropped on mobile or behind the profile card header.
      </p>
    </div>
  );
}
