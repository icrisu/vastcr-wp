import type { VAnimation, VTrack } from "../schema/document";

/**
 * Two beats on one layer (In, Out, In): an opening beat, often a close-up, then the layout
 * beat where the layer enters at its real position. The layer must end visible: reduced
 * motion and no-JS visitors see its resting frame, and a hovered slide stays on its last one.
 */

/** Keyframes of a close-up: fades in `scale` times larger and holds there, still easing closer. */
export const closeUp = (scale: number): VTrack[] => [
  { property: "opacity", keyframes: [{ t: 0, value: 0 }, { t: 0.4, value: 1 }, { t: 1, value: 1 }] },
  { property: "scale", keyframes: [{ t: 0, value: scale * 0.92 }, { t: 1, value: scale, easing: "easeOutCubic" }] },
];

/**
 * Chains an entrance, an exit and a second entrance. `first` keeps its own start; `exit`
 * starts `hold` ms after it ends and `second` right after the exit. For split text, add the
 * stagger of the last letter (`stagger × (letters − 1)`) to `hold`, and give the exit's in `gap`.
 */
export function beats(first: VAnimation, hold: number, exit: VAnimation, second: VAnimation, gap = 0): [VAnimation, VAnimation, VAnimation] {
  const out = { ...exit, start: first.start + first.duration + hold };
  return [first, out, { ...second, start: out.start + out.duration + gap }];
}
