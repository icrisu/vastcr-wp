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
};

/** Clip direction per preset (revealUp clips from the bottom). */
export function clipSide(anim: Pick<VAnimation, "preset">): "left" | "bottom" {
  return anim.preset === "revealUp" ? "bottom" : "left";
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
  in: ["fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "zoomOut", "blurIn", "revealLeft", "revealUp", "rotateIn"],
  out: ["fadeOut"],
  loop: ["kenBurns", "float", "pulse"],
  emphasis: ["pulse", "float"],
};
