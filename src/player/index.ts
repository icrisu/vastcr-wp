import { sampleLayerSeries, sampleLayer, clipInsets, stateTransform, withAppearances, PERSPECTIVE, type LayerState, type TimedAnimation, type VAnimation } from "@vastcr/engine/core";
import type { Payload } from "./types";
import { splitLayerText } from "./split";
import { Viewport } from "./viewport";
import "./player.css";

/**
 * VASTCR frontend player. The server already rendered the full, styled HTML; this
 * module only adds motion. It reuses the engine's sampler so motion is identical to
 * Studio's preview and the video export, and hands the frames to the browser's Web
 * Animations API (compositor-friendly transforms/opacity).
 */

const FPS = 30;
const viewport = new Viewport();
const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One WAAPI keyframe. `threeD` and `clip` must be the same for every frame of a series so the
 * values interpolate. Without a reveal there is no clip-path at all: an `inset(0%)` held by
 * `fill: both` would cut off text that overflows its box, which Studio shows.
 */
export function css(s: LayerState, base: number, threeD = false, clip = false): Keyframe {
  const u = (px: number) => `${((px / base) * 100).toFixed(4)}cqw`;
  const kf: Keyframe = {
    transform: stateTransform(s, u, threeD, `${(PERSPECTIVE * 100).toFixed(0)}cqw`),
    opacity: s.opacity,
    filter: s.blur > 0 ? `blur(${u(s.blur)})` : "blur(0px)",
  };
  if (clip) {
    const [t, r, b, l] = clipInsets(s).map((v) => v.toFixed(2));
    kf.clipPath = `inset(${t}% ${r}% ${b}% ${l}%)`;
  }
  return kf;
}

/** Whether any frame of a series needs the 3D transform list. */
export const needs3D = (frames: LayerState[]) => frames.some((s) => s.skewX !== 0 || s.rotateY !== 0);

/** Whether any frame of a series reveals with a clip mask. */
export const needsClip = (frames: LayerState[]) => frames.some((s) => s.clip > 0);

class SceneMotion {
  anims: Animation[] = [];
  total = 0;
  constructor(stage: HTMLElement, scene: Payload["scenes"][number], base: number) {
    for (const layer of scene.layers) {
      const el = stage.querySelector<HTMLElement>(`[data-layer="${CSS.escape(layer.id)}"] > .vx-a`);
      if (!el || !layer.a.length) continue;
      const all = withAppearances(layer.a);
      const box = all.filter((a) => !a.split);
      // The box's loops run on its first child so they compose with its one-off motion.
      this.animate(el, (el.firstElementChild as HTMLElement | null) ?? el, box, base);
      if (box.length < all.length) {
        const split = splitLayerText(el, layer.id, all);
        split?.units.forEach((u, i) => {
          const anims = split.plan.units[i];
          if (!anims) return;
          // Looping units (a letter wave) need an inner box for the same reason.
          let inner = u;
          if (anims.some((a) => a.kind === "loop")) {
            inner = document.createElement("span");
            inner.className = "vx-u";
            inner.append(...u.childNodes);
            u.append(inner);
          }
          this.animate(u, inner, anims, base);
        });
      }
    }
    this.total = Math.max(this.total, scene.duration);
    this.pause(0);
  }
  /** One-off animations are baked into one sampled series on `el`; loops repeat on `loopEl`. */
  private animate(el: HTMLElement, loopEl: HTMLElement, anims: TimedAnimation[], base: number) {
    const once = anims.filter((a) => a.kind !== "loop");
    const loops = anims.filter((a) => a.kind === "loop");
    if (once.length) {
      // Where one appearance hands over to the next (core/sequence.ts).
      const cuts = [...new Set(once.flatMap((a) => [a.from!, a.until!]))].filter(Number.isFinite);
      const end = Math.max(...once.map((a) => a.start + a.duration), ...cuts);
      const frames = sampleLayerSeries({ animations: once }, end, FPS);
      const d3 = needs3D(frames);
      const clip = needsClip(frames);
      const at = (t: number, s: LayerState) => ({ ...css(s, base, d3, clip), offset: t / end });
      // The state jumps at a cut: two keyframes at the same offset, so the browser never blends across it.
      const kfs = frames
        .map((s, i) => ({ t: (i / (frames.length - 1)) * end, s }))
        .filter(({ t }) => !cuts.some((c) => Math.abs(t - c) < 1))
        .concat(cuts.flatMap((c) => [c - 0.01, c].map((t) => ({ t: c, s: sampleLayer({ animations: once }, t) }))))
        .sort((a, b) => a.t - b.t)
        .map(({ t, s }) => at(t, s));
      this.anims.push(el.animate(kfs, { duration: end, fill: "both", easing: "linear" }));
      this.total = Math.max(this.total, end);
    }
    for (const a of loops) {
      const local: VAnimation = { ...a, start: 0, iterations: undefined };
      const n = Math.max(2, Math.ceil((a.duration / 1000) * FPS) + 1);
      const states: LayerState[] = [];
      for (let i = 0; i < n; i++) states.push(sampleLayer({ animations: [local] }, (i / (n - 1)) * a.duration * 0.9999));
      const d3 = needs3D(states);
      const clip = needsClip(states);
      const kfs: Keyframe[] = states.map((st, i) => ({ ...css(st, base, d3, clip), offset: i / (n - 1) }));
      this.anims.push(loopEl.animate(kfs, { duration: a.duration, delay: a.start, iterations: a.iterations ?? Infinity, easing: "linear", fill: "both" }));
    }
  }
  play() {
    this.anims.forEach((a) => a.play());
  }
  pause(at?: number) {
    this.anims.forEach((a) => {
      a.pause();
      if (at !== undefined) a.currentTime = Math.min(at, Number(a.effect?.getComputedTiming().endTime ?? at));
    });
  }
  restart() {
    this.pause(0);
    this.play();
  }
  /** Scroll-linked: progress 0..1 maps onto the timeline. */
  seek(p: number) {
    const t = Math.max(0, Math.min(1, p)) * this.total;
    this.anims.forEach((a) => {
      a.pause();
      a.currentTime = t;
    });
  }
  finish() {
    this.anims.forEach((a) => {
      if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
    });
  }
}

