import type { VAnimProperty, VAnimation, VKeyframe, VLayer, VScene, VDocument } from "../schema/document";
import { ease } from "./easing";
import { animationTracks, clipSide, type ClipSide } from "./presets";
import { withAppearances } from "./sequence";
import { countUnits, layerTexts, splitEnd } from "./split";

/** Visual state of a layer at a point in time, relative to its resting frame. */
export type LayerState = {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
  blur: number;
  /** Percent of the layer hidden by the reveal mask (0 = fully visible). */
  clip: number;
  clipSide: ClipSide;
  /** Horizontal skew (deg). */
  skewX: number;
  /** 3D turn around the vertical axis (deg), drawn with perspective. */
  rotateY: number;
};

export const REST_STATE: LayerState = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0, clip: 0, clipSide: "left", skewX: 0, rotateY: 0 };

/** Perspective used for rotateY, as a multiple of the base artboard width. */
export const PERSPECTIVE = 1.2;

const MULTIPLICATIVE = new Set<VAnimProperty>(["scale", "opacity"]);

function sampleKeyframes(kfs: VKeyframe[], p: number, fallbackEasing: VAnimation["easing"]): number {
  if (kfs.length === 1) return kfs[0].value;
  if (p <= kfs[0].t) return kfs[0].value;
  const last = kfs[kfs.length - 1];
  if (p >= last.t) return last.value;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (p >= a.t && p <= b.t) {
      const span = b.t - a.t || 1;
      const local = ease(b.easing ?? (kfs.length > 2 ? "easeInOut" : fallbackEasing), (p - a.t) / span);
      return a.value + (b.value - a.value) * local;
    }
  }
  return last.value;
}

/**
 * Progress (0..1) of an animation at scene time `t`, or null when it has no effect.
 * In-animations hold their first frame before they start; out-animations hold their
 * last frame after they end, both only within their appearance (see core/sequence.ts);
 * loops repeat for `iterations` (default: forever).
 */
export function animationProgress(anim: VAnimation, t: number): number | null {
  const local = t - anim.start;
  if (anim.kind === "loop") {
    if (local < 0) return 0;
    const iter = Math.floor(local / anim.duration);
    if (anim.iterations && iter >= anim.iterations) return 1;
    return (local % anim.duration) / anim.duration;
  }
  if (local < 0) return anim.kind === "in" ? 0 : null;
  if (local >= anim.duration) return anim.kind === "out" || anim.kind === "in" ? 1 : null;
  return local / anim.duration;
}

/** Samples a layer's animated state at scene time `t` (ms). Pure and deterministic. */
export function sampleLayer(layer: Pick<VLayer, "animations">, t: number): LayerState {
  const s: LayerState = { ...REST_STATE };
  for (const anim of withAppearances(layer.animations ?? [])) {
    if (anim.split) continue; // applied per word/letter, see core/split.ts
    if (t < anim.from! || t >= anim.until!) continue; // belongs to another appearance
    const p = animationProgress(anim, t);
    if (p === null) continue;
    for (const track of animationTracks(anim)) {
      // Linear progress here; per-segment easing is applied inside sampleKeyframes.
      const v = sampleKeyframes(track.keyframes, anim.kind === "loop" ? p : p, anim.easing);
      if (track.property === "clip") {
        s.clip = Math.max(s.clip, v);
        s.clipSide = clipSide(anim);
      } else if (MULTIPLICATIVE.has(track.property)) {
        s[track.property as "scale" | "opacity"] *= v;
      } else {
        (s[track.property as "x" | "y" | "rotate" | "blur" | "skewX" | "rotateY"] as number) += v;
      }
    }
  }
  s.opacity = Math.min(1, Math.max(0, s.opacity));
  s.blur = Math.max(0, s.blur);
  s.clip = Math.min(100, Math.max(0, s.clip));
  return s;
}

/** Time at which the last non-loop animation of a layer finishes (ms), split text included. */
export function layerEndTime(layer: Pick<VLayer, "animations"> & Partial<Pick<VLayer, "type">>): number {
  let end = 0;
  const texts = layer.type ? layerTexts(layer as VLayer) : [];
  for (const a of layer.animations ?? []) {
    if (a.kind === "loop") continue;
    end = Math.max(end, a.split ? splitEnd(a, countUnits(texts, a.split.by)) : a.start + a.duration);
  }
  return end;
}

