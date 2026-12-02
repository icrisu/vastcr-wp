import type { VArtboard, VDocument } from "@vastcr/engine/core";
import { sceneTimeline } from "@vastcr/engine/core";
import { CanvasRenderer } from "./canvasRenderer";

export type ExportOptions = { artboard: VArtboard; maxDimension: 720 | 1080 | 1440; fps: 24 | 30 | 60; onProgress: (p: number) => void; signal: AbortSignal };
export type ExportCapabilities = { webcodecs: boolean; formats: { container: "mp4" | "webm"; video: string; audio: string }[] };

/** What this browser can actually encode (shown in the UI; nothing is promised blindly). */
export async function probeCapabilities(width = 1080, height = 1920): Promise<ExportCapabilities> {
  if (typeof VideoEncoder === "undefined") return { webcodecs: false, formats: [] };
  const mb = await import("mediabunny");
  const formats: ExportCapabilities["formats"] = [];
  if (await mb.canEncodeVideo("avc", { width, height })) formats.push({ container: "mp4", video: "H.264", audio: (await mb.canEncodeAudio("aac")) ? "AAC" : "none" });
  if (await mb.canEncodeVideo("vp9", { width, height })) formats.push({ container: "webm", video: "VP9", audio: (await mb.canEncodeAudio("opus")) ? "Opus" : "none" });
  return { webcodecs: true, formats };
}

/** Mixes the project's audio tracks offline (same parameters as the website player). */
async function mixAudio(doc: VDocument, durationMs: number): Promise<AudioBuffer | null> {
  const tracks = doc.audio.tracks.filter((t) => !t.muted && doc.assets[t.assetId]);
  if (!tracks.length) return null;
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil((durationMs / 1000) * rate), rate);
  for (const t of tracks) {
    try {
      const buf = await ctx.decodeAudioData(await (await fetch(doc.assets[t.assetId].src, { credentials: "same-origin" })).arrayBuffer());
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = t.loop;
      const g = ctx.createGain();
      const at = t.start / 1000;
      const len = Math.min((t.duration ?? buf.duration * 1000 - t.offset) / 1000, durationMs / 1000 - at);
      g.gain.setValueAtTime(t.fadeIn ? 0 : t.volume, at);
      if (t.fadeIn) g.gain.linearRampToValueAtTime(t.volume, at + t.fadeIn / 1000);
      if (t.fadeOut) {
        g.gain.setValueAtTime(t.volume, Math.max(at, at + len - t.fadeOut / 1000));
        g.gain.linearRampToValueAtTime(0, at + len);
      }
      for (const k of t.volumeKeyframes ?? []) g.gain.linearRampToValueAtTime(k.value, at + k.t / 1000);
      src.connect(g).connect(ctx.destination);
      src.start(at, t.offset / 1000, len);
    } catch {
      // Undecodable track is skipped; the video still exports.
    }
  }
  return ctx.startRendering();
}

/**
 * Renders the whole timeline (scenes in sequence, transitions as crossfades) to a
 * video file in the browser with WebCodecs + Mediabunny. Memory stays bounded: each
 * frame is drawn, captured and encoded before the next (encoder backpressure honoured).
 */
export async function exportVideo(doc: VDocument, opts: ExportOptions): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const mb = await import("mediabunny");
  const ab = opts.artboard;
  const scale = Math.min(1, opts.maxDimension / Math.max(ab.width, ab.height));
  const width = Math.round((ab.width * scale) / 2) * 2;
  const height = Math.round((ab.height * scale) / 2) * 2;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const renderer = new CanvasRenderer(doc, ab, ctx);
  await renderer.prepare();

  const useMp4 = await mb.canEncodeVideo("avc", { width, height });
  const videoCodec = useMp4 ? "avc" : "vp9";
  const audioCodec = useMp4 ? "aac" : "opus";
  const output = new mb.Output({ format: useMp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(), target: new mb.BufferTarget() });
  const video = new mb.CanvasSource(canvas, { codec: videoCodec, quality: mb.QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: opts.fps });
  const { starts, total } = sceneTimeline(doc);
  const audio = await mixAudio(doc, total);
  let audioSource: InstanceType<typeof mb.AudioBufferSource> | null = null;
  if (audio && (await mb.canEncodeAudio(audioCodec))) {
    audioSource = new mb.AudioBufferSource({ codec: audioCodec, quality: mb.QUALITY_HIGH });
    output.addAudioTrack(audioSource);
  }
  await output.start();

  const frames = Math.ceil((total / 1000) * opts.fps);
  const dt = 1 / opts.fps;
  for (let i = 0; i < frames; i++) {
    if (opts.signal.aborted) {
      await output.cancel();
      throw new DOMException("Export cancelled", "AbortError");
    }
    const tMs = (i / opts.fps) * 1000;
    let idx = 0;
    for (let s = 0; s < starts.length; s++) if (tMs >= starts[s]) idx = s;
    const scene = doc.scenes[idx];
    const local = tMs - starts[idx];
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    const tr = scene.transition;
    const transitionMs = idx > 0 && tr && tr.type !== "none" ? tr.duration : 0;
    if (transitionMs && local < transitionMs) {
      const prev = doc.scenes[idx - 1];
      renderer.draw(prev, prev.duration + local);
      renderer.draw(scene, local, local / transitionMs);
    } else {
      renderer.draw(scene, local);
    }
    await video.add(i * dt, dt);
    if (i % 5 === 0) opts.onProgress(i / frames);
  }
  if (audioSource && audio) await audioSource.add(audio);
  await output.finalize();
  opts.onProgress(1);
  const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer!;
  return { blob: new Blob([buffer], { type: useMp4 ? "video/mp4" : "video/webm" }), ext: useMp4 ? "mp4" : "webm" };
}
