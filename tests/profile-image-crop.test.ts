import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

globalThis.React = React;

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));
import {
  MAX_RAW_PROFILE_IMAGE_BYTES,
  buildCroppedFilename,
  clampCropOffset,
  clampCropZoom,
  computeCoverBaseScale,
  computeSourceCropRect,
  validateRawProfileImageFile,
} from "@/lib/media/image-crop";
import { ProfileImageCropModal } from "@/components/shared/profile-image-crop-modal";
import { AccountSettingsForm } from "@/components/forms/account-settings-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("Profile Image Cropping & Adjustment", () => {
  it("validates supported image formats (JPG/JPEG/PNG/WebP), empty files, and max size", () => {
    const validJpg = new File([new Uint8Array(1024)], "portrait.jpg", { type: "image/jpeg" });
    const validPng = new File([new Uint8Array(1024)], "logo.png", { type: "image/png" });
    const validWebp = new File([new Uint8Array(1024)], "avatar.webp", { type: "image/webp" });

    expect(validateRawProfileImageFile(validJpg)).toBeNull();
    expect(validateRawProfileImageFile(validPng)).toBeNull();
    expect(validateRawProfileImageFile(validWebp)).toBeNull();

    const badGif = new File([new Uint8Array(512)], "anim.gif", { type: "image/gif" });
    const badSvg = new File(["<svg/>"], "vec.svg", { type: "image/svg+xml" });
    const emptyFile = new File([], "empty.png", { type: "image/png" });
    const oversized = {
      name: "huge.jpg",
      type: "image/jpeg",
      size: MAX_RAW_PROFILE_IMAGE_BYTES + 1,
    } as File;

    expect(validateRawProfileImageFile(badGif)).toContain("Unsupported file type");
    expect(validateRawProfileImageFile(badSvg)).toContain("Unsupported file type");
    expect(validateRawProfileImageFile(emptyFile)).toContain("empty");
    expect(validateRawProfileImageFile(oversized)).toContain("15 MB");
  });

  it("computes accurate cover scale, clamped pan offsets, and source crop rectangles across zoom/drag", () => {
    // 1200x800 landscape image inside a 300px square viewport -> baseScale = 300/800 = 0.375
    const baseScale = computeCoverBaseScale(1200, 800, 300);
    expect(baseScale).toBeCloseTo(0.375, 5);

    // At zoom=1: rendered size is 450x300, maxOffsetX = (450-300)/2 = 75, maxOffsetY = 0
    const clampedAt1x = clampCropOffset({
      naturalWidth: 1200,
      naturalHeight: 800,
      viewportPx: 300,
      zoom: 1,
      offsetX: 250,
      offsetY: 40,
    });
    expect(clampedAt1x.offsetX).toBeCloseTo(75, 5);
    expect(clampedAt1x.offsetY).toBe(0);

    // Default centered crop at 1x extracts center 800x800 [sx=200, sy=0, sSize=800]
    const centeredRect = computeSourceCropRect({
      naturalWidth: 1200,
      naturalHeight: 800,
      viewportPx: 300,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });
    expect(centeredRect.sx).toBeCloseTo(200, 4);
    expect(centeredRect.sy).toBeCloseTo(0, 4);
    expect(centeredRect.sSize).toBeCloseTo(800, 4);

    // Dragging image right by +75px shifts visible left edge to x=0 -> sx=0
    const draggedLeftRect = computeSourceCropRect({
      naturalWidth: 1200,
      naturalHeight: 800,
      viewportPx: 300,
      zoom: 1,
      offsetX: 75,
      offsetY: 0,
    });
    expect(draggedLeftRect.sx).toBeCloseTo(0, 4);
    expect(draggedLeftRect.sSize).toBeCloseTo(800, 4);

    // Zooming in to 2x narrows crop square to 400x400 centered at [400, 200]
    const zoomedRect = computeSourceCropRect({
      naturalWidth: 1200,
      naturalHeight: 800,
      viewportPx: 300,
      zoom: 2,
      offsetX: 0,
      offsetY: 0,
    });
    expect(zoomedRect.sx).toBeCloseTo(400, 4);
    expect(zoomedRect.sy).toBeCloseTo(200, 4);
    expect(zoomedRect.sSize).toBeCloseTo(400, 4);

    // Zoom clamps safely to [1, 3]
    expect(clampCropZoom(0.2)).toBe(1);
    expect(clampCropZoom(5)).toBe(3);
  });

  it("formats safe cropped filenames preserving output extension", () => {
    expect(buildCroppedFilename("Dr. Rajesh Photo!!.PNG", "image/png")).toBe(
      "Dr-Rajesh-Photo-cropped.png"
    );
    expect(buildCroppedFilename("brand emblem.webp", "image/webp")).toBe(
      "brand-emblem-cropped.webp"
    );
    expect(buildCroppedFilename("avatar.jpeg", "image/jpeg")).toBe("avatar-cropped.jpg");
  });

  it("renders ProfileImageCropModal cleanly for circle and rounded-square crops with Reset, Cancel, Zoom, and Apply Crop", () => {
    const file = new File([new Uint8Array(1024)], "headshot.jpg", { type: "image/jpeg" });

    const closedHtml = renderToStaticMarkup(
      React.createElement(ProfileImageCropModal, {
        open: false,
        file,
        onCancel: vi.fn(),
        onApply: vi.fn(),
      })
    );
    expect(closedHtml).toBe("");

    const circleHtml = renderToStaticMarkup(
      React.createElement(ProfileImageCropModal, {
        open: true,
        file,
        cropShape: "circle",
        title: "Crop Account Profile Picture",
        onCancel: vi.fn(),
        onApply: vi.fn(),
      })
    );
    expect(circleHtml).toContain("Crop Account Profile Picture");
    expect(circleHtml).toContain("Circular preview");
    expect(circleHtml).toContain("Zoom slider");
    expect(circleHtml).toContain("Reset");
    expect(circleHtml).toContain("Cancel");
    expect(circleHtml).toContain("Apply Crop");

    const squareHtml = renderToStaticMarkup(
      React.createElement(ProfileImageCropModal, {
        open: true,
        file,
        cropShape: "rounded-square",
        title: "Crop Profile Photo",
        onCancel: vi.fn(),
        onApply: vi.fn(),
      })
    );
    expect(squareHtml).toContain("1:1 Square preview");
  });

  it("renders AccountSettingsForm cleanly with existing profile photo preserved and crop upload control", () => {
    const html = renderToStaticMarkup(
      React.createElement(AccountSettingsForm, {
        email: "user@biznexpedia.com",
        roles: ["contributor"],
        initialFullName: "Ananya Deshmukh",
        initialPhoneCode: "+91",
        initialPhoneNumber: "9876543210",
        initialAccountType: "individual",
        initialAvatarUrl: "https://kgqkvetdhtvlkvktdind.supabase.co/storage/v1/object/public/profile-media/existing.jpg",
      })
    );
    expect(html).toContain("Change Photo");
    expect(html).toContain("existing.jpg");
  });
});
