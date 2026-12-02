import { sampleLayerSeries, sampleLayer, type LayerState, type VAnimation } from "@vastcr/engine/core";
import type { Payload } from "./types";
import "./player.css";

/**
 * VASTCR frontend player. The server already rendered the full, styled HTML; this
 * module only adds motion. It reuses the engine's sampler so motion is identical to
 * Studio's preview and the video export, and hands the frames to the browser's Web
 * Animations API (compositor-friendly transforms/opacity).
 */

const FPS = 30;
const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function css(s: LayerState, base: number): Keyframe {
  const u = (px: number) => `${((px / base) * 100).toFixed(4)}cqw`;
  return {
    transform: `translate(${u(s.x)}, ${u(s.y)}) rotate(${s.rotate.toFixed(2)}deg) scale(${s.scale.toFixed(4)})`,
    opacity: s.opacity,
    filter: s.blur > 0 ? `blur(${u(s.blur)})` : "blur(0px)",
    clipPath: s.clip > 0 ? (s.clipSide === "bottom" ? `inset(${s.clip.toFixed(2)}% 0 0 0)` : `inset(0 ${s.clip.toFixed(2)}% 0 0)`) : "inset(0 0 0 0)",
  };
}

class SceneMotion {
  anims: Animation[] = [];
  total = 0;
  constructor(stage: HTMLElement, scene: Payload["scenes"][number], base: number) {
    for (const layer of scene.layers) {
      const el = stage.querySelector<HTMLElement>(`[data-layer="${CSS.escape(layer.id)}"] > .vx-a`);
      if (!el || !layer.a.length) continue;
      const once = layer.a.filter((a) => a.kind !== "loop");
      const loops = layer.a.filter((a) => a.kind === "loop");
      if (once.length) {
        const end = Math.max(...once.map((a) => a.start + a.duration));
        const frames = sampleLayerSeries({ animations: once }, end, FPS);
        const kfs = frames.map((s, i) => ({ ...css(s, base), offset: i / (frames.length - 1) }));
        this.anims.push(el.animate(kfs, { duration: end, fill: "both", easing: "linear" }));
        this.total = Math.max(this.total, end);
      }
      const target = (el.firstElementChild as HTMLElement | null) ?? el;
      for (const a of loops) {
        const local: VAnimation = { ...a, start: 0, iterations: undefined };
        const n = Math.max(2, Math.ceil((a.duration / 1000) * FPS) + 1);
        const kfs: Keyframe[] = [];
        for (let i = 0; i < n; i++) kfs.push({ ...css(sampleLayer({ animations: [local] }, (i / (n - 1)) * a.duration * 0.9999), base), offset: i / (n - 1) });
        this.anims.push(target.animate(kfs, { duration: a.duration, delay: a.start, iterations: a.iterations ?? Infinity, easing: "linear", fill: "both" }));
      }
    }
    this.total = Math.max(this.total, scene.duration);
    this.pause(0);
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
  root.classList.add("vx-ready");
  const pres = payload.settings.presentation;

  if (pres === "slider" || pres === "video") {
    startSlider(root, stages, payload, motions, staticMotion);
  } else if (!staticMotion) {
    startScroll(stages, payload, motions);
  }

  if (!staticMotion && payload.scenes.some((s) => s.layers.some((l) => l.parallax))) {
    void import("./parallax").then((m) => m.startParallax(root, payload));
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
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      for (const { stage, motion } of scrollLinked) {
        const r = stage.getBoundingClientRect();
        // 0 when the section's top enters the viewport bottom, 1 when its centre reaches the viewport centre.
        motion.seek((vh - r.top) / (vh / 2 + r.height / 2));
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    update();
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

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = null;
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
  schedule();
}

function boot() {
  document.querySelectorAll<HTMLElement>(".vx-root[data-vx-root]:not(.vx-ready)").forEach(initRoot);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
