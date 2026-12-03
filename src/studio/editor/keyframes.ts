import type { LayerState, VAnimation, VAnimProperty, VEasing, VTrack } from "@vastcr/engine/core";

/**
 * Pure keyframe edits on an animation's custom tracks. Keyframe times are 0..1 of the
 * animation; every edit returns a new animation (or null when nothing can change).
 * A "keyframe row" is all keyframes sharing one time across the tracks.
 */

const EPS = 1e-4;
const same = (a: number, b: number) => Math.abs(a - b) < EPS;
const tracksOf = (a: VAnimation): VTrack[] => structuredClone(a.tracks ?? []);

/** Distinct keyframe times, sorted. */
export function keyframeTimes(a: VAnimation): number[] {
  const out: number[] = [];
  for (const tr of a.tracks ?? []) for (const k of tr.keyframes) if (!out.some((t) => same(t, k.t))) out.push(k.t);
  return out.sort((x, y) => x - y);
}

/** Moves the row at `from` to `to`, clamped between its neighbouring rows. */
export function moveKeyframeTime(a: VAnimation, from: number, to: number): { anim: VAnimation; t: number } | null {
  const times = keyframeTimes(a);
  const i = times.findIndex((t) => same(t, from));
  if (i < 0) return null;
  const lo = i > 0 ? times[i - 1] + 0.005 : 0;
  const hi = i < times.length - 1 ? times[i + 1] - 0.005 : 1;
  const t = Math.round(Math.min(hi, Math.max(lo, to)) * 10000) / 10000;
  if (same(t, from)) return null;
  const tracks = tracksOf(a).map((tr) => ({ ...tr, keyframes: tr.keyframes.map((k) => (same(k.t, from) ? { ...k, t } : k)) }));
  return { anim: { ...a, tracks }, t };
}

/** Adds a row at `t` on every track, with the values the motion has there now (nothing jumps). */
export function addKeyframeAt(a: VAnimation, t: number, sample: (t: number) => LayerState): VAnimation | null {
  t = Math.round(Math.min(1, Math.max(0, t)) * 10000) / 10000;
  if (!a.tracks?.length || keyframeTimes(a).some((x) => same(x, t))) return null;
  const s = sample(t);
  const tracks = tracksOf(a).map((tr) => {
    const value = Math.round((s[tr.property as keyof LayerState] as number) * 1000) / 1000;
    const keyframes = [...tr.keyframes, { t, value }].sort((x, y) => x.t - y.t);
    return { ...tr, keyframes };
  });
  return { ...a, tracks };
}

/** Removes the row at `t` (a track always keeps at least one keyframe). */
export function removeKeyframeAt(a: VAnimation, t: number): VAnimation | null {
  let changed = false;
  const tracks = tracksOf(a).map((tr) => {
    if (tr.keyframes.length <= 1) return tr;
    const keyframes = tr.keyframes.filter((k) => !same(k.t, t));
    if (keyframes.length !== tr.keyframes.length && keyframes.length) changed = true;
    return keyframes.length ? { ...tr, keyframes } : tr;
  });
  return changed ? { ...a, tracks } : null;
}

/** Sets one property's value in the row at `t` (adds the keyframe to that track if missing). */
export function setKeyframeValue(a: VAnimation, t: number, property: VAnimProperty, value: number): VAnimation {
  const tracks = tracksOf(a).map((tr) => {
    if (tr.property !== property) return tr;
    const has = tr.keyframes.some((k) => same(k.t, t));
    const keyframes = has ? tr.keyframes.map((k) => (same(k.t, t) ? { ...k, value } : k)) : [...tr.keyframes, { t, value }].sort((x, y) => x.t - y.t);
    return { ...tr, keyframes };
  });
  return { ...a, tracks };
}

/** Easing INTO the row at `t` (the segment that ends at it), for every track. */
export function setKeyframeEasing(a: VAnimation, t: number, easing: VEasing | undefined): VAnimation {
  const tracks = tracksOf(a).map((tr) => ({ ...tr, keyframes: tr.keyframes.map((k) => (same(k.t, t) ? { ...k, easing } : k)) }));
  return { ...a, tracks };
}

/** Resting value of a property (offsets rest at 0; scale and opacity at 1). */
export const restValue = (p: VAnimProperty) => (p === "scale" || p === "opacity" ? 1 : 0);

/** Adds a track for `property`, flat at its rest value on every existing row. */
export function addTrack(a: VAnimation, property: VAnimProperty): VAnimation | null {
  if ((a.tracks ?? []).some((tr) => tr.property === property) || (a.tracks?.length ?? 0) >= 9) return null;
  const times = keyframeTimes(a);
  const keyframes = (times.length ? times : [0, 1]).map((t) => ({ t, value: restValue(property) }));
  return { ...a, tracks: [...tracksOf(a), { property, keyframes }] };
}

export function removeTrack(a: VAnimation, property: VAnimProperty): VAnimation | null {
  const tracks = (a.tracks ?? []).filter((tr) => tr.property !== property);
  return tracks.length && tracks.length !== a.tracks?.length ? { ...a, tracks: structuredClone(tracks) } : null;
}
