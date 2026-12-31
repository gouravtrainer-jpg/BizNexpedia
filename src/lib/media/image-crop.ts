export const ALLOWED_PROFILE_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_RAW_PROFILE_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_CROPPED_UPLOAD_BYTES = 4.5 * 1024 * 1024;
export const MIN_PROFILE_IMAGE_DIMENSION_PX = 32;
export const DEFAULT_CROPPED_OUTPUT_PX = 800;
export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;

export interface CropGeometryInput {
  naturalWidth: number;
  naturalHeight: number;
  viewportPx: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sSize: number;
}

export function validateRawProfileImageFile(file: File): string | null {
  if (!ALLOWED_PROFILE_IMAGE_MIMES.has(file.type)) {
    return `Unsupported file type (${file.type || "unknown"}). Please select a JPG, JPEG, PNG, or WebP image.`;
  }
  if (file.size <= 0) {
    return "Selected image file is empty.";
  }
  if (file.size > MAX_RAW_PROFILE_IMAGE_BYTES) {
    return "Selected image exceeds the 15 MB maximum limit.";
  }
  return null;
}

export function computeCoverBaseScale(
  naturalWidth: number,
  naturalHeight: number,
  viewportPx: number
): number {
  if (naturalWidth <= 0 || naturalHeight <= 0 || viewportPx <= 0) {
    return 1;
  }
  return Math.max(viewportPx / naturalWidth, viewportPx / naturalHeight);
}

export function clampCropZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_CROP_ZOOM;
  return Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, zoom));
}

export function clampCropOffset(input: CropGeometryInput): {
  offsetX: number;
  offsetY: number;
} {
  const safeZoom = clampCropZoom(input.zoom);
  const baseScale = computeCoverBaseScale(
    input.naturalWidth,
    input.naturalHeight,
    input.viewportPx
  );
  const displayScale = baseScale * safeZoom;
  const renderedWidth = input.naturalWidth * displayScale;
  const renderedHeight = input.naturalHeight * displayScale;
  const maxOffsetX = Math.max(0, (renderedWidth - input.viewportPx) / 2);
  const maxOffsetY = Math.max(0, (renderedHeight - input.viewportPx) / 2);

  return {
    offsetX: Math.min(maxOffsetX, Math.max(-maxOffsetX, input.offsetX)),
    offsetY: Math.min(maxOffsetY, Math.max(-maxOffsetY, input.offsetY)),
  };
}

export function computeSourceCropRect(input: CropGeometryInput): CropRect {
  const safeZoom = clampCropZoom(input.zoom);
  const baseScale = computeCoverBaseScale(
    input.naturalWidth,
    input.naturalHeight,
    input.viewportPx
  );
  const displayScale = baseScale * safeZoom;
  const clamped = clampCropOffset({ ...input, zoom: safeZoom });

  const imgLeft =
    (input.viewportPx - input.naturalWidth * displayScale) / 2 + clamped.offsetX;
  const imgTop =
    (input.viewportPx - input.naturalHeight * displayScale) / 2 + clamped.offsetY;

  const rawSide = input.viewportPx / displayScale;
  const maxSide = Math.min(input.naturalWidth, input.naturalHeight);
  const sSize = Math.max(1, Math.min(maxSide, rawSide));

  const rawSx = -imgLeft / displayScale;
  const rawSy = -imgTop / displayScale;

  const sx = Math.max(0, Math.min(input.naturalWidth - sSize, rawSx));
  const sy = Math.max(0, Math.min(input.naturalHeight - sSize, rawSy));

  return { sx, sy, sSize };
}

interface OrientedImageSource {
  width: number;
  height: number;
  drawSource: CanvasImageSource;
  cleanup: () => void;
}

export async function loadOrientedImageSource(
  file: File
): Promise<OrientedImageSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (
        bitmap.width < MIN_PROFILE_IMAGE_DIMENSION_PX ||
        bitmap.height < MIN_PROFILE_IMAGE_DIMENSION_PX
      ) {
        bitmap.close();
        throw new Error(
          `Image dimensions must be at least ${MIN_PROFILE_IMAGE_DIMENSION_PX}x${MIN_PROFILE_IMAGE_DIMENSION_PX} pixels.`
        );
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawSource: bitmap,
        cleanup: () => bitmap.close(),
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes("dimensions must be")) {
        throw err;
      }
      // Fall back to HTMLImageElement if createImageBitmap options are unsupported
    }
  }

  return new Promise<OrientedImageSource>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (
        img.naturalWidth < MIN_PROFILE_IMAGE_DIMENSION_PX ||
        img.naturalHeight < MIN_PROFILE_IMAGE_DIMENSION_PX
      ) {
        URL.revokeObjectURL(objectUrl);
        reject(
          new Error(
            `Image dimensions must be at least ${MIN_PROFILE_IMAGE_DIMENSION_PX}x${MIN_PROFILE_IMAGE_DIMENSION_PX} pixels.`
          )
        );
        return;
      }
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        drawSource: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode cropped image."));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export function buildCroppedFilename(originalName: string, mimeType: string): string {
  const ext =
    mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "profile-photo"}-cropped.${ext}`;
}

export async function renderCroppedProfileImage(params: {
  file: File;
  viewportPx: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  outputSizePx?: number;
}): Promise<File> {
  const source = await loadOrientedImageSource(params.file);

  try {
    const rect = computeSourceCropRect({
      naturalWidth: source.width,
      naturalHeight: source.height,
      viewportPx: params.viewportPx,
      zoom: params.zoom,
      offsetX: params.offsetX,
      offsetY: params.offsetY,
    });

    const maxOut = params.outputSizePx ?? DEFAULT_CROPPED_OUTPUT_PX;
    const targetPx = Math.min(maxOut, Math.max(256, Math.round(rect.sSize)));

    const canvas = document.createElement("canvas");
    canvas.width = targetPx;
    canvas.height = targetPx;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable in this browser.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      source.drawSource,
      rect.sx,
      rect.sy,
      rect.sSize,
      rect.sSize,
      0,
      0,
      targetPx,
      targetPx
    );

    const preferredMime = ALLOWED_PROFILE_IMAGE_MIMES.has(params.file.type)
      ? params.file.type
      : "image/jpeg";

    let outMime = preferredMime;
    let blob = await canvasToBlob(
      canvas,
      outMime,
      outMime === "image/png" ? undefined : 0.9
    );

    // Prevent oversized PNG uploads while keeping transparency fallback to WebP
    if (outMime === "image/png" && blob.size > 2.5 * 1024 * 1024) {
      outMime = "image/webp";
      blob = await canvasToBlob(canvas, outMime, 0.9);
    }

    if (blob.size > MAX_CROPPED_UPLOAD_BYTES && outMime !== "image/png") {
      for (const quality of [0.84, 0.76, 0.68]) {
        blob = await canvasToBlob(canvas, outMime, quality);
        if (blob.size <= MAX_CROPPED_UPLOAD_BYTES) break;
      }
    }

    if (blob.size > MAX_CROPPED_UPLOAD_BYTES) {
      throw new Error(
        "Cropped image is still too large to upload. Try zooming slightly or choosing another photo."
      );
    }

    const fileName = buildCroppedFilename(params.file.name, outMime);
    return new File([blob], fileName, {
      type: outMime,
      lastModified: Date.now(),
    });
  } finally {
    source.cleanup();
  }
}
