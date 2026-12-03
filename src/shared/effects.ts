import { prng, type VLayer } from "@vastcr/engine/core";

/**
 * Canvas effects shared by Studio (StageView), the website player and the video exporter.
 *
 * Every drawer is STATELESS: the picture is a pure function of (config, time, box size), so
 * scrubbing, the live site and the exported video agree frame for frame. Randomness comes
 * from the engine's seeded PRNG, never Math.random.
 *
 * Units: `w`/`h` are the box in canvas px; `k` is canvas px per base-artboard px (so speeds,
 * sizes and font sizes given in artboard px scale with the stage).
 */

export type EffectLayer = Extract<VLayer, { type: "effect" }>;
type Fx<K extends EffectLayer["fx"]["kind"]> = Extract<EffectLayer["fx"], { kind: K }>;

export type DrawEnv = {
  /** Resolves brand tokens (`var(--vx-…)`) to concrete colours. */
  color: (c: string) => string;
  /** Loaded images by asset id (filmstrip). Missing entries are skipped. */
  images: Map<string, CanvasImageSource & { width: number; height: number }>;
  /** CSS font-family stack for a bundled family (same fallbacks as the DOM text). */
  font: (family: string) => string;
};

/** Effect kinds drawn on a canvas (the rest are DOM). */
export const CANVAS_FX = new Set(["particles", "gradientFlow", "marquee", "filmstrip"]);
export const isCanvasFx = (l: VLayer): l is EffectLayer => l.type === "effect" && CANVAS_FX.has(l.fx.kind);

export function drawEffect(ctx: CanvasRenderingContext2D, layer: EffectLayer, t: number, w: number, h: number, k: number, env: DrawEnv) {
  ctx.clearRect(0, 0, w, h);
  const fx = layer.fx;
  switch (fx.kind) {
    case "particles":
      return drawParticles(ctx, fx, t, w, h, k, env);
    case "gradientFlow":
      return drawGradientFlow(ctx, fx, t, w, h, env);
    case "marquee":
      return drawMarquee(ctx, fx, t, w, h, k, env);
    case "filmstrip":
      return drawFilmstrip(ctx, fx, layer.assetIds, t, w, h, k, env);
  }
}

/* ---------------------------------------------------------------- particles */

type Kind = Fx<"particles">["preset"];
/** Per preset: count per 1440×900, size range (px), fall speed (px/s, +down), drift, sway, shape. */
const P: Record<Kind, { n: number; r: [number, number]; vy: [number, number]; vx: number; sway: number; shape: "dot" | "soft" | "rect" | "line" | "star"; alpha: [number, number]; twinkle?: boolean }> = {
  snow: { n: 140, r: [1.5, 4.5], vy: [30, 80], vx: 0, sway: 18, shape: "soft", alpha: [0.6, 1] },
  dust: { n: 90, r: [0.8, 2.2], vy: [-6, 6], vx: 8, sway: 10, shape: "dot", alpha: [0.25, 0.7], twinkle: true },
  bokeh: { n: 22, r: [18, 60], vy: [-10, -3], vx: 4, sway: 30, shape: "soft", alpha: [0.12, 0.35] },
  confetti: { n: 110, r: [3, 7], vy: [70, 150], vx: 0, sway: 26, shape: "rect", alpha: [0.85, 1] },
  rain: { n: 160, r: [10, 22], vy: [700, 1000], vx: 0, sway: 0, shape: "line", alpha: [0.25, 0.55] },
  embers: { n: 60, r: [1, 3], vy: [-70, -30], vx: 0, sway: 22, shape: "soft", alpha: [0.5, 1], twinkle: true },
  stars: { n: 120, r: [0.6, 1.8], vy: [0, 0], vx: 0, sway: 0, shape: "star", alpha: [0.3, 1], twinkle: true },
};

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const wrap = (v: number, m: number) => ((v % m) + m) % m;

