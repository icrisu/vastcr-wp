import { domToCanvas, type Options } from "modern-screenshot";
import type { VDocument, VLayer, VScene } from "@vastcr/engine/core";
import { sampleLayer, type LayerState } from "@vastcr/engine/core";
import { CANVAS_FILTER } from "./canvas";

/**
 * Turns a scene rendered by StageView (see stageHost.tsx) into video frames.
 *
 * Each layer is rasterized ONCE at rest from the real DOM (modern-screenshot, SVG foreignObject),
 * so text, gradients, shadows, radii and SVG shapes look exactly like the editor. Per frame the
 * bitmaps are redrawn with the layer's motion state from the engine's own sampler (`sampleLayer`,
 * the function the Studio preview and the website player use), so timing is frame-identical.
 * Video layers and video backgrounds are drawn live from a seeked <video>.
 *
 * Ported from appetit-app's LayerCompositor (lib/signage/video/capture.ts).
 */

export type Rect = { x: number; y: number; w: number; h: number };


type Level = { layer: VLayer; el: HTMLElement; rest: DOMMatrix; w: number; h: number };

type Sprite = {
  levels: Level[];
  /** Product of the levels' rest matrices (stage space), inverted. */
  restInv: DOMMatrix;
  kind: "raster" | "video";
  bitmap: ImageBitmap | null;
  crop: Rect;
  blend: GlobalCompositeOperation;
  /** Static frame opacity of the levels (baked into rasters, applied by hand for video). */
  frameAlpha: number;
  video: HTMLVideoElement | null;
  fit: "cover" | "contain";
  radius: number;
  blurCache: Map<number, ImageBitmap>;
};

const STATIC = (l: VLayer) => !(l.animations?.length ?? 0);

/** A group is drawn as one bitmap unless something inside it moves on its own or is a video. */
function needsSplit(l: VLayer): boolean {
  return l.type === "group" && l.children.some((c) => c.type === "video" || !STATIC(c) || needsSplit(c));
}

function childLayerEl(container: HTMLElement, id: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`:scope > [data-layer="${CSS.escape(id)}"]`);
}

export class StageCompositor {
  private sprites: Sprite[] = [];
  private bg: ImageBitmap | null = null;
  private bgVideo: HTMLVideoElement | null = null;
  private rs = 1;
  readonly warnings: string[] = [];

  /**
   * @param stage `.vx-stage` laid out at the artboard width (1 px = 1 artboard unit)
   * @param k artboard.width / base artboard width (engine motion values are in base units)
   */
  constructor(
    private doc: VDocument,
    private scene: VScene,
    private stage: HTMLElement,
    private k: number,
  ) {}

  get width() {
    return this.stage.offsetWidth;
  }
  get height() {
    return this.stage.offsetHeight;
  }

  /** Rasterize background and layers. `rasterScale` = output px per stage px (sharpness). */
  async prepare(rasterScale: number) {
    this.rs = Math.min(3, Math.max(0.25, rasterScale));
    const W = this.width;
    const H = this.height;

    this.bg = await this.raster((n) => !(n instanceof HTMLElement && n.hasAttribute("data-layer")), { x: 0, y: 0, w: W, h: H });
    const bgFill = this.scene.background;
    if (bgFill.type === "video" && this.doc.assets[bgFill.assetId]) this.bgVideo = await this.openVideo(this.doc.assets[bgFill.assetId].src);

    const walk = async (layers: VLayer[], container: HTMLElement, parents: Level[]) => {
      for (const layer of layers) {
        const el = childLayerEl(container, layer.id);
        if (!el) continue; // hidden on this artboard
        const level: Level = { layer, el, rest: new DOMMatrix().translate(el.offsetLeft, el.offsetTop).multiply(elMatrix(el, getComputedStyle(el))), w: el.offsetWidth, h: el.offsetHeight };
        const levels = [...parents, level];
        if (needsSplit(layer)) {
          const group = el.querySelector<HTMLElement>(":scope > .vx-a > .vx-group");
          if (group && layer.type === "group") await walk(layer.children, group, levels);
          continue;
        }
        const restChain = levels.reduce((m, l) => m.multiply(l.rest), new DOMMatrix());
        const frameAlpha = levels.reduce((a, l) => a * num(getComputedStyle(l.el).opacity), 1);
        const blend = (getComputedStyle(el).mixBlendMode || "normal") as string;
        const sprite: Sprite = {
          levels,
          restInv: restChain.inverse(),
          kind: "raster",
          bitmap: null,
          crop: this.cropFor(restChain, level.w, level.h),
          blend: (blend === "normal" ? "source-over" : blend) as GlobalCompositeOperation,
          frameAlpha,
          video: null,
          fit: "cover",
          radius: 0,
          blurCache: new Map(),
        };
        if (layer.type === "video") {
          const asset = this.doc.assets[layer.assetId];
          sprite.kind = "video";
          sprite.fit = layer.fit;
          sprite.radius = (layer.radius ?? 0) * this.k;
          sprite.video = asset ? await this.openVideo(asset.src) : null;
        } else {
          // Only this layer (and the groups it sits in); the background is a sprite of its own.
          const keep = (n: Node) => {
            if (!(n instanceof HTMLElement)) return true;
            if (n.classList.contains("vx-bg")) return false;
            return !n.hasAttribute("data-layer") || n === el || n.contains(el) || el.contains(n);
          };
          sprite.bitmap = await this.raster(keep, sprite.crop, true);
        }
        this.sprites.push(sprite);
      }
    };
    await walk(this.scene.layers, this.stage, []);
  }

