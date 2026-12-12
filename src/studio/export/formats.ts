import { __, sprintf } from "@wordpress/i18n";
import type { VArtboard, VDocument } from "@vastcr/engine/core";

export type FormatKey = "vertical" | "youtube" | "feed" | "square" | "custom";
export type FitMode = "fit" | "fill";
export type Box = { x: number; y: number; w: number; h: number };

type FormatDef = {
  /** Size at 1080p (short side 1080). */
  width: number;
  height: number;
  label: string;
  ratio: string;
  platforms: string;
  /** Soft length limits shown as warnings (seconds). */
  limits?: { platform: string; seconds: number }[];
};

/** Upload presets for the platforms people post to. "custom" keeps the artboard's own shape. */
export const EXPORT_FORMATS: Record<Exclude<FormatKey, "custom">, FormatDef> = {
  vertical: {
    width: 1080,
    height: 1920,
    label: __("Vertical", "vastcr"),
    ratio: "9:16",
    platforms: "TikTok · YouTube Shorts · Reels · Stories",
    limits: [
      { platform: "YouTube Shorts", seconds: 180 },
      { platform: "Instagram Reels", seconds: 180 },
      { platform: "Stories", seconds: 60 },
    ],
  },
  youtube: { width: 1920, height: 1080, label: __("Landscape", "vastcr"), ratio: "16:9", platforms: "YouTube · Facebook · LinkedIn · X" },
  feed: { width: 1080, height: 1350, label: __("Feed", "vastcr"), ratio: "4:5", platforms: "Instagram · Facebook feed", limits: [{ platform: "Instagram feed", seconds: 60 }] },
  square: { width: 1080, height: 1080, label: __("Square", "vastcr"), ratio: "1:1", platforms: "Instagram · Facebook · LinkedIn" },
};

export const FORMAT_KEYS: FormatKey[] = ["vertical", "youtube", "feed", "square", "custom"];

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Output pixel size of a format. `quality` is the short side (720/1080/1440); the long side is capped at 3840. */
export function formatSize(key: FormatKey, artboard: VArtboard, quality: number): { width: number; height: number } {
  const base = key === "custom" ? { width: artboard.width, height: artboard.height } : EXPORT_FORMATS[key];
  let s = quality / Math.min(base.width, base.height);
  s = Math.min(s, 3840 / Math.max(base.width, base.height));
  return { width: even(base.width * s), height: even(base.height * s) };
}

/** The artboard whose shape is closest to the format (story → vertical, landscape → youtube…). */
export function pickArtboard(doc: Pick<VDocument, "artboards">, key: FormatKey, current: VArtboard): VArtboard {
  if (key === "custom") return current;
  const target = EXPORT_FORMATS[key].width / EXPORT_FORMATS[key].height;
  let best = current;
  let bestD = Infinity;
  for (const ab of doc.artboards) {
    const d = Math.abs(Math.log(ab.width / ab.height / target));
    // Prefer the current artboard on ties.
    if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && ab.id === current.id)) {
      best = ab;
      bestD = d;
    }
  }
  return best;
}

/** Same aspect ratio within 1% (no letterboxing or cropping needed). */
export function sameShape(a: { width: number; height: number }, b: { width: number; height: number }): boolean {
  return Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.01;
}

/** Where a stage of sw×sh goes in a dw×dh frame: "fit" letterboxes, "fill" crops (centred). */
export function placeStage(sw: number, sh: number, dw: number, dh: number, mode: FitMode): Box {
  const s = mode === "fit" ? Math.min(dw / sw, dh / sh) : Math.max(dw / sw, dh / sh);
  const w = sw * s;
  const h = sh * s;
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}

/** Platform length limits the video exceeds. */
export function lengthWarnings(key: FormatKey, seconds: number): string[] {
  if (key === "custom") return [];
  return (EXPORT_FORMATS[key].limits ?? []).filter((l) => seconds > l.seconds).map((l) => sprintf(__("%1$s allows up to %2$d s", "vastcr"), l.platform, l.seconds));
}

export function formatLabel(key: FormatKey, artboard: VArtboard): string {
  return key === "custom" ? `${artboard.name} (${artboard.width}×${artboard.height})` : `${EXPORT_FORMATS[key].label} ${EXPORT_FORMATS[key].ratio}`;
}
