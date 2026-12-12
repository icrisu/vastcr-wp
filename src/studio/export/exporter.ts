import { __, _n, sprintf } from "@wordpress/i18n";
import type { VArtboard, VDocument, VScene } from "@vastcr/engine/core";
import { baseArtboard, sceneHeight, sceneTimeline } from "@vastcr/engine/core";
import { CanvasRenderer } from "./canvasRenderer";
import { CANVAS_FILTER } from "./canvas";
import { StageCompositor, type Rect } from "./compositor";
import { createWriter, encoderSupport } from "./encode";
import { formatSize, placeStage, sameShape, type FitMode, type FormatKey } from "./formats";
import { mountStage, type MountedStage } from "./stageHost";
import { drawTransition } from "./transitions";

export type ExportProgress = { frame: number; total: number; eta: number | null };

export type ExportOptions = {
  format: FormatKey;
  /** The artboard to render (see pickArtboard). */
  artboard: VArtboard;
  fit: FitMode;
  /** Short side in px. */
  quality: 720 | 1080 | 1440;
  fps: 24 | 30 | 60;
  /** Mixed soundtrack (see audio.ts mixAudio), or null for a silent video. */
  audio: AudioBuffer | null;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
};

export type ExportResult = { blob: Blob; ext: "mp4" | "webm"; width: number; height: number; silent: boolean; warnings: string[] };

export class VideoExportError extends Error {
  constructor(public code: "unsupported" | "failed", message: string) {
    super(message);
  }
}

/** Draws one scene at a scene time into a box of the output frame. */
interface SceneDrawer {
  draw(ctx: CanvasRenderingContext2D, t: number, dest: Rect): Promise<void>;
  dispose(): void;
}

/** DOM capture (exactly what Studio shows); falls back to the Canvas2D renderer if capture fails. */
async function openScene(doc: VDocument, scene: VScene, ab: VArtboard, rasterScale: number, warnings: string[]): Promise<SceneDrawer> {
  let mounted: MountedStage | null = null;
  try {
    mounted = await mountStage(doc, scene, ab);
    if (mounted.missing.length) warnings.push(sprintf(_n("%1$d image in “%2$s” could not be loaded", "%1$d images in “%2$s” could not be loaded", mounted.missing.length, "vastcr"), mounted.missing.length, scene.name));
    const comp = new StageCompositor(doc, scene, mounted.stage, ab.width / baseArtboard(doc).width);
    await comp.prepare(rasterScale);
    warnings.push(...comp.warnings);
    const m = mounted;
    return {
      draw: (ctx, t, dest) => comp.draw(ctx, t, dest),
      dispose: () => {
        comp.dispose();
        m.unmount();
      },
    };
  } catch (e) {
    mounted?.unmount();
    warnings.push(sprintf(__("“%1$s” used the simplified renderer (%2$s)", "vastcr"), scene.name, (e as Error).message));
    const H = sceneHeight(scene, ab);
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(ab.width * rasterScale));
    c.height = Math.max(2, Math.round(H * rasterScale));
    const cctx = c.getContext("2d")!;
    const r = new CanvasRenderer(doc, ab, cctx);
    await r.prepare();
    return {
      draw: async (ctx, t, dest) => {
        cctx.setTransform(1, 0, 0, 1, 0, 0);
        cctx.clearRect(0, 0, c.width, c.height);
        r.draw(scene, t);
        ctx.drawImage(c, dest.x, dest.y, dest.w, dest.h);
      },
      dispose: () => undefined,
    };
  }
}

const sleep0 = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Renders the whole timeline (scenes in order, with their transitions) to a video file in the
 * browser: frames are captured from the Studio's own stage DOM, encoded with WebCodecs and
 * muxed by Mediabunny. Each frame is encoded before the next is drawn (bounded memory).
 */
