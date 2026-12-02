import { sampleLayerSeries, type LayerState, type VAnimation } from "@vastcr/engine/core";
import type { Payload } from "./types";

/**
 * Page (flow section) behaviour, loaded only when a root contains flow sections:
 * entrance motion on scroll, live countdowns and progressive form submission.
 * Everything works without it (content visible, forms post normally).
 */

const FPS = 30;

function kf(s: LayerState): Keyframe {
  return {
    transform: `translate(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px) rotate(${s.rotate.toFixed(2)}deg) scale(${s.scale.toFixed(4)})`,
    opacity: s.opacity,
    filter: s.blur > 0 ? `blur(${s.blur.toFixed(2)}px)` : "blur(0px)",
    clipPath: s.clip > 0 ? (s.clipSide === "bottom" ? `inset(${s.clip.toFixed(2)}% 0 0 0)` : `inset(0 ${s.clip.toFixed(2)}% 0 0)`) : "inset(0 0 0 0)",
  };
}

export function startFlow(root: HTMLElement, payload: Payload, staticMotion: boolean) {
  if (!staticMotion) entrances(root, payload);
  root.querySelectorAll<HTMLElement>(".vx-f-countdown[data-until]").forEach(countdown);
  root.querySelectorAll<HTMLFormElement>("form[data-vx-form]").forEach(form);
}

function entrances(root: HTMLElement, payload: Payload) {
  const items = payload.flow ?? [];
  if (!items.length) return;
  const anims = new Map<Element, Animation>();
  for (const { id, m } of items) {
    const el = root.querySelector(`[data-node="${CSS.escape(id)}"]`);
    if (!el) continue;
    // Animation durations are in ms; slide distances are scaled down for real-px pages.
    const a: VAnimation = { id: "in", kind: "in", preset: m.preset, intensity: m.intensity * 0.5, start: 0, duration: m.duration, easing: m.easing };
    const frames = sampleLayerSeries({ animations: [a] }, m.duration, FPS);
    const anim = el.animate(
      frames.map((s, i) => ({ ...kf(s), offset: i / (frames.length - 1) })),
      { duration: m.duration, delay: m.delay, fill: "both", easing: "linear" },
    );
    anim.pause();
    anims.set(el, anim);
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        anims.get(e.target)?.play();
        io.unobserve(e.target);
      }
    },
    { threshold: 0.15, rootMargin: "0px 0px -5% 0px" },
  );
  anims.forEach((_, el) => io.observe(el));
}

function countdown(el: HTMLElement) {
  const until = Date.parse(el.dataset.until ?? "");
  if (!Number.isFinite(until)) return;
  const cells: Record<string, HTMLElement | null> = {};
  for (const u of ["d", "h", "m", "s"]) cells[u] = el.querySelector(`[data-u="${u}"]`);
  const pad = (n: number) => String(n).padStart(2, "0");
  const tick = () => {
    let left = Math.max(0, Math.floor((until - Date.now()) / 1000));
    if (left <= 0) {
      el.dataset.state = "expired";
      clearInterval(timer);
    }
    // Units not shown roll up into the next larger shown unit.
    const d = cells.d ? Math.floor(left / 86400) : 0;
    left -= d * 86400;
    const h = cells.h ? Math.floor(left / 3600) : 0;
    left -= h * 3600;
    const m = cells.m ? Math.floor(left / 60) : 0;
    left -= m * 60;
    if (cells.d) cells.d.textContent = String(d);
    if (cells.h) cells.h.textContent = pad(h);
    if (cells.m) cells.m.textContent = pad(m);
    if (cells.s) cells.s.textContent = pad(left);
  };
  const timer = setInterval(tick, 1000);
  tick();
}

function form(f: HTMLFormElement) {
  f.addEventListener("submit", async (e) => {
    if (!f.action || f.getAttribute("action") === "#") return;
    e.preventDefault();
    f.dataset.state = "sending";
    try {
      const res = await fetch(f.action, { method: "POST", body: new FormData(f), credentials: "same-origin", headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      f.dataset.state = "sent";
      const ok = f.querySelector<HTMLElement>(".vx-f-form__ok");
      if (ok) ok.hidden = false;
      f.dispatchEvent(new CustomEvent("vastcr:goal", { bubbles: true, detail: { goal: "form", node: f.dataset.vxForm } }));
    } catch {
      f.dataset.state = "";
      f.submit();
    }
  });
}