  /** Draws the scene at scene time `t` (ms) into `dest` (output pixels). */
  async draw(out: CanvasRenderingContext2D, t: number, dest: Rect) {
    const W = this.width;
    const H = this.height;
    const s = dest.w / W;
    const base = new DOMMatrix().translate(dest.x, dest.y).scale(s, dest.h / H);
    out.save();
    out.beginPath();
    out.rect(dest.x, dest.y, dest.w, dest.h);
    out.clip();
    if (this.bg) {
      out.setTransform(base.scale(1 / this.rs));
      out.drawImage(this.bg, 0, 0);
    }
    if (this.bgVideo && (await seekVideo(this.bgVideo, t))) {
      out.setTransform(base);
      drawFitted(out, this.bgVideo, 0, 0, W, H, "cover");
    }

    for (const sp of this.sprites) {
      let alpha = 1;
      let blur = 0;
      let m = base;
      const clips: { m: DOMMatrix; r: Rect }[] = [];
      for (const lv of sp.levels) {
        const st = sampleLayer(lv.layer, t);
        alpha *= st.opacity;
        blur += st.blur * this.k;
        m = m.multiply(lv.rest).multiply(animMatrix(st, lv.w, lv.h, this.k));
        if (st.clip > 0) clips.push({ m, r: clipRect(st, lv.w, lv.h) });
        if (lv.layer.type === "group" && lv.layer.clip && lv !== sp.levels[sp.levels.length - 1]) clips.push({ m, r: { x: 0, y: 0, w: lv.w, h: lv.h } });
      }
      if (alpha <= 0.002) continue;

      out.save();
      out.globalCompositeOperation = sp.blend;
      for (const c of clips) {
        out.setTransform(c.m);
        out.beginPath();
        out.rect(c.r.x, c.r.y, c.r.w, c.r.h);
        out.clip();
      }
      const blurPx = blur * s;
      if (sp.kind === "video") {
        out.globalAlpha = alpha * sp.frameAlpha;
        if (blurPx > 0.3 && CANVAS_FILTER) out.filter = `blur(${blurPx}px)`;
        const last = sp.levels[sp.levels.length - 1];
        if (sp.video && (await seekVideo(sp.video, t))) {
          out.setTransform(m);
          if (sp.radius > 0) {
            out.beginPath();
            out.roundRect(0, 0, last.w, last.h, sp.radius);
            out.clip();
          }
          drawFitted(out, sp.video, 0, 0, last.w, last.h, sp.fit);
        }
      } else if (sp.bitmap) {
        out.globalAlpha = alpha;
        let bmp = sp.bitmap;
        if (blurPx > 0.3) {
          if (CANVAS_FILTER) out.filter = `blur(${blurPx}px)`;
          else bmp = await this.softBlur(sp, blurPx / s);
        }
        out.setTransform(m.multiply(sp.restInv).scale(1 / this.rs));
        out.drawImage(bmp, sp.crop.x * this.rs, sp.crop.y * this.rs);
      }
      out.restore();
    }
    out.restore();
  }

  dispose() {
    this.bg?.close();
    for (const sp of this.sprites) {
      sp.bitmap?.close();
      sp.blurCache.forEach((b) => b.close());
      if (sp.video) releaseVideo(sp.video);
    }
    if (this.bgVideo) releaseVideo(this.bgVideo);
    this.sprites = [];
  }

  /* ---------------------------------------------------------------- internals */

  private async raster(filter: (n: Node) => boolean, crop: Rect, transparent = false): Promise<ImageBitmap | null> {
    const W = this.width;
    const H = this.height;
    const opts: Options = {
      width: W,
      height: H,
      scale: this.rs,
      backgroundColor: null,
      // Live video is drawn per frame; the DOM <video> would only give a poster or black frame.
      filter: (n) => !(n instanceof HTMLVideoElement) && filter(n),
      ...(transparent ? { style: { background: "transparent" } } : {}),
    };
    try {
      const canvas = await domToCanvas(this.stage, opts);
      const r = this.rs;
      return await createImageBitmap(canvas, Math.floor(crop.x * r), Math.floor(crop.y * r), Math.max(1, Math.ceil(crop.w * r)), Math.max(1, Math.ceil(crop.h * r)));
    } catch (e) {
      this.warnings.push(`A layer could not be captured (${(e as Error).message})`);
      return null;
    }
  }

