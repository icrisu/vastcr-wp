import type { Payload } from "./types";
import type { Viewport } from "./viewport";

/** Scroll parallax: shifts layers with a parallax factor while their scene crosses the viewport. */
export function startParallax(root: HTMLElement, payload: Payload, viewport: Viewport) {
  const items: { el: HTMLElement; k: number; stage: HTMLElement }[] = [];
  for (const scene of payload.scenes) {
    const stage = root.querySelector<HTMLElement>(`.vx-stage[data-scene="${CSS.escape(scene.id)}"]`);
    if (!stage) continue;
    for (const l of scene.layers) {
      if (!l.parallax) continue;
      const el = stage.querySelector<HTMLElement>(`[data-layer="${CSS.escape(l.id)}"]`);
      if (el) items.push({ el, k: l.parallax, stage });
    }
  }
  viewport.watch(() => {
    const vh = viewport.height;
    for (const { el, k, stage } of items) {
      const r = stage.getBoundingClientRect();
      const p = (viewport.y(r.top) + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2); // -1..1
      el.style.translate = `0 ${(-p * k * 18).toFixed(3)}cqw`;
    }
  });
}
