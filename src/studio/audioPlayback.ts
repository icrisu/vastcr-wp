import { useEffect, useState } from "react";
import type { VDocument } from "@vastcr/engine/core";
import { sceneTimeline } from "@vastcr/engine/core";
import { decodeAudio, scheduleTrack, trackWindow } from "./export/audio";

/**
 * Plays the project's audio tracks during Studio playback, with the same scheduling as the video
 * export. The playback loops call syncAudio on every frame; the sound is only rescheduled when it
 * no longer matches (scene loop, scrubbing, an edited track, a file that finished loading).
 */

/** Audio further than this from the playhead is rescheduled (ms). */
const MAX_DRIFT = 120;
const PEAKS = 400;

/** What the timeline draws: length (ms) and peaks of the whole file. */
export type AudioInfo = { duration: number; peaks: Float32Array };

const infos = new Map<string, AudioInfo>();
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
/** Files that failed to load. Tried again on the next play. */
const failed = new Set<string>();
/** Goes up with every loaded file. */
let loaded = 0;
/** Goes up when the decoded files are released, so one still loading is not kept. */
let generation = 0;

function peaksOf(buffer: AudioBuffer): Float32Array {
  const data = buffer.getChannelData(0);
  const out = new Float32Array(PEAKS);
  const block = Math.floor(data.length / PEAKS);
  for (let i = 0; i < PEAKS; i++) {
    let m = 0;
    for (let j = 0; j < block; j += 16) m = Math.max(m, Math.abs(data[i * block + j]));
    out[i] = m;
  }
  return out;
}

/** Decodes a file once. Null when it can't be fetched or decoded. */
function loadAudio(src: string): Promise<AudioBuffer | null> {
  const ready = buffers.get(src);
  if (ready) return Promise.resolve(ready);
  const pending = loading.get(src);
  if (pending) return pending;
  const gen = generation;
  const request = decodeAudio(src)
    .then((buffer) => {
      if (!infos.has(src)) infos.set(src, { duration: buffer.duration * 1000, peaks: peaksOf(buffer) });
      if (gen === generation) {
        buffers.set(src, buffer);
        loaded++;
      }
      return buffer;
    })
    .catch(() => {
      failed.add(src);
      return null;
    })
    .finally(() => {
      if (loading.get(src) === request) loading.delete(src);
    });
  loading.set(src, request);
  return request;
}

/** Length and waveform of an audio file, null until it is decoded (or when it can't be). */
export function useAudioInfo(src: string | undefined): AudioInfo | null {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!src || infos.has(src)) return;
    let alive = true;
    void loadAudio(src).then(() => alive && refresh((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [src]);
  return (src && infos.get(src)) || null;
}

let ctx: AudioContext | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
/** The scheduled sound: project time `ms` plays at context time `at` (s). */
let live: { key: string; ms: number; at: number; bus: GainNode; sources: AudioBufferSourceNode[] } | null = null;
let resuming = false;

/** Everything that changes what is heard, so editing a layer never interrupts the sound. Computed once per document. */
let keyDoc: VDocument | null = null;
let docKey = "";
function soundKey(doc: VDocument): string {
  if (doc !== keyDoc) {
    keyDoc = doc;
    docKey = JSON.stringify([doc.audio.tracks.filter((t) => !t.muted).map((t) => [t, doc.assets[t.assetId]?.src]), doc.scenes.map((s) => [s.id, s.duration])]);
  }
  return `${loaded}:${docKey}`;
}

function silence() {
  if (!ctx || !live) return;
  // A very short fade, so cutting the sound doesn't click.
  const now = ctx.currentTime;
  live.bus.gain.setValueAtTime(1, now);
  live.bus.gain.linearRampToValueAtTime(0, now + 0.015);
  for (const s of live.sources) s.stop(now + 0.02);
  live = null;
}

/** Stops the sound. Safe to call when nothing plays. */
export function stopAudio() {
  failed.clear();
  if (!live) return;
  silence();
  // Let go of the audio device when playback doesn't start again soon.
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    if (!live) void ctx?.suspend();
  }, 1000);
}

/** Stops the sound and frees the decoded files (tens of MB for a song). Called when the editor closes. */
export function releaseAudio() {
  stopAudio();
  generation++;
  buffers.clear();
  loading.clear();
}

/** Makes the project's audio play at project time `ms`. Call it on every frame while playing. */
export function syncAudio(doc: VDocument, ms: number) {
  const tracks = doc.audio.tracks.filter((t) => !t.muted && doc.assets[t.assetId]);
  // Frames stop in a hidden tab, so the sound has to stop as well.
  if (!tracks.length || document.hidden) return stopAudio();
  if (!ctx) {
    ctx = new AudioContext();
    document.addEventListener("visibilitychange", () => document.hidden && stopAudio());
  }
  if (idle) clearTimeout(idle);
  idle = null;
  if (ctx.state !== "running") {
    if (!resuming) {
      resuming = true;
      void ctx
        .resume()
        .catch(() => undefined)
        .finally(() => {
          resuming = false;
        });
    }
    return;
  }
  const key = soundKey(doc);
  if (live && live.key === key && Math.abs(live.ms + (ctx.currentTime - live.at) * 1000 - ms) < MAX_DRIFT) return;

  silence();
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  const at = ctx.currentTime + 0.02;
  const { total } = sceneTimeline(doc);
  const sources: AudioBufferSourceNode[] = [];
  for (const t of tracks) {
    const src = doc.assets[t.assetId].src;
    const buffer = buffers.get(src);
    if (!buffer) {
      // It joins in when it is ready.
      if (!failed.has(src)) void loadAudio(src);
      continue;
    }
    const w = trackWindow(doc, t, buffer.duration * 1000, total);
    const node = w && scheduleTrack(ctx, bus, buffer, t, w, ms, at);
    if (node) sources.push(node);
  }
  live = { key, ms, at, bus, sources };
}
