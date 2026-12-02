import { boot } from "../bootstrap";

/**
 * WebCodecs encoding through Mediabunny: H.264/AAC in MP4 when the browser can, otherwise
 * VP9/Opus in WebM. Firefox has no native AAC encoder: Mediabunny's WASM one fills the gap.
 */
export type EncoderSupport = { video: boolean; container: "mp4" | "webm" | null; audio: boolean };

let aacPolyfill: Promise<void> | null = null;

/**
 * Loads Mediabunny's WASM AAC encoder (assets/build/vendor, copied by bin/copy-vendor.mjs) and
 * registers it with our Mediabunny instance. Its UMD build reads Mediabunny from a global.
 */
function loadAacEncoder(mb: typeof import("mediabunny")): Promise<void> {
  const w = window as unknown as { Mediabunny?: unknown; MediabunnyAacEncoder?: { registerAacEncoder: () => void } };
  w.Mediabunny = mb;
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${boot().assetsUrl}build/vendor/mediabunny-aac-encoder.min.js`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("AAC encoder could not be loaded"));
    document.head.appendChild(s);
  }).then(() => w.MediabunnyAacEncoder?.registerAacEncoder());
}

export async function encoderSupport(width: number, height: number): Promise<EncoderSupport> {
  if (typeof VideoEncoder === "undefined") return { video: false, container: null, audio: false };
  const mb = await import("mediabunny");
  if (await mb.canEncodeVideo("avc", { width, height }).catch(() => false)) {
    let audio = await mb.canEncodeAudio("aac").catch(() => false);
    if (!audio) {
      aacPolyfill ??= loadAacEncoder(mb).catch(() => undefined);
      await aacPolyfill;
      audio = await mb.canEncodeAudio("aac").catch(() => false);
    }
    return { video: true, container: "mp4", audio };
  }
  if (await mb.canEncodeVideo("vp9", { width, height }).catch(() => false)) {
    return { video: true, container: "webm", audio: await mb.canEncodeAudio("opus").catch(() => false) };
  }
  return { video: false, container: null, audio: false };
}

export type VideoWriter = {
  ext: "mp4" | "webm";
  /** Await it: honours encoder backpressure so memory stays bounded. */
  addFrame: (timestamp: number, duration: number) => Promise<void>;
  addAudio: (buffer: AudioBuffer) => Promise<void>;
  finish: () => Promise<Blob>;
  cancel: () => Promise<void>;
};

export async function createWriter(canvas: HTMLCanvasElement, opts: { container: "mp4" | "webm"; fps: number; withAudio: boolean }): Promise<VideoWriter> {
  const mb = await import("mediabunny");
  const mp4 = opts.container === "mp4";
  const output = new mb.Output({
    // moov atom up front so platforms can start processing before the upload finishes
    format: mp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
    target: new mb.BufferTarget(),
  });
  const video = new mb.CanvasSource(canvas, { codec: mp4 ? "avc" : "vp9", bitrate: mb.QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: opts.fps });
  const audio = opts.withAudio ? new mb.AudioBufferSource({ codec: mp4 ? "aac" : "opus", bitrate: 192_000 }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  return {
    ext: mp4 ? "mp4" : "webm",
    addFrame: (t, d) => video.add(t, d),
    addAudio: async (buffer) => {
      if (audio) await audio.add(buffer);
    },
    finish: async () => {
      await output.finalize();
      return new Blob([(output.target as InstanceType<typeof mb.BufferTarget>).buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
    },
    cancel: () => output.cancel(),
  };
}
