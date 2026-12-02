import type { VDocument } from "@vastcr/engine/core";
import { sceneTimeline } from "@vastcr/engine/core";

const RATE = 48_000;

export type MusicOptions = {
  buffer: AudioBuffer;
  /** 0..1 */
  volume: number;
  /** Fade in/out length (s). */
  fade: number;
  /** Lower the project's own audio tracks under the music. */
  duck: boolean;
};

/** Fetches and decodes an audio file (media library URL, Cloud track URL or a local File). */
export async function decodeAudio(src: string | File): Promise<AudioBuffer> {
  const bytes = typeof src === "string" ? await (await fetch(src, { credentials: src.startsWith(location.origin) ? "same-origin" : "omit" })).arrayBuffer() : await src.arrayBuffer();
  return new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);
}

/** When a track plays on the project timeline: scene-specific tracks are relative to their scene. */
export function trackWindow(doc: Pick<VDocument, "scenes">, track: VDocument["audio"]["tracks"][number], sourceMs: number, totalMs: number): { at: number; len: number } | null {
  const { starts } = sceneTimeline(doc);
  let at = track.start;
  let end = totalMs;
  if (track.sceneId) {
    const i = doc.scenes.findIndex((s) => s.id === track.sceneId);
    if (i < 0) return null;
    at += starts[i];
    end = starts[i] + doc.scenes[i].duration;
  }
  const natural = track.loop ? Infinity : sourceMs - track.offset;
  const len = Math.min(track.duration ?? natural, end - at);
  return len > 0 ? { at, len } : null;
}

/**
 * Mixes the project's audio tracks (same parameters as the website player) and an optional
 * background track (looped or trimmed to the video, faded in and out) offline, sample-exact.
 */
export async function mixAudio(doc: VDocument, totalMs: number, music: MusicOptions | null): Promise<AudioBuffer | null> {
  const tracks = doc.audio.tracks.filter((t) => !t.muted && doc.assets[t.assetId]);
  if (!tracks.length && !music) return null;
  const seconds = totalMs / 1000;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const project = ctx.createGain();
  project.gain.value = music?.duck ? 0.35 : 1;
  project.connect(ctx.destination);
  let any = false;

  for (const t of tracks) {
    try {
      const buf = await decodeAudio(doc.assets[t.assetId].src);
      const w = trackWindow(doc, t, buf.duration * 1000, totalMs);
      if (!w) continue;
      const at = w.at / 1000;
      const len = w.len / 1000;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = t.loop;
      const g = ctx.createGain();
      g.gain.setValueAtTime(t.fadeIn ? 0 : t.volume, at);
      if (t.fadeIn) g.gain.linearRampToValueAtTime(t.volume, at + t.fadeIn / 1000);
      for (const k of t.volumeKeyframes ?? []) g.gain.linearRampToValueAtTime(k.value, at + k.t / 1000);
      if (t.fadeOut) {
        g.gain.setValueAtTime(t.volume, Math.max(at, at + len - t.fadeOut / 1000));
        g.gain.linearRampToValueAtTime(0, at + len);
      }
      src.connect(g).connect(project);
      src.start(at, t.offset / 1000, len);
      any = true;
    } catch {
      // An undecodable track is skipped; the video still exports.
    }
  }

  if (music) {
    const fade = Math.min(music.fade, seconds / 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(fade > 0 ? 0 : music.volume, 0);
    if (fade > 0) g.gain.linearRampToValueAtTime(music.volume, fade);
    g.gain.setValueAtTime(music.volume, Math.max(fade, seconds - fade));
    if (fade > 0) g.gain.linearRampToValueAtTime(0, seconds);
    g.connect(ctx.destination);
    const node = ctx.createBufferSource();
    node.buffer = music.buffer;
    node.loop = music.buffer.duration < seconds;
    node.connect(g);
    node.start(0);
    any = true;
  }
  return any ? ctx.startRendering() : null;
}
