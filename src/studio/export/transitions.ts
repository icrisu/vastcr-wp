import type { VScene } from "@vastcr/engine/core";
import { ease } from "@vastcr/engine/core";
import { CANVAS_FILTER } from "./canvas";

type Transition = NonNullable<VScene["transition"]>;
type Dir = { x: number; y: number };

/** Where the incoming scene starts from: "left" (default) moves left, i.e. enters from the right. */
export function transitionDir(direction: Transition["direction"]): Dir {
  switch (direction) {
    case "right":
      return { x: -1, y: 0 };
    case "up":
      return { x: 0, y: 1 };
    case "down":
      return { x: 0, y: -1 };
    default:
      return { x: 1, y: 0 };
  }
}

/** Eased progress (0..1) of a transition `local` ms after the incoming scene starts. */
export function transitionProgress(tr: Transition, local: number): number {
  return ease(tr.easing ?? "easeInOutCubic", tr.duration > 0 ? local / tr.duration : 1);
}

export type TransitionFrame = { alpha: number; dx: number; dy: number; scale: number; blur: number; clip: { x: number; y: number; w: number; h: number } | null };

/**
 * State of the incoming scene, the same five types as the website player (src/player/index.ts
 * transitionIn): the outgoing scene stays still underneath.
 */
export function transitionFrame(type: Transition["type"], p: number, dir: Dir, w: number, h: number): TransitionFrame {
  const f: TransitionFrame = { alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0, clip: null };
  const q = 1 - p;
  switch (type) {
    case "slide":
      f.dx = dir.x * w * q;
      f.dy = dir.y * h * q;
      break;
    case "zoom":
      f.alpha = p;
      f.scale = 1 + 0.08 * q;
      break;
    case "wipe": {
      const cw = dir.x ? w * p : w;
      const ch = dir.y ? h * p : h;
      f.clip = { x: dir.x > 0 ? w - cw : 0, y: dir.y > 0 ? h - ch : 0, w: cw, h: ch };
      break;
    }
    case "blur":
      f.alpha = p;
      f.blur = 18 * q;
      break;
    default:
      f.alpha = p;
  }
  return f;
}

/** Composites `next` over `prev` (both full output frames) into `out`. */
export function drawTransition(out: CanvasRenderingContext2D, prev: CanvasImageSource, next: CanvasImageSource, tr: Transition, local: number, blurScale: number) {
  const { width: w, height: h } = out.canvas;
  const p = transitionProgress(tr, local);
  const f = transitionFrame(tr.type, p, transitionDir(tr.direction), w, h);
  out.save();
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.globalAlpha = 1;
  out.drawImage(prev, 0, 0);
  if (f.clip) {
    out.beginPath();
    out.rect(f.clip.x, f.clip.y, f.clip.w, f.clip.h);
    out.clip();
  }
  out.globalAlpha = f.alpha;
  if (f.blur > 0.3 && CANVAS_FILTER) out.filter = `blur(${f.blur * blurScale}px)`;
  out.translate(w / 2 + f.dx, h / 2 + f.dy);
  out.scale(f.scale, f.scale);
  out.drawImage(next, -w / 2, -h / 2);
  out.restore();
}
