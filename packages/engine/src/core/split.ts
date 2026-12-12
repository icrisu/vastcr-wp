import type { VAnimation, VLayer } from "../schema/document";
import { withAppearances } from "./sequence";

/**
 * Split-text motion ("by letter", "by word", typewriter).
 *
 * A text layer's animation with `split` set is not applied to the layer box: it is applied
 * to every unit (word or letter) with a per-unit start offset. Every renderer (Studio's
 * StageView, the website player, the video exporter) tokenizes the SAME text-node strings
 * with `splitTokens`, so unit indices line up everywhere, and derives each unit's motion with
 * `unitAnimation`, so timing is identical.
 */

export type SplitBy = NonNullable<VAnimation["split"]>["by"];
export type Token = { text: string; unit: boolean };

/** Words and the whitespace between them; letters are then units inside each word. */
export function splitTokens(text: string, by: SplitBy): Token[] {
  const out: Token[] = [];
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) out.push({ text: part, unit: false });
    else if (by === "words") out.push({ text: part, unit: true });
    // Array.from keeps surrogate pairs (emoji) together.
    else for (const ch of Array.from(part)) out.push({ text: ch, unit: true });
  }
  return out;
}

/** Number of units in a list of strings (paragraph runs, DOM text nodes) taken in order. */
export function countUnits(texts: string[], by: SplitBy): number {
  let n = 0;
  for (const t of texts) for (const tok of splitTokens(t, by)) if (tok.unit) n++;
  return n;
}

/** All text of a text layer in render order (paragraphs → runs). */
export function layerTexts(layer: VLayer): string[] {
  return layer.type === "text" ? layer.paragraphs.flatMap((p) => p.runs.map((r) => r.text)) : [];
}

/** Deterministic 32-bit PRNG (mulberry32). Same seed → same sequence on every device. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, for seeding. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Rank (0..count-1) of each unit in the reveal order. */
export function unitOrder(count: number, order: NonNullable<VAnimation["split"]>["order"], seed: number): number[] {
  const idx = Array.from({ length: count }, (_, i) => i);
  switch (order) {
    case "reverse":
      return idx.map((i) => count - 1 - i);
    case "center": {
      const mid = (count - 1) / 2;
      return idx.map((i) => Math.round(Math.abs(i - mid)));
    }
    case "edges": {
      const mid = (count - 1) / 2;
      return idx.map((i) => Math.round(mid - Math.abs(i - mid)));
    }
    case "random": {
      const rnd = prng(seed);
      const perm = idx.slice();
      for (let i = perm.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [perm[i], perm[j]] = [perm[j], perm[i]];
      }
      const rank = new Array<number>(count);
      perm.forEach((u, r) => (rank[u] = r));
      return rank;
    }
    default:
      return idx;
  }
}

/**
 * The animation of unit `index` out of `count`. For a typewriter each unit appears
 * instantly and the units are spread over the animation's duration; otherwise each unit
 * plays the full animation, started `stagger` ms after the previous one in the order.
 */
export function unitAnimations(anim: VAnimation, count: number, seedKey: string): VAnimation[] {
  const split = anim.split;
  if (!split || count <= 0) return [];
  const rank = unitOrder(count, split.order, hashSeed(seedKey + anim.id));
  if (split.typewriter) {
    const step = anim.duration / count;
    return rank.map((r) => ({
      ...anim,
      split: undefined,
      kind: "in" as const,
      preset: undefined,
      start: anim.start + r * step,
      duration: 16,
      easing: "linear" as const,
      tracks: [{ property: "opacity" as const, keyframes: [{ t: 0, value: 0 }, { t: 1, value: 1 }] }],
    }));
  }
  return rank.map((r) => ({ ...anim, split: undefined, start: anim.start + r * split.stagger }));
}

/** Split animations apply to units, not to the layer box. */
export const isSplit = (a: VAnimation) => !!a.split;

/** End time of a split animation (its last unit finishes). */
export function splitEnd(anim: VAnimation, count: number): number {
  if (!anim.split) return anim.start + anim.duration;
  if (anim.split.typewriter) return anim.start + anim.duration;
  return anim.start + Math.max(0, count - 1) * anim.split.stagger + anim.duration;
}

export type SplitPlan = {
  by: SplitBy;
  count: number;
  /** Per unit, the derived animations of every split animation on the layer. */
  units: VAnimation[][];
};

/**
 * How a text layer splits, or null when none of its animations is split. All split
 * animations of a layer share the first one's unit kind (one DOM structure per layer).
 */
export function splitPlan(layer: VLayer, texts: string[] = layerTexts(layer)): SplitPlan | null {
  if (layer.type !== "text") return null;
  // Appearances come from all motions of the layer, so units follow whole-box exits and entrances too.
  const split = withAppearances(layer.animations ?? []).filter(isSplit);
  if (!split.length) return null;
  const by = split[0].split!.by;
  const count = Math.min(countUnits(texts, by), MAX_UNITS);
  if (!count) return null;
  const units: VAnimation[][] = Array.from({ length: count }, () => []);
  for (const a of split) unitAnimations({ ...a, split: { ...a.split!, by } }, count, layer.id).forEach((ua, i) => units[i].push(ua));
  return { by, count, units };
}

/** Units beyond this are left unsplit (they stay static) to keep pages and exports fast. */
export const MAX_UNITS = 400;
