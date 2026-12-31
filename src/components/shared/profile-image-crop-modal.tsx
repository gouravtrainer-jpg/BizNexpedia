"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Move,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  MIN_PROFILE_IMAGE_DIMENSION_PX,
  clampCropOffset,
  clampCropZoom,
  computeCoverBaseScale,
  renderCroppedProfileImage,
  validateRawProfileImageFile,
} from "@/lib/media/image-crop";
import { Button } from "@/components/ui/button";

export type ProfileCropShape = "circle" | "rounded-square";

export interface ProfileImageCropModalProps {
  file: File | null;
  open: boolean;
  cropShape?: ProfileCropShape;
  title?: string;
  description?: string;
  onCancel: () => void;
  onApply: (croppedFile: File) => void;
}

const DEFAULT_VIEWPORT_PX = 288;
const KEYBOARD_NUDGE_PX = 8;

export function ProfileImageCropModal({
  file,
  open,
  cropShape = "rounded-square",
  title = "Adjust Profile Picture",
  description = "Drag to reposition and use the zoom controls to choose what appears in your profile picture.",
  onCancel,
  onApply,
}: ProfileImageCropModalProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const [viewportPx, setViewportPx] = useState<number>(DEFAULT_VIEWPORT_PX);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalDims, setNaturalDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoom, setZoom] = useState<number>(MIN_CROP_ZOOM);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Measure actual rendered crop viewport cleanly across desktop, tablet & mobile
  useEffect(() => {
    if (!open) return;
    const node = viewportRef.current;
    if (!node) return;

    const updateSize = () => {
      const width = Math.round(node.clientWidth);
      if (width > 0) setViewportPx(width);
    };

    updateSize();
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(updateSize);
      ro.observe(node);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, [open]);

  // Reset state & load preview URL whenever a new file is opened
  useEffect(() => {
    if (!open || !file) {
      setImageUrl(null);
      setNaturalDims(null);
      setErrorMsg(null);
      setProcessing(false);
      return;
    }

    const validationErr = validateRawProfileImageFile(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      setImageUrl(null);
      setNaturalDims(null);
      return;
    }

    setErrorMsg(null);
    setZoom(MIN_CROP_ZOOM);
    setOffset({ x: 0, y: 0 });
    const nextUrl = URL.createObjectURL(file);
    setImageUrl(nextUrl);

    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [file, open]);

  // Lock page scroll and listen for Escape while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !processing) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [onCancel, open, processing]);

  const applyClampedState = useCallback(
    (nextZoomRaw: number, nextOffsetX: number, nextOffsetY: number) => {
      const nextZoom = clampCropZoom(nextZoomRaw);
      setZoom(nextZoom);
      if (!naturalDims) {
        setOffset({ x: 0, y: 0 });
        return;
      }
      const clamped = clampCropOffset({
        naturalWidth: naturalDims.width,
        naturalHeight: naturalDims.height,
        viewportPx,
        zoom: nextZoom,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
      });
      setOffset({ x: clamped.offsetX, y: clamped.offsetY });
    },
    [naturalDims, viewportPx]
  );

  // Re-clamp offset if viewport resizes
  useEffect(() => {
    if (!naturalDims) return;
    const clamped = clampCropOffset({
      naturalWidth: naturalDims.width,
      naturalHeight: naturalDims.height,
      viewportPx,
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
    });
    if (clamped.offsetX !== offset.x || clamped.offsetY !== offset.y) {
      setOffset({ x: clamped.offsetX, y: clamped.offsetY });
    }
  }, [naturalDims, offset.x, offset.y, viewportPx, zoom]);

  if (!open || !file) return null;

  const baseScale = naturalDims
    ? computeCoverBaseScale(naturalDims.width, naturalDims.height, viewportPx)
    : 1;
  const displayScale = baseScale * zoom;
  const renderedWidth = naturalDims ? naturalDims.width * displayScale : viewportPx;
  const renderedHeight = naturalDims ? naturalDims.height * displayScale : viewportPx;

  function handleReset() {
    setErrorMsg(null);
    setZoom(MIN_CROP_ZOOM);
    setOffset({ x: 0, y: 0 });
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!naturalDims || processing) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
    setIsDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const active = dragStateRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const dx = e.clientX - active.startX;
    const dy = e.clientY - active.startY;
    applyClampedState(zoom, active.origOffsetX + dx, active.origOffsetY + dy);
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setIsDragging(false);
    }
  }

  function handleViewportWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (!naturalDims || processing) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    applyClampedState(zoom + delta, offset.x, offset.y);
  }

  function handleViewportKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!naturalDims || processing) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      applyClampedState(zoom, offset.x - KEYBOARD_NUDGE_PX, offset.y);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      applyClampedState(zoom, offset.x + KEYBOARD_NUDGE_PX, offset.y);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      applyClampedState(zoom, offset.x, offset.y - KEYBOARD_NUDGE_PX);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      applyClampedState(zoom, offset.x, offset.y + KEYBOARD_NUDGE_PX);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      applyClampedState(zoom + 0.1, offset.x, offset.y);
    } else if (e.key === "-") {
      e.preventDefault();
      applyClampedState(zoom - 0.1, offset.x, offset.y);
    }
  }

  async function handleApplyCrop() {
    if (!file || !naturalDims || processing) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const croppedFile = await renderCroppedProfileImage({
        file,
        viewportPx,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
      });
      onApply(croppedFile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to process cropped image. Please try another photo."
      );
    } finally {
      setProcessing(false);
    }
  }

  const shapeClass =
    cropShape === "circle" ? "rounded-full" : "rounded-2xl";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-crop-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 p-3 backdrop-blur-xs sm:p-4"
    >
      <div className="flex max-h-[95vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2
              id="profile-crop-modal-title"
              className="font-serif text-lg font-bold text-navy-900"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{description}</p>
          </div>
          <button
            type="button"
            disabled={processing}
            aria-label="Close cropper"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Square Crop Viewport (outer dark frame + exact 1:1 inner crop aperture) */}
          <div className="flex flex-col items-center">
            <div
              tabIndex={0}
              role="application"
              aria-label="Crop area. Drag or use arrow keys to reposition the image."
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onWheel={handleViewportWheel}
              onKeyDown={handleViewportKeyDown}
              className={`relative flex w-full max-w-[300px] items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-navy-950 p-4 select-none touch-none focus:outline-none focus:ring-2 focus:ring-royal-600 sm:max-w-[340px] ${
                isDragging ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              <div ref={viewportRef} className="relative aspect-square w-full">
                {imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl}
                    alt="Crop preview"
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (
                        img.naturalWidth < MIN_PROFILE_IMAGE_DIMENSION_PX ||
                        img.naturalHeight < MIN_PROFILE_IMAGE_DIMENSION_PX
                      ) {
                        setErrorMsg(
                          `Image must be at least ${MIN_PROFILE_IMAGE_DIMENSION_PX}x${MIN_PROFILE_IMAGE_DIMENSION_PX} pixels.`
                        );
                        setNaturalDims(null);
                        return;
                      }
                      setNaturalDims({
                        width: img.naturalWidth,
                        height: img.naturalHeight,
                      });
                    }}
                    onError={() => {
                      setErrorMsg("Unable to load the selected image file.");
                      setNaturalDims(null);
                    }}
                    style={{
                      width: `${renderedWidth}px`,
                      height: `${renderedHeight}px`,
                      maxWidth: "none",
                      maxHeight: "none",
                      left: "50%",
                      top: "50%",
                      transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                    }}
                    className="pointer-events-none absolute select-none"
                  />
                )}

                {/* Translucent Outside Mask + Exact 1:1 Cutout */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 border-2 ${
                    cropShape === "rounded-square"
                      ? "border-[#D4AF37]"
                      : "border-white/95"
                  } shadow-[0_0_0_9999px_rgba(11,31,58,0.62)] ${shapeClass}`}
                >
                  {/* Subtle Alignment Rule-of-Thirds Grid */}
                  <div className="grid h-full w-full grid-cols-3 grid-rows-3 opacity-30">
                    <div className="border-b border-r border-white/60" />
                    <div className="border-b border-r border-white/60" />
                    <div className="border-b border-white/60" />
                    <div className="border-b border-r border-white/60" />
                    <div className="border-b border-r border-white/60" />
                    <div className="border-b border-white/60" />
                    <div className="border-r border-white/60" />
                    <div className="border-r border-white/60" />
                    <div />
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
              <Move className="h-3.5 w-3.5 text-royal-600" />
              Drag image to reposition · {cropShape === "circle" ? "Circular" : "1:1 Square"} preview
            </p>
          </div>

          {/* Zoom Controls */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-navy-900">
              <span>Zoom</span>
              <span className="font-mono text-[11px] text-slate-600">
                {Math.round(zoom * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Zoom out"
                disabled={!naturalDims || processing || zoom <= MIN_CROP_ZOOM}
                onClick={() => applyClampedState(zoom - 0.15, offset.x, offset.y)}
                className="h-8 w-8 shrink-0 p-0"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>

              <input
                type="range"
                aria-label="Zoom slider"
                min={MIN_CROP_ZOOM}
                max={MAX_CROP_ZOOM}
                step={0.05}
                disabled={!naturalDims || processing}
                value={zoom}
                onChange={(e) =>
                  applyClampedState(Number(e.target.value), offset.x, offset.y)
                }
                className="h-2 w-full cursor-pointer accent-royal-600"
              />

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Zoom in"
                disabled={!naturalDims || processing || zoom >= MAX_CROP_ZOOM}
                onClick={() => applyClampedState(zoom + 0.15, offset.x, offset.y)}
                className="h-8 w-8 shrink-0 p-0"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!naturalDims || processing}
            onClick={handleReset}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processing}
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="royal"
              size="sm"
              disabled={!naturalDims || processing}
              onClick={() => void handleApplyCrop()}
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Apply Crop
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
