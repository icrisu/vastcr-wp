import type { CursorPayload, Payload } from "./types";

/**
 * Cursor interactions on the website (layer.interact.cursor), only for a fine pointer that
 * can hover and without reduced motion. Each effect writes CSS variables that the
 * renderer's rules map onto the `translate` / `rotate` properties; CSS transitions do
 * the smoothing, so there is no animation loop here.
 *   depth    — moves against the pointer across the whole stage (mouse parallax)
 *   magnetic — pulled toward the pointer when it comes near
 *   tilt     — turns in 3D toward the pointer while hovered
 */
export function startInteract(root: HTMLElement, payload: Payload) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const items: { el: HTMLElement; c: CursorPayload }[] = [];
  for (const scene of payload.scenes)
    for (const l of scene.layers) {
      if (!l.cursor) continue;
      const el = root.querySelector<HTMLElement>(`[data-layer="${CSS.escape(l.id)}"]`);
      if (!el) continue;
      if (l.cursor.kind === "tilt" && el.parentElement) el.parentElement.style.perspective = "1200px";
      items.push({ el, c: l.cursor });
    }
  if (!items.length) return;

  let raf = 0;
  let px = 0;
  let py = 0;
  const update = () => {
    raf = 0;
    const W = root.clientWidth || 1;
    const u = (base: number) => `${((base / payload.base) * 100).toFixed(3)}cqw`;
    for (const { el, c } of items) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (c.kind === "depth") {
        const sr = root.getBoundingClientRect();
        const dx = (px - sr.left) / W - 0.5;
        const dy = (py - sr.top) / (sr.height || 1) - 0.5;
        el.style.setProperty("--vx-mx", u(-dx * 60 * c.strength));
        el.style.setProperty("--vx-my", u(-dy * 60 * c.strength));
      } else if (c.kind === "magnetic") {
        const reach = Math.max(r.width, r.height) * 0.9;
        const dx = px - cx;
        const dy = py - cy;
        const near = Math.hypot(dx, dy) < reach;
        // Screen px → base px (the variables are in base units like every other length).
        const k = payload.base / W;
        el.style.setProperty("--vx-mx", near ? u(dx * 0.35 * c.strength * k) : "0px");
        el.style.setProperty("--vx-my", near ? u(dy * 0.35 * c.strength * k) : "0px");
      } else {
        const inside = px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
        if (!inside) {
          el.style.setProperty("--vx-tilt", "0 0 1 0deg");
          continue;
        }
        const rx = -((py - r.top) / r.height - 0.5); // rotate around X: top edge toward viewer
        const ry = (px - r.left) / r.width - 0.5;
        const ang = Math.hypot(rx, ry) * 24 * c.strength;
        el.style.setProperty("--vx-tilt", ang > 0.01 ? `${rx.toFixed(3)} ${ry.toFixed(3)} 0 ${ang.toFixed(2)}deg` : "0 0 1 0deg");
      }
    }
  };
  root.addEventListener("pointermove", (e) => {
    px = e.clientX;
    py = e.clientY;
    if (!raf) raf = requestAnimationFrame(update);
  });
  root.addEventListener("pointerleave", () => {
    for (const { el } of items) {
      el.style.setProperty("--vx-mx", "0px");
      el.style.setProperty("--vx-my", "0px");
      el.style.setProperty("--vx-tilt", "0 0 1 0deg");
    }
  });
}
