import { _n, sprintf } from "@wordpress/i18n";
import { countUnits, layerTexts, splitEnd, type VAnimation, type VLayer, type VScene } from "@vastcr/engine/core";
import { currentScene, useEditor } from "../store";

/** Scene length limits of the document schema (ms). */
export const MIN_SCENE = 500;
export const MAX_SCENE = 600_000;

export const clampSceneLength = (ms: number) => Math.min(MAX_SCENE, Math.max(MIN_SCENE, Math.round(ms)));

type Motions = Pick<VScene, "layers">;

/** When every entrance, exit and emphasis ends, staggered letters and words included. Loops have no end. */
function motionEnds(scene: Motions): number[] {
  const endOf = (l: VLayer, a: VAnimation) => splitEnd(a, a.split ? countUnits(layerTexts(l), a.split.by) : 0);
  return scene.layers.flatMap((l) => (l.animations ?? []).filter((a) => a.kind !== "loop").map((a) => endOf(l, a)));
}

/** When the last motion ends (ms), 0 without motions. */
export const motionEnd = (scene: Motions) => motionEnds(scene).reduce((max, end) => Math.max(max, end), 0);

/** How many motions are still running when a scene of this length ends. */
export const motionsPastEnd = (scene: Motions, duration: number) => motionEnds(scene).filter((end) => end > duration).length;

/** Says so when a shorter scene cuts into more motions than it did at length `from`. */
export function warnCutMotions(from: number) {
  const s = useEditor.getState();
  const scene = currentScene(s);
  if (!scene) return;
  const cut = motionsPastEnd(scene, scene.duration);
  if (cut <= motionsPastEnd(scene, from)) return;
  s.notify("info", sprintf(_n("%d motion runs past the end of the scene. Double-click the scene end in the timeline to fit.", "%d motions run past the end of the scene. Double-click the scene end in the timeline to fit.", cut, "vastcr"), cut));
}

/**
 * Sets the current scene's length. Motions keep their times, so lengthening it again loses nothing.
 * Pass `coalesce` while a gesture is running: its steps undo together and the notice is left to the caller.
 */
export function setSceneLength(ms: number, coalesce?: string) {
  const s = useEditor.getState();
  const scene = currentScene(s);
  if (!scene) return;
  const from = scene.duration;
  const duration = clampSceneLength(ms);
  if (duration === from) return;
  if (!s.dispatch([{ op: "updateScene", sceneId: scene.id, patch: { duration } }], "Scene length", coalesce ? { coalesce } : undefined)) return;
  if (s.playhead > duration) s.setPlayhead(duration);
  if (!coalesce) warnCutMotions(from);
}