  /** Rest-state box of a layer in stage space, padded for shadows and overflowing text. */
  private cropFor(m: DOMMatrix, w: number, h: number): Rect {
    const pad = Math.round(Math.max(this.width, this.height) * 0.08);
    const pts = [new DOMPoint(0, 0), new DOMPoint(w, 0), new DOMPoint(0, h), new DOMPoint(w, h)].map((p) => m.transformPoint(p));
    const minX = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.x)) - pad));
    const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y)) - pad));
    const maxX = Math.min(this.width, Math.ceil(Math.max(...pts.map((p) => p.x)) + pad));
    const maxY = Math.min(this.height, Math.ceil(Math.max(...pts.map((p) => p.y)) + pad));
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }

  /** Blur without ctx.filter (Safari): downscale then upscale, cached in 2 px steps. */
  private async softBlur(sp: Sprite, stagePx: number): Promise<ImageBitmap> {
    const key = Math.max(2, Math.round(stagePx / 2) * 2);
    const hit = sp.blurCache.get(key);
    if (hit) return hit;
    const src = sp.bitmap!;
    const f = Math.max(1.5, key / 2);
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round(src.width / f));
    small.height = Math.max(1, Math.round(src.height / f));
    const sc = small.getContext("2d")!;
    sc.imageSmoothingQuality = "high";
    sc.drawImage(src, 0, 0, small.width, small.height);
    const big = document.createElement("canvas");
    big.width = src.width;
    big.height = src.height;
    const bc = big.getContext("2d")!;
    bc.imageSmoothingQuality = "high";
    bc.drawImage(small, 0, 0, big.width, big.height);
    const bmp = await createImageBitmap(big);
    sp.blurCache.set(key, bmp);
    if (sp.blurCache.size > 16) {
      const first = sp.blurCache.keys().next().value!;
      sp.blurCache.get(first)?.close();
      sp.blurCache.delete(first);
    }
    return bmp;
  }

  private async openVideo(src: string): Promise<HTMLVideoElement | null> {
    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = src;
    const ok = await new Promise<boolean>((resolve) => {
      v.onloadeddata = () => resolve(true);
      v.onerror = () => resolve(false);
      setTimeout(() => resolve(v.readyState >= 2), 15_000);
    });
    if (!ok) {
      this.warnings.push(`A video could not be loaded and is left out: ${src.split("/").pop()}`);
      releaseVideo(v);
      return null;
    }
    return v;
  }
}

/* ------------------------------------------------------------------ helpers */

/** The `.vx-a` motion transform (translate · rotate · scale around the box centre), in stage px. */
export function animMatrix(st: LayerState, w: number, h: number, k: number): DOMMatrix {
  return new DOMMatrix()
    .translate(w / 2, h / 2)
    .translate(st.x * k, st.y * k)
    .rotate(st.rotate)
    .scale(st.scale)
    .translate(-w / 2, -h / 2);
}

/** The reveal mask (`inset()` from stateToCss) as a rectangle in the layer box. */
export function clipRect(st: LayerState, w: number, h: number): Rect {
  const c = st.clip / 100;
  return st.clipSide === "bottom" ? { x: 0, y: h * c, w, h: h * (1 - c) } : { x: 0, y: 0, w: w * (1 - c), h };
}

/** CSS transform of an element in its parent's box, transform-origin applied. */
function elMatrix(el: HTMLElement, cs: CSSStyleDeclaration): DOMMatrix {
  if (!cs.transform || cs.transform === "none") return new DOMMatrix();
  const [ox, oy] = (cs.transformOrigin || "0px 0px").split(" ").map((v) => parseFloat(v) || 0);
  return new DOMMatrix().translate(ox, oy).multiply(new DOMMatrix(cs.transform)).translate(-ox, -oy);
}

function num(v: string) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 1;
}

/** object-fit for a <video> drawn into a box. */
function drawFitted(out: CanvasRenderingContext2D, v: HTMLVideoElement, x: number, y: number, w: number, h: number, fit: "cover" | "contain") {
  const vw = v.videoWidth || w;
  const vh = v.videoHeight || h;
  const s = fit === "cover" ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
  const dw = vw * s;
  const dh = vh * s;
  if (fit === "cover") {
    out.save();
    out.beginPath();
    out.rect(x, y, w, h);
    out.clip();
    out.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    out.restore();
  } else {
    out.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
}

/** Seeks a (looping) video to scene time `t` (ms) and waits for the frame. */
async function seekVideo(v: HTMLVideoElement, t: number): Promise<boolean> {
  if (!v.duration || !Number.isFinite(v.duration)) return v.readyState >= 2;
  const target = (t / 1000) % v.duration;
  if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return true;
  await new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener("seeked", done);
      resolve();
    };
    v.addEventListener("seeked", done);
    v.currentTime = target;
    setTimeout(done, 3000);
  });
  return v.readyState >= 2;
}

function releaseVideo(v: HTMLVideoElement) {
  v.removeAttribute("src");
  v.load();
}