function initRoot(root: HTMLElement) {
  const data = root.querySelector<HTMLScriptElement>("script.vx-data");
  if (!data) return;
  let payload: Payload;
  try {
    payload = JSON.parse(data.textContent ?? "") as Payload;
  } catch {
    root.classList.add("vx-ready");
    return;
  }
  const stages = [...root.querySelectorAll<HTMLElement>(".vx-stage[data-scene]")];
  const staticMotion = reduceMotion && payload.settings.reducedMotion === "respect";
  const motions = new Map<HTMLElement, SceneMotion>();
  if (!staticMotion) {
    stages.forEach((stage) => {
      const scene = payload.scenes.find((s) => s.id === stage.dataset.scene);
      if (scene) motions.set(stage, new SceneMotion(stage, scene, payload.base));
    });
  }
  // Global layers play once, when the project first comes into view (they hold across slides).
  const globalsEl = root.querySelector<HTMLElement>(":scope > .vx-globals");
  const globalsScene = payload.scenes.find((s) => s.id === "global");
  if (globalsEl && globalsScene && !staticMotion) {
    const gm = new SceneMotion(globalsEl, globalsScene, payload.base);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      gm.play();
      io.disconnect();
    }, { threshold: 0.2 });
    io.observe(root);
  }
  root.classList.add("vx-ready");
  const pres = payload.settings.presentation;

  if (pres === "slider" || pres === "video") {
    startSlider(root, stages, payload, motions, staticMotion);
  } else if (!staticMotion) {
    startScroll(stages, payload, motions);
  }

  if (!staticMotion && payload.scenes.some((s) => s.layers.some((l) => l.parallax))) {
    void import("./parallax").then((m) => m.startParallax(root, payload, viewport));
  }
  if (payload.scenes.some((s) => s.layers.some((l) => l.fx))) {
    void import("./effects").then((m) => m.startEffects(root, payload, staticMotion));
  }
  if (!staticMotion && payload.scenes.some((s) => s.layers.some((l) => l.cursor))) {
    void import("./interact").then((m) => m.startInteract(root, payload));
  }
  if (payload.audio.length) {
    void import("./audio").then((m) => m.mountSound(root, payload));
  }
  if (root.querySelector(".vx-flow")) {
    void import("./flow").then((m) => m.startFlow(root, payload, staticMotion));
  }
  if (root.dataset.vxExp) {
    void import("./ab").then((m) => m.trackExperiment(root));
  }
}

function startScroll(stages: HTMLElement[], payload: Payload, motions: Map<HTMLElement, SceneMotion>) {
  const scrollLinked: { stage: HTMLElement; motion: SceneMotion }[] = [];
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const m = motions.get(e.target as HTMLElement);
        if (m) m.play();
        io.unobserve(e.target);
      }
    },
    { threshold: 0.2 },
  );
  stages.forEach((stage) => {
    const scene = payload.scenes.find((s) => s.id === stage.dataset.scene);
    const motion = motions.get(stage);
    if (!scene || !motion) return;
    if (scene.trigger === "scroll") scrollLinked.push({ stage, motion });
    else io.observe(stage);
  });
  if (scrollLinked.length) {
    viewport.watch(() => {
      const vh = viewport.height;
      for (const { stage, motion } of scrollLinked) {
        const r = stage.getBoundingClientRect();
        // 0 when the section's top enters the viewport bottom, 1 when its centre reaches the viewport centre.
        motion.seek((vh - viewport.y(r.top)) / (vh / 2 + r.height / 2));
      }
    });
  }
}

