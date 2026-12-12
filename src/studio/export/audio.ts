import type { VDocument } from "@vastcr/engine/core";
import { sceneTimeline } from "@vastcr/engine/core";

const RATE = 48_000;

type AudioTrack = VDocument["audio"]["tracks"][number];
/** When a track plays: start on the project timeline and played length (ms). */
export type TrackWindow = { at: number; len: number };
export type VolumePoint = { t: number; value: number };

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
export function trackWindow(doc: Pick<VDocument, "scenes">, track: AudioTrack, sourceMs: number, totalMs: number): TrackWindow | null {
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

/** The volume of a track over its played length: fade in, keyframes, fade out. Times are relative to the track's start. */
export function envelope(track: Pick<AudioTrack, "volume" | "fadeIn" | "fadeOut" | "volumeKeyframes">, len: number): VolumePoint[] {
  // Fades that don't fit a short clip share its length.
  const fit = Math.min(1, len / Math.max(1, track.fadeIn + track.fadeOut));
  const fadeIn = track.fadeIn * fit;
  const out = len - track.fadeOut * fit;
  const points: VolumePoint[] = fadeIn > 0 ? [{ t: 0, value: 0 }, { t: fadeIn, value: track.volume }] : [{ t: 0, value: track.volume }];
  for (const k of [...(track.volumeKeyframes ?? [])].sort((a, b) => a.t - b.t)) if (k.t > fadeIn && k.t < out) points.push({ t: k.t, value: k.value });
  if (out < len) points.push({ t: out, value: points[points.length - 1].value }, { t: len, value: 0 });
  return points;
}

/** Volume at `ms` into the track. */
export function gainAt(points: VolumePoint[], ms: number): number {
  const next = points.findIndex((p) => p.t > ms);
  if (next < 0) return points[points.length - 1].value;
  if (next === 0) return points[0].value;
  const a = points[next - 1];
  const b = points[next];
  return a.value + ((b.value - a.value) * (ms - a.t)) / (b.t - a.t);
}

/** Where in the source file a track is, `elapsed` ms after it started. Looped tracks go back to the start of the file. */
export function sourcePosition(track: Pick<AudioTrack, "offset" | "loop">, sourceMs: number, elapsed: number): number {
  const pos = track.offset + elapsed;
  return track.loop && sourceMs > 0 ? pos % sourceMs : pos;
}

/**
 * Schedules a track so that project time `fromMs` falls on the context time `when` (s). Starts in
 * the middle of the track when it is already playing at `fromMs`. Returns null when it is over.
 */
export function scheduleTrack(ctx: BaseAudioContext, dest: AudioNode, buffer: AudioBuffer, track: AudioTrack, w: TrackWindow, fromMs: number, when: number): AudioBufferSourceNode | null {
  const elapsed = Math.max(0, fromMs - w.at);
  if (elapsed >= w.len) return null;
  const at = when + Math.max(0, w.at - fromMs) / 1000;
  const points = envelope(track, w.len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainAt(points, elapsed), at);
  for (const p of points) if (p.t > elapsed) g.gain.linearRampToValueAtTime(p.value, at + (p.t - elapsed) / 1000);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = track.loop;
  src.connect(g).connect(dest);
  src.start(at, sourcePosition(track, buffer.duration * 1000, elapsed) / 1000, (w.len - elapsed) / 1000);
  return src;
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
      scheduleTrack(ctx, project, buf, t, w, 0, 0);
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
