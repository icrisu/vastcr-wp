
import { colorResolver, drawEffect, CANVAS_FX, type DrawEnv, type EffectLayer } from "../shared/effects";
import type { FxPayload, Payload } from "./types";

/**
 * Effect layers on the website (loaded only when a project has one).
 * Canvas kinds are drawn with the same stateless drawers as Studio and video export; the
 * loop runs only while the canvas is on screen and its slide is shown. Reduced motion
 * draws one still frame. Before/after sliders work with pointer, touch and keyboard.
 */
export function startEffects(root: HTMLElement, payload: Payload, staticMotion: boolean) {
  for (const scene of payload.scenes) {
    for (const l of scene.layers) {
      if (!l.fx) continue;
      const host = root.querySelector<HTMLElement>(`[data-layer="${CSS.escape(l.id)}"]`);
      if (!host) continue;
      if (l.fx.fx.kind === "beforeAfter") wireCompare(host);
      else if (CANVAS_FX.has(l.fx.fx.kind)) {
        const canvas = host.querySelector<HTMLCanvasElement>("canvas.vx-fx");
        if (canvas) runCanvas(root, canvas, l.id, l.fx, payload.base, staticMotion);
      }
    }
  }
}

function runCanvas(root: HTMLElement, c: HTMLCanvasElement, id: string, p: FxPayload, base: number, still: boolean) {
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const layer = { id, type: "effect", assetIds: p.assetIds, fx: p.fx } as unknown as EffectLayer;
  const images: DrawEnv["images"] = new Map();
  const env: DrawEnv = { color: colorResolver(c), images, font: () => p.font ?? "sans-serif" };
  const t0 = performance.now();
  let raf = 0;
  let onScreen = false;

  const frame = (t: number) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(c.clientWidth * dpr));
    const h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    drawEffect(ctx, layer, t, w, h, (root.clientWidth * dpr) / base, env);
  };
  const tick = () => {
    raf = 0;
    // Slides that are not shown are visibility:hidden; skip their work.
    if (!onScreen || (c.checkVisibility && !c.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions))) return;
    frame(performance.now() - t0);
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (still) frame(0);
    else if (!raf) raf = requestAnimationFrame(tick);
  };

  for (const [assetId, src] of Object.entries(p.img ?? {})) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      images.set(assetId, img);
      if (still) frame(0);
    };
    img.src = src;
  }
  if (p.fx.kind === "marquee" && p.font && document.fonts?.ready) void document.fonts.ready.then(() => still && frame(0));

  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen) start();
  }).observe(c);
  new ResizeObserver(() => (still ? frame(0) : start())).observe(c);
  // A slide becoming active changes visibility, not intersection: restart on slide changes.
  root.addEventListener("vx:slide", start);
}

function wireCompare(host: HTMLElement) {
  const box = host.querySelector<HTMLElement>(".vx-ba");
  const handle = box?.querySelector<HTMLElement>(".vx-ba__handle");
  if (!box || !handle) return;
  let pos = parseFloat(getComputedStyle(box).getPropertyValue("--vx-ba")) || 50;
  const set = (v: number) => {
    pos = Math.max(0, Math.min(100, v));
    box.style.setProperty("--vx-ba", `${pos}%`);
    handle.setAttribute("aria-valuenow", String(Math.round(pos)));
  };
  const fromPointer = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    set(((e.clientX - r.left) / r.width) * 100);
  };
  box.addEventListener("pointerdown", (e) => {
    box.setPointerCapture(e.pointerId);
    fromPointer(e);
    handle.focus({ preventScroll: true });
  });
  box.addEventListener("pointermove", (e) => {
    if (box.hasPointerCapture(e.pointerId)) fromPointer(e);
  });
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 2;
    const next = { ArrowLeft: pos - step, ArrowDown: pos - step, ArrowRight: pos + step, ArrowUp: pos + step, Home: 0, End: 100 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation(); // keep slider arrow keys from changing slides
    set(next);
  });
}