function transitionIn(stage: HTMLElement, t: Payload["scenes"][number]["transition"], dir: 1 | -1): Animation | null {
  const type = t?.type ?? "fade";
  const duration = t?.duration ?? 700;
  if (type === "none" || duration <= 0) return null;
  const frames: Record<string, Keyframe[]> = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    slide: [{ transform: `translateX(${dir * 100}%)` }, { transform: "translateX(0)" }],
    zoom: [{ opacity: 0, transform: "scale(1.08)" }, { opacity: 1, transform: "scale(1)" }],
    wipe: [{ clipPath: dir > 0 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
    blur: [{ opacity: 0, filter: "blur(18px)" }, { opacity: 1, filter: "blur(0)" }],
  };
  return stage.animate(frames[type] ?? frames.fade, { duration, easing: "cubic-bezier(0.65,0,0.35,1)" });
}

function startSlider(root: HTMLElement, stages: HTMLElement[], payload: Payload, motions: Map<HTMLElement, SceneMotion>, staticMotion: boolean) {
  if (!stages.length) return;
  let index = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let paused = false;
  let visible = true;
  const auto = payload.settings.autoplay && !staticMotion && stages.length > 1;
  const dots = [...root.querySelectorAll<HTMLButtonElement>(".vx-dot")];

  const controls = root.querySelector<HTMLElement>(".vx-controls");
  /** Progress-style dots fill over the slide's duration and pause with autoplay. */
  const progress = (run: boolean) => {
    if (!controls || controls.dataset.dots !== "progress") return;
    dots.forEach((d, i) => {
      d.removeAttribute("data-run");
      if (i === index && run) {
        d.style.setProperty("--vx-dur", `${payload.scenes[index]?.duration ?? 6000}ms`);
        void d.offsetWidth; // restart the CSS animation
        d.setAttribute("data-run", "");
      }
    });
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    controls?.toggleAttribute("data-paused", paused || !visible);
    if (!auto || paused || !visible) return;
    const scene = payload.scenes[index];
    if (!payload.settings.loop && index === stages.length - 1) return;
    timer = setTimeout(() => go(index + 1, 1), scene?.duration ?? 6000);
  };

  const go = (next: number, dir: 1 | -1) => {
    const n = stages.length;
    next = ((next % n) + n) % n;
    if (next === index) return;
    const prev = stages[index];
    const cur = stages[next];
    cur.setAttribute("data-active", "");
    cur.removeAttribute("aria-hidden");
    cur.removeAttribute("inert");
    cur.style.zIndex = "2";
    const t = transitionIn(cur, payload.scenes[next]?.transition ?? null, dir);
    motions.get(cur)?.restart();
    const done = () => {
      prev.removeAttribute("data-active");
      prev.setAttribute("aria-hidden", "true");
      prev.setAttribute("inert", "");
      cur.style.zIndex = "";
      motions.get(prev)?.pause(0);
    };
    if (t) t.finished.then(done, done);
    else done();
    dots.forEach((d, i) => (i === next ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
    index = next;
    root.dispatchEvent(new CustomEvent("vx:slide", { detail: { index } }));
    progress(auto);
    schedule();
  };

  root.querySelector(".vx-prev")?.addEventListener("click", () => go(index - 1, -1));
  root.querySelector(".vx-next")?.addEventListener("click", () => go(index + 1, 1));
  dots.forEach((d, i) => d.addEventListener("click", () => go(i, i > index ? 1 : -1)));
  root.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") go(index + 1, 1);
    if (e.key === "ArrowLeft") go(index - 1, -1);
  });
  // WCAG 2.2.2: pause automatic movement while users interact with it.
  const pause = (v: boolean) => {
    paused = v;
    schedule();
  };
  root.addEventListener("pointerenter", () => pause(true));
  root.addEventListener("pointerleave", () => pause(false));
  root.addEventListener("focusin", () => pause(true));
  root.addEventListener("focusout", () => pause(false));
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) motions.get(stages[index])?.play();
    schedule();
  }, { threshold: 0.3 }).observe(root);

  if (staticMotion) return;
  motions.get(stages[0])?.play();
  progress(auto);
  schedule();
}

function boot() {
  const html = document.documentElement;
  if (html.dataset.vxEmbed === "") {
    html.dataset.vxEmbed = "on"; // Once: chunks can load a second copy of this module (viewport.ts).
    void import("./frame").then((m) => m.startFrame(viewport));
  }
  document.querySelectorAll<HTMLElement>(".vx-root[data-vx-root]:not(.vx-ready)").forEach(initRoot);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
