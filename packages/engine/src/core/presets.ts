import type { VAnimation, VPreset, VTrack } from "../schema/document";

/**
 * Motion presets expand to keyframe tracks. Values are offsets from the layer's
 * resting frame (x/y in artboard px, rotate in degrees, blur in px, clip in % hidden)
 * except opacity and scale, which are absolute multipliers.
 *
 * "in" presets end at rest; "out" presets start at rest; loops return to rest.
 */
type Expander = (k: number) => VTrack[];

const T = (property: VTrack["property"], ...pairs: [number, number][]): VTrack => ({
  property,
  keyframes: pairs.map(([t, value]) => ({ t, value })),
});

const PRESETS: Record<VPreset, Expander> = {
  fadeIn: () => [T("opacity", [0, 0], [1, 1])],
  fadeOut: () => [T("opacity", [0, 1], [1, 0])],
  slideUp: (k) => [T("opacity", [0, 0], [1, 1]), T("y", [0, 80 * k], [1, 0])],
  slideDown: (k) => [T("opacity", [0, 0], [1, 1]), T("y", [0, -80 * k], [1, 0])],
  slideLeft: (k) => [T("opacity", [0, 0], [1, 1]), T("x", [0, 120 * k], [1, 0])],
  slideRight: (k) => [T("opacity", [0, 0], [1, 1]), T("x", [0, -120 * k], [1, 0])],
  zoomIn: (k) => [T("opacity", [0, 0], [1, 1]), T("scale", [0, 1 - 0.18 * k], [1, 1])],
  zoomOut: (k) => [T("opacity", [0, 0], [1, 1]), T("scale", [0, 1 + 0.18 * k], [1, 1])],
  blurIn: (k) => [T("opacity", [0, 0], [1, 1]), T("blur", [0, 18 * k], [1, 0]), T("scale", [0, 1 + 0.04 * k], [1, 1])],
  revealLeft: () => [T("clip", [0, 100], [1, 0])],
  revealUp: (k) => [T("clip", [0, 100], [1, 0]), T("y", [0, 24 * k], [1, 0])],
  rotateIn: (k) => [T("opacity", [0, 0], [1, 1]), T("rotate", [0, -12 * k], [1, 0]), T("scale", [0, 0.92], [1, 1])],
  kenBurns: (k) => [T("scale", [0, 1], [1, 1 + 0.12 * k]), T("x", [0, 0], [1, -20 * k])],
  float: (k) => [T("y", [0, 0], [0.5, -14 * k], [1, 0])],
  pulse: (k) => [T("scale", [0, 1], [0.5, 1 + 0.06 * k], [1, 1])],

  // Entrances
  flipIn: (k) => [T("opacity", [0, 0], [0.4, 1], [1, 1]), T("rotateY", [0, -70 * k], [1, 0])],
  skewIn: (k) => [T("opacity", [0, 0], [1, 1]), T("skewX", [0, 18 * k], [1, 0]), T("x", [0, 90 * k], [1, 0])],
  dropIn: (k) => [T("opacity", [0, 0], [0.3, 1], [1, 1]), T("y", [0, -160 * k], [0.7, 10 * k], [1, 0])],
  maskWipeDown: () => [T("clip", [0, 100], [1, 0])],
  elasticIn: (k) => [T("opacity", [0, 0], [0.25, 1], [1, 1]), T("scale", [0, 1 - 0.4 * k], [0.55, 1 + 0.08 * k], [0.8, 1 - 0.03 * k], [1, 1])],

  // Exits
  slideOutUp: (k) => [T("opacity", [0, 1], [1, 0]), T("y", [0, 0], [1, -80 * k])],
  zoomOutExit: (k) => [T("opacity", [0, 1], [1, 0]), T("scale", [0, 1], [1, 1 - 0.15 * k])],
  blurOut: (k) => [T("opacity", [0, 1], [1, 0]), T("blur", [0, 0], [1, 18 * k])],
  revealOut: () => [T("clip", [0, 0], [1, 100])],

  // Loops (all return to rest)
  sway: (k) => [T("rotate", [0, 0], [0.25, -3 * k], [0.75, 3 * k], [1, 0])],
  breathe: (k) => [T("scale", [0, 1], [0.5, 1 + 0.035 * k], [1, 1]), T("opacity", [0, 1], [0.5, 1 - 0.08 * k], [1, 1])],
  drift: (k) => [T("x", [0, 0], [0.25, 12 * k], [0.75, -12 * k], [1, 0]), T("y", [0, 0], [0.5, -8 * k], [1, 0])],
  spin: () => [T("rotate", [0, 0], [1, 360])],

  // Emphasis (one-off accents)
  shake: (k) => [T("x", [0, 0], [0.15, -10 * k], [0.35, 10 * k], [0.55, -7 * k], [0.75, 5 * k], [1, 0])],
  pop: (k) => [T("scale", [0, 1], [0.4, 1 + 0.14 * k], [1, 1])],
  wiggle: (k) => [T("rotate", [0, 0], [0.2, -6 * k], [0.45, 5 * k], [0.7, -3 * k], [1, 0])],
};

