import { countUnits, layerTexts, motionSequence, newId, splitEnd, type VAnimation, type VLayer, type VScene } from "@vastcr/engine/core";

/** Pause between the last motion and the one added after it (ms). */
const GAP = 200;
/** Where a layer's first entrance starts (ms). */
const FIRST_IN = 400;

const DEFAULTS = {
  in: { preset: "slideUp", duration: 1000, easing: "easeOutExpo" },
  out: { preset: "fadeOut", duration: 600, easing: "easeOutExpo" },
  loop: { preset: "float", duration: 4000, easing: "easeInOut" },
} as const;

export type MotionPlan = {
  animation: VAnimation;
  /** New scene length, when the motion does not fit in the current one. */
  sceneDuration?: number;
  /** The motion it would directly follow, when that one is of the same kind. */
  repeats?: VAnimation;
};

/**
 * The motion a "+ In / Out / Loop" button adds. Entrances and exits continue the layer's
 * sequence: they go after the last one in time, not after the last one added.
 */
export function planMotion(layer: VLayer, scene: Pick<VScene, "duration">, kind: keyof typeof DEFAULTS): MotionPlan {
  const make = (start: number): VAnimation => ({ id: newId("a"), kind, intensity: 1, start: Math.max(0, start), ...DEFAULTS[kind] });
  const { duration } = DEFAULTS[kind];
  if (kind === "loop") return { animation: make(0) };

  const sequence = motionSequence(layer.animations ?? []);
  const last = sequence.at(-1);
  if (kind === "in" && !sequence.some((a) => a.kind === "in")) {
    // The layer's missing entrance: near the start, before its first exit if there is room.
    const start = Math.min(FIRST_IN, (sequence[0]?.start ?? scene.duration) - duration);
    if (!last || start >= 0) return { animation: make(start) };
  }
  const nearEnd = kind === "out" ? scene.duration - 700 : 0;
  if (!last) return { animation: make(nearEnd) };

  const endOf = (a: VAnimation) => splitEnd(a, a.split ? countUnits(layerTexts(layer), a.split.by) : 0);
  const after = Math.ceil((Math.max(...sequence.map(endOf)) + GAP) / 50) * 50;
  const animation = make(Math.max(nearEnd, after));
  const end = animation.start + duration;
  return { animation, sceneDuration: end > scene.duration ? end : undefined, repeats: last.kind === kind ? last : undefined };
}