function drawParticles(ctx: CanvasRenderingContext2D, fx: Fx<"particles">, t: number, w: number, h: number, k: number, env: DrawEnv) {
  const p = P[fx.preset];
  const area = (w / k) * (h / k);
  const count = Math.min(1200, Math.round(p.n * fx.density * (area / (1440 * 900))));
  const rnd = prng(fx.seed * 7919 + 17);
  const colors = fx.colors.map(env.color);
  const s = t / 1000;
  const margin = 80 * k * fx.size;
  const W = w + margin * 2;
  const H = h + margin * 2;
  for (let i = 0; i < count; i++) {
    // Fixed draw order of random numbers per particle keeps every particle stable.
    const x0 = rnd() * W;
    const y0 = rnd() * H;
    const r = lerp(p.r[0], p.r[1], rnd()) * fx.size * k;
    const vy = lerp(p.vy[0], p.vy[1], rnd()) * fx.speed * k;
    const vx = (p.vx * (rnd() * 2 - 1) + fx.wind * 60) * fx.speed * k;
    const phase = rnd() * Math.PI * 2;
    const freq = lerp(0.3, 0.9, rnd());
    const a0 = lerp(p.alpha[0], p.alpha[1], rnd());
    const color = colors[Math.floor(rnd() * colors.length)] ?? "#fff";
    const spin = (rnd() * 2 - 1) * 4;

    const x = wrap(x0 + vx * s + Math.sin(phase + s * freq * Math.PI) * p.sway * k, W) - margin;
    const y = wrap(y0 + vy * s, H) - margin;
    const alpha = p.twinkle ? a0 * (0.55 + 0.45 * Math.sin(phase + s * freq * 4)) : a0;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    switch (p.shape) {
      case "dot":
      case "star":
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "soft": {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(fx.preset === "bokeh" ? 0.7 : 0.35, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "rect": {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(phase + s * spin);
        // A tumbling paper: the visible width breathes as it flips.
        ctx.fillRect(-r, (-r / 2) * Math.abs(Math.cos(phase + s * spin * 1.3)), r * 2, r * Math.abs(Math.cos(phase + s * spin * 1.3)));
        ctx.restore();
        break;
      }
      case "line": {
        const dx = (vx / (vy || 1)) * r;
        ctx.lineWidth = Math.max(1, k);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dx, y - r);
        ctx.stroke();
        break;
      }
    }
  }
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------ gradient flow */

function drawGradientFlow(ctx: CanvasRenderingContext2D, fx: Fx<"gradientFlow">, t: number, w: number, h: number, env: DrawEnv) {
  const colors = fx.colors.map(env.color);
  const rnd = prng(fx.seed * 104729 + 3);
  const s = (t / 1000) * fx.speed * 0.12;
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, w, h);
  const R = Math.max(w, h) * 0.75 * fx.scale;
  // Each colour after the first is a soft blob on a slow Lissajous path.
  for (let i = 1; i < colors.length; i++) {
    const ax = lerp(0.6, 1.4, rnd());
    const ay = lerp(0.6, 1.4, rnd());
    const px = rnd() * Math.PI * 2;
    const py = rnd() * Math.PI * 2;
    const cx = w * (0.5 + 0.38 * Math.sin(s * ax * Math.PI * 2 + px));
    const cy = h * (0.5 + 0.38 * Math.cos(s * ay * Math.PI * 2 + py));
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, colors[i]);
    g.addColorStop(1, transparentOf(colors[i]));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

/** The same colour at alpha 0 (a plain "transparent" stop would fade through grey). */
function transparentOf(c: string): string {
  const m = /^#([0-9a-f]{3,8})$/i.exec(c.trim());
  if (!m) return "rgba(0,0,0,0)";
  let hex = m[1];
  if (hex.length <= 4) hex = [...hex].map((ch) => ch + ch).join("");
  const n = parseInt(hex.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0)`;
}

/* ------------------------------------------------------------------ marquee */

export function marqueeFont(style: Fx<"marquee">["style"], k: number, stack: string): string {
  return `${style.italic ? "italic " : ""}${style.fontWeight} ${style.fontSize * k}px ${stack}`;
}

function drawMarquee(ctx: CanvasRenderingContext2D, fx: Fx<"marquee">, t: number, w: number, h: number, k: number, env: DrawEnv) {
  if (fx.background) {
    ctx.fillStyle = env.color(fx.background);
    ctx.fillRect(0, 0, w, h);
  }
  // Size follows the artboard, kept between 38% and 62% of the strip height so a ticker
  // that reflows into a narrow strip on mobile stays readable.
  const st = { ...fx.style, fontSize: Math.min(h * 0.62, Math.max(h * 0.38, fx.style.fontSize * k)) / k };
  const tf = (x: string) => (st.transform === "uppercase" ? x.toUpperCase() : st.transform === "lowercase" ? x.toLowerCase() : x);
  ctx.font = marqueeFont(st, k, env.font(st.fontFamily));
  ctx.fillStyle = env.color(st.color);
  ctx.textBaseline = "middle";
  if ("letterSpacing" in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${st.letterSpacing * st.fontSize * k}px`;
  const gap = st.fontSize * k * 0.9;
  const parts = fx.items.flatMap((it) => [tf(it), fx.separator]).filter(Boolean);
  const widths = parts.map((p) => ctx.measureText(p).width);
  const cycle = widths.reduce((a, b) => a + b + gap, 0);
  if (cycle <= 0) return;
  const dir = fx.direction === "left" ? -1 : 1;
  const off = wrap(dir * (t / 1000) * fx.speed * k, cycle);
  let x = off - cycle;
  const y = h / 2;
  while (x < w) {
    for (let i = 0; i < parts.length; i++) {
      if (x + widths[i] > 0 && x < w) ctx.fillText(parts[i], x, y);
      x += widths[i] + gap;
    }
  }
}

/* ---------------------------------------------------------------- filmstrip */

function drawFilmstrip(ctx: CanvasRenderingContext2D, fx: Fx<"filmstrip">, ids: string[], t: number, w: number, h: number, k: number, env: DrawEnv) {
  if (!ids.length) return;
  const iw = fx.itemWidth * k;
  const gap = fx.gap * k;
  const cycle = ids.length * (iw + gap);
  const dir = fx.direction === "left" ? -1 : 1;
  const off = wrap(dir * (t / 1000) * fx.speed * k, cycle);
  const r = Math.min(fx.radius * k, iw / 2, h / 2);
  for (let x = off - cycle, i = 0; x < w; x += iw + gap, i++) {
    if (x + iw <= 0) continue;
    const img = env.images.get(ids[i % ids.length]);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 0, iw, h, r);
    ctx.clip();
    if (img && img.width && img.height) {
      const s = Math.max(iw / img.width, h / img.height);
      ctx.drawImage(img, x + (iw - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    } else {
      ctx.fillStyle = "rgba(127,127,127,.18)";
      ctx.fillRect(x, 0, iw, h);
    }
    ctx.restore();
  }
}

/** Resolves `var(--vx-…)` tokens against an element's computed style. */
export function colorResolver(el: Element): (c: string) => string {
  let cs: CSSStyleDeclaration | null = null;
  return (c) => {
    const m = /^var\((--vx-[a-z0-9-]+)\)$/.exec(c);
    if (!m) return c;
    cs ??= getComputedStyle(el);
    return cs.getPropertyValue(m[1]).trim() || "#888";
  };
}