export type ClipSide = "left" | "bottom" | "top";

/**
 * Which edge a reveal mask is anchored to. "left": content shows from the left edge
 * (hides the right part); "bottom": shows from the bottom up; "top": shows from the top down.
 */
export function clipSide(anim: Pick<VAnimation, "preset">): ClipSide {
  if (anim.preset === "revealUp") return "bottom";
  if (anim.preset === "maskWipeDown") return "top";
  return "left";
}

export function presetTracks(preset: VPreset, intensity = 1): VTrack[] {
  return PRESETS[preset](intensity);
}

export function animationTracks(anim: VAnimation): VTrack[] {
  if (anim.tracks && anim.tracks.length) return anim.tracks;
  if (anim.preset) return presetTracks(anim.preset, anim.intensity ?? 1);
  return [];
}

export const PRESET_NAMES = Object.keys(PRESETS) as VPreset[];

/** Presets that make sense per kind (for pickers and AI suggestions). */
export const PRESETS_BY_KIND: Record<VAnimation["kind"], VPreset[]> = {
  in: ["fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "zoomOut", "blurIn", "revealLeft", "revealUp", "maskWipeDown", "rotateIn", "flipIn", "skewIn", "dropIn", "elasticIn"],
  out: ["fadeOut", "slideOutUp", "zoomOutExit", "blurOut", "revealOut"],
  loop: ["kenBurns", "float", "pulse", "sway", "breathe", "drift", "spin"],
  emphasis: ["pop", "shake", "wiggle", "pulse", "float"],
};

/** Human labels for pickers (Studio, Cloud MCP tool descriptions). */
export const PRESET_LABELS: Record<VPreset, string> = {
  fadeIn: "Fade in",
  fadeOut: "Fade out",
  slideUp: "Slide up",
  slideDown: "Slide down",
  slideLeft: "Slide left",
  slideRight: "Slide right",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  blurIn: "Blur in",
  revealLeft: "Mask reveal →",
  revealUp: "Mask reveal ↑",
  maskWipeDown: "Mask reveal ↓",
  rotateIn: "Rotate in",
  flipIn: "Flip in (3D)",
  skewIn: "Skew in",
  dropIn: "Drop in",
  elasticIn: "Elastic pop",
  slideOutUp: "Slide out ↑",
  zoomOutExit: "Shrink out",
  blurOut: "Blur out",
  revealOut: "Mask hide",
  kenBurns: "Ken Burns",
  float: "Float",
  pulse: "Pulse",
  sway: "Sway",
  breathe: "Breathe",
  drift: "Drift",
  spin: "Spin",
  shake: "Shake",
  pop: "Pop",
  wiggle: "Wiggle",
};
