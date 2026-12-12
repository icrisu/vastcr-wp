import type { Payload } from "./types";

const ICON_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m23 9-6 6M17 9l6 6"/></svg>';
const ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';

/**
 * Sound is always opt-in on the website (browsers block autoplay with sound anyway):
 * a toggle starts the project's audio mix with the Web Audio API.
 */
export function mountSound(root: HTMLElement, payload: Payload) {
  const label = payload.l10n ?? { play: "Play sound", mute: "Mute sound" };
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "vx-sound";
  btn.setAttribute("aria-pressed", "false");
  btn.setAttribute("aria-label", label.play);
  btn.innerHTML = ICON_OFF;
  root.appendChild(btn);
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  btn.addEventListener("click", async () => {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
      const now = ctx.currentTime + 0.05;
      await Promise.all(
        payload.audio.map(async (t) => {
          try {
            const buf = await ctx!.decodeAudioData(await (await fetch(t.src)).arrayBuffer());
            const src = ctx!.createBufferSource();
            src.buffer = buf;
            src.loop = t.loop;
            const g = ctx!.createGain();
            const at = now + t.start / 1000;
            const len = (t.duration ?? buf.duration * 1000 - t.offset) / 1000;
            g.gain.setValueAtTime(t.fadeIn ? 0 : t.volume, at);
            if (t.fadeIn) g.gain.linearRampToValueAtTime(t.volume, at + t.fadeIn / 1000);
            if (t.fadeOut && !t.loop) {
              g.gain.setValueAtTime(t.volume, at + Math.max(0, len - t.fadeOut / 1000));
              g.gain.linearRampToValueAtTime(0, at + len);
            }
            src.connect(g).connect(master!);
            src.start(at, t.offset / 1000, t.loop ? undefined : len);
          } catch {
            // Undecodable track: skip.
          }
        }),
      );
      on(true);
      return;
    }
    on(ctx.state !== "running");
  });
  function on(v: boolean) {
    if (!ctx) return;
    if (v) void ctx.resume();
    else void ctx.suspend();
    btn.setAttribute("aria-pressed", String(v));
    btn.setAttribute("aria-label", v ? label.mute : label.play);
    btn.innerHTML = v ? ICON_ON : ICON_OFF;
  }
}
