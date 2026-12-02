import type { VAnimProperty, VAnimation, VKeyframe, VLayer, VScene, VDocument } from "../schema/document";
import { ease } from "./easing";
import { animationTracks, clipSide } from "./presets";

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
  clipSide: "left" | "bottom";
};

export const REST_STATE: LayerState = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0, clip: 0, clipSide: "left" };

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
 * last frame after they end; loops repeat for `iterations` (default: forever).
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
  for (const anim of layer.animations ?? []) {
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
        (s[track.property as "x" | "y" | "rotate" | "blur"] as number) += v;
      }
    }
  }
  s.opacity = Math.min(1, Math.max(0, s.opacity));
  s.blur = Math.max(0, s.blur);
  s.clip = Math.min(100, Math.max(0, s.clip));
  return s;
}

/** Time at which the last non-loop animation of a layer finishes (ms). */
export function layerEndTime(layer: Pick<VLayer, "animations">): number {
  let end = 0;
  for (const a of layer.animations ?? []) if (a.kind !== "loop") end = Math.max(end, a.start + a.duration);
  return end;
}

/** CSS transform/filter/clip for a state (used by the editor preview and the player). */
export function stateToCss(s: LayerState, scaleFactor = 1): { transform: string; opacity: string; filter: string; clipPath: string } {
  const clip = s.clip > 0 ? (s.clipSide === "bottom" ? `inset(${s.clip}% 0 0 0)` : `inset(0 ${s.clip}% 0 0)`) : "none";
  return {
    transform: `translate(${s.x * scaleFactor}px, ${s.y * scaleFactor}px) rotate(${s.rotate}deg) scale(${s.scale})`,
    opacity: String(s.opacity),
    filter: s.blur > 0 ? `blur(${s.blur * scaleFactor}px)` : "none",
    clipPath: clip,
  };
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