export async function exportVideo(doc: VDocument, opts: ExportOptions): Promise<ExportResult> {
  const ab = opts.artboard;
  const { width, height } = formatSize(opts.format, ab, opts.quality);
  const support = await encoderSupport(width, height);
  if (!support.video || !support.container) throw new VideoExportError("unsupported", __("This browser can’t encode video at this size.", "vastcr"));
  const withAudio = !!opts.audio && support.audio;
  const warnings: string[] = [];

  const frame = (w = width, h = height) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return { c, ctx: c.getContext("2d", { alpha: false })! };
  };
  const out = frame();
  const cur = frame();
  const prev = frame();
  const tiny = frame(Math.max(2, Math.round(width / 24)), Math.max(2, Math.round(height / 24)));
  const blurUnit = Math.min(width, height) / 1080;

  const writer = await createWriter(out.c, { container: support.container, fps: opts.fps, withAudio });
  const scenes: (SceneDrawer | null)[] = doc.scenes.map(() => null);
  const stageCanvases = new Map<number, ReturnType<typeof frame>>();

  /** One scene, placed in the output format (letterboxed on a blurred copy, or cropped). */
  const renderScene = async (idx: number, t: number, target: ReturnType<typeof frame>) => {
    const scene = doc.scenes[idx];
    const H = sceneHeight(scene, ab);
    const box = placeStage(ab.width, H, width, height, opts.fit);
    const drawer = scenes[idx]!;
    const g = target.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, width, height);
    const letterboxed = opts.fit === "fit" && !sameShape({ width: ab.width, height: H }, { width, height });
    if (!letterboxed) {
      await drawer.draw(g, t, box);
      return;
    }
    let sc = stageCanvases.get(idx);
    if (!sc) {
      sc = frame(Math.max(2, Math.round(box.w)), Math.max(2, Math.round(box.h)));
      stageCanvases.set(idx, sc);
    }
    sc.ctx.setTransform(1, 0, 0, 1, 0, 0);
    sc.ctx.fillStyle = "#000";
    sc.ctx.fillRect(0, 0, sc.c.width, sc.c.height);
    await drawer.draw(sc.ctx, t, { x: 0, y: 0, w: sc.c.width, h: sc.c.height });
    const cover = placeStage(sc.c.width, sc.c.height, width, height, "fill");
    if (CANVAS_FILTER) {
      g.filter = `blur(${36 * blurUnit}px) brightness(0.62)`;
      g.drawImage(sc.c, cover.x, cover.y, cover.w, cover.h);
      g.filter = "none";
    } else {
      // Safari: no canvas filter. Scale down hard, scale back up smoothly, darken.
      const tc = placeStage(sc.c.width, sc.c.height, tiny.c.width, tiny.c.height, "fill");
      tiny.ctx.imageSmoothingQuality = "high";
      tiny.ctx.drawImage(sc.c, tc.x, tc.y, tc.w, tc.h);
      g.imageSmoothingQuality = "high";
      g.drawImage(tiny.c, 0, 0, width, height);
      g.fillStyle = "rgba(0,0,0,.38)";
      g.fillRect(0, 0, width, height);
    }
    g.drawImage(sc.c, box.x, box.y, box.w, box.h);
  };

  const ensure = async (idx: number) => {
    if (scenes[idx]) return;
    const H = sceneHeight(doc.scenes[idx], ab);
    const box = placeStage(ab.width, H, width, height, opts.fit);
    scenes[idx] = await openScene(doc, doc.scenes[idx], ab, box.w / ab.width, warnings);
  };
  const release = (idx: number) => {
    scenes[idx]?.dispose();
    scenes[idx] = null;
    stageCanvases.delete(idx);
  };

  try {
    const { starts, total: totalMs } = sceneTimeline(doc);
    const total = Math.max(1, Math.ceil((totalMs / 1000) * opts.fps));
    const started = performance.now();
    let active = -1;
    for (let i = 0; i < total; i++) {
      if (opts.signal.aborted) throw new DOMException("Export cancelled", "AbortError");
      const tMs = (i / opts.fps) * 1000;
      let idx = 0;
      for (let s = 0; s < starts.length; s++) if (tMs >= starts[s]) idx = s;
      if (idx !== active) {
        // Keep only the scene before this one (for its transition) in memory.
        for (let s = 0; s < idx - 1; s++) release(s);
        await ensure(idx);
        active = idx;
      }
      const scene = doc.scenes[idx];
      const local = tMs - starts[idx];
      const tr = scene.transition;
      if (idx > 0 && tr && tr.type !== "none" && tr.duration > 0 && local < tr.duration) {
        await ensure(idx - 1);
        const before = doc.scenes[idx - 1];
        await renderScene(idx - 1, before.duration + local, prev);
        await renderScene(idx, local, cur);
        drawTransition(out.ctx, prev.c, cur.c, tr, local, blurUnit);
      } else {
        if (idx > 0 && scenes[idx - 1]) release(idx - 1);
        await renderScene(idx, local, out);
      }
      await writer.addFrame(i / opts.fps, 1 / opts.fps);
      const done = i + 1;
      if (done % 6 === 0 || done === total) {
        const elapsed = performance.now() - started;
        opts.onProgress({ frame: done, total, eta: done > 30 ? (elapsed / done) * (total - done) : null });
        await sleep0();
      }
    }
    if (withAudio && opts.audio) await writer.addAudio(opts.audio);
    const blob = await writer.finish();
    return { blob, ext: writer.ext, width, height, silent: !!opts.audio && !withAudio, warnings: [...new Set(warnings)] };
  } catch (e) {
    await writer.cancel().catch(() => undefined);
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    if (e instanceof VideoExportError) throw e;
    throw new VideoExportError("failed", (e as Error).message);
  } finally {
    scenes.forEach((_, i) => release(i));
  }
}
