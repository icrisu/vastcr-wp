import type { VEasing } from "../schema/document";

/** Cubic-bezier solver (same curve definition as CSS). */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    // Bisection fallback for robustness.
    if (Math.abs(sx(t) - x) > 1e-4) {
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 30; i++) {
        const v = sx(t);
        if (Math.abs(v - x) < 1e-6) break;
        if (v < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return sy(t);
  };
}

const CURVES: Record<VEasing, (x: number) => number> = {
  linear: (x) => x,
  ease: bezier(0.25, 0.1, 0.25, 1),
  easeIn: bezier(0.42, 0, 1, 1),
  easeOut: bezier(0, 0, 0.58, 1),
  easeInOut: bezier(0.42, 0, 0.58, 1),
  easeOutCubic: bezier(0.33, 1, 0.68, 1),
  easeInOutCubic: bezier(0.65, 0, 0.35, 1),
  easeOutQuart: bezier(0.25, 1, 0.5, 1),
  easeOutExpo: bezier(0.16, 1, 0.3, 1),
  easeInOutExpo: bezier(0.87, 0, 0.13, 1),
  easeOutBack: bezier(0.34, 1.56, 0.64, 1),
  // Critically-damped-ish spring with a small overshoot.
  spring: (x) => (x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(9 * x) * (1 - x * 0.15)),
};

export function ease(name: VEasing | undefined, x: number): number {
  return (CURVES[name ?? "linear"] ?? CURVES.linear)(Math.min(1, Math.max(0, x)));
}

/** CSS equivalents, used where the browser animates natively (scene transitions). */
export const CSS_EASING: Record<VEasing, string> = {
  linear: "linear",
  ease: "ease",
  easeIn: "ease-in",
  easeOut: "ease-out",
  easeInOut: "ease-in-out",
  easeOutCubic: "cubic-bezier(0.33,1,0.68,1)",
  easeInOutCubic: "cubic-bezier(0.65,0,0.35,1)",
  easeOutQuart: "cubic-bezier(0.25,1,0.5,1)",
  easeOutExpo: "cubic-bezier(0.16,1,0.3,1)",
  easeInOutExpo: "cubic-bezier(0.87,0,0.13,1)",
  easeOutBack: "cubic-bezier(0.34,1.56,0.64,1)",
  spring: "cubic-bezier(0.34,1.4,0.64,1)",
};
