import type { VAnimation } from "../schema/document";

/**
 * Sequences of entrances and exits on one layer (In, Out, In, ...).
 *
 * An entrance hides the layer until it starts and an exit hides it after it ends. Applied to the
 * whole scene, a second entrance would hide the first one, and the exit would hide the second.
 * So a layer's motions are grouped, in time order, into "appearances": a new one begins when an
 * entrance follows an exit, and entrances/exits only count during their own appearance.
 */

/** Runtime only, never saved: the motion counts while `from <= t < until` (scene time, ms). */
export type TimedAnimation = VAnimation & { from?: number; until?: number };

/** A layer's entrances and exits in time order (an entrance first when both start together). */
export function motionSequence<A extends VAnimation>(animations: A[]): A[] {
  return animations
    .filter((a) => a.kind === "in" || a.kind === "out")
    .sort((a, b) => a.start - b.start || (a.kind === b.kind ? 0 : a.kind === "in" ? -1 : 1));
}

/**
 * Adds each motion's appearance (`from`/`until`), keeping the stored order. Pass all motions of a
 * layer, split ones included; the result can then be filtered or staggered safely, because motions
 * that already have their appearance are returned unchanged.
 */
export function withAppearances(animations: TimedAnimation[]): TimedAnimation[] {
  if (animations.every((a) => a.from !== undefined)) return animations;
  const sequence = motionSequence(animations);
  const starts = [-Infinity];
  const index = new Map<VAnimation, number>();
  sequence.forEach((a, i) => {
    if (i && a.kind === "in" && sequence[i - 1].kind === "out") starts.push(a.start);
    index.set(a, starts.length - 1);
  });
  return animations.map((a) => {
    const i = index.get(a);
    // Loops and emphasis run across appearances.
    return i === undefined ? { ...a, from: -Infinity, until: Infinity } : { ...a, from: starts[i], until: starts[i + 1] ?? Infinity };
  });
}