/** The reveal mask as `inset()` percentages [top, right, bottom, left]. */
export function clipInsets(s: Pick<LayerState, "clip" | "clipSide">): [number, number, number, number] {
  if (s.clip <= 0) return [0, 0, 0, 0];
  if (s.clipSide === "bottom") return [s.clip, 0, 0, 0];
  if (s.clipSide === "top") return [0, 0, s.clip, 0];
  return [0, s.clip, 0, 0];
}

/** The reveal mask as a rectangle in a w×h layer box. */
export function clipBox(s: Pick<LayerState, "clip" | "clipSide">, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const [t, r, b, l] = clipInsets(s).map((v) => v / 100);
  return { x: w * l, y: h * t, w: w * (1 - l - r), h: h * (1 - t - b) };
}

/**
 * CSS transform list for a state. `u` converts artboard px to a CSS length.
 * skewX/rotateY are only emitted when `threeD` is set, so plain 2D motion keeps
 * its flat (and cheaper) transform; callers animating a series pass the same flag
 * for every frame so the function lists match.
 */
export function stateTransform(s: LayerState, u: (px: number) => string, threeD = s.skewX !== 0 || s.rotateY !== 0, perspective?: string): string {
  const base = `translate(${u(s.x)}, ${u(s.y)}) rotate(${+s.rotate.toFixed(3)}deg) scale(${+s.scale.toFixed(4)})`;
  if (!threeD) return base;
  return `${perspective ? `perspective(${perspective}) ` : ""}${base} rotateY(${+s.rotateY.toFixed(3)}deg) skewX(${+s.skewX.toFixed(3)}deg)`;
}

/** CSS transform/filter/clip for a state (used by the editor preview). */
export function stateToCss(s: LayerState, scaleFactor = 1, baseWidth = 1440): { transform: string; opacity: string; filter: string; clipPath: string } {
  const [t, r, b, l] = clipInsets(s);
  return {
    transform: stateTransform(s, (px) => `${px * scaleFactor}px`, undefined, `${baseWidth * PERSPECTIVE * scaleFactor}px`),
    opacity: String(s.opacity),
    filter: s.blur > 0 ? `blur(${s.blur * scaleFactor}px)` : "none",
    clipPath: s.clip > 0 ? `inset(${t}% ${r}% ${b}% ${l}%)` : "none",
  };
}

/**
 * The same motion as a 2D matrix for canvas renderers (video export). rotateY is
 * projected as a horizontal squeeze (cos θ), which matches the perspective CSS within
 * a few px for the angles presets use; skewX is exact.
 */
export function stateMatrix2D(s: LayerState, w: number, h: number, k: number): [number, number, number, number, number, number] {
  const rad = (s.rotate * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = s.scale * Math.cos((s.rotateY * Math.PI) / 180);
  const sy = s.scale;
  const tk = Math.tan((s.skewX * Math.PI) / 180);
  // M = T(w/2 + x, h/2 + y) · R · S(sx, sy) · K(tk) · T(-w/2, -h/2)
  const a = cos * sx;
  const b = sin * sx;
  const c = cos * sx * tk - sin * sy;
  const d = sin * sx * tk + cos * sy;
  const e = w / 2 + s.x * k - (a * w) / 2 - (c * h) / 2;
  const f = h / 2 + s.y * k - (b * w) / 2 - (d * h) / 2;
  return [a, b, c, d, e, f];
}

/** Scene start offsets and total duration on the project timeline (video / slider autoplay). */
export function sceneTimeline(doc: Pick<VDocument, "scenes">): { starts: number[]; total: number } {
  const starts: number[] = [];
  let acc = 0;
  for (const scene of doc.scenes) {
    starts.push(acc);
    acc += scene.duration;
  }
  return { starts, total: acc };
}

/** Which scene is active at project time `t`, and the local scene time. */
export function sceneAt(doc: Pick<VDocument, "scenes">, t: number): { index: number; scene: VScene; local: number } {
  const { starts } = sceneTimeline(doc);
  let index = 0;
  for (let i = 0; i < starts.length; i++) if (t >= starts[i]) index = i;
  return { index, scene: doc.scenes[index], local: t - starts[index] };
}

/**
 * Pre-samples a layer into evenly spaced states (for the WAAPI player and the video
 * exporter). Sampling with the same function everywhere keeps preview, website and
 * export frame-identical.
 */
export function sampleLayerSeries(layer: Pick<VLayer, "animations">, duration: number, fps = 30): LayerState[] {
  const frames = Math.max(2, Math.ceil((duration / 1000) * fps) + 1);
  const out: LayerState[] = [];
  for (let i = 0; i < frames; i++) out.push(sampleLayer(layer, (i / (frames - 1)) * duration));
  return out;
}
