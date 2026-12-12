import { __, sprintf } from "@wordpress/i18n";
import { domToCanvas, type Options } from "modern-screenshot";
import type { VDocument, VLayer, VScene } from "@vastcr/engine/core";
import { sampleLayer, clipBox, sceneTimeline, splitPlan, stateMatrix2D, type LayerState } from "@vastcr/engine/core";
import { CANVAS_FILTER } from "./canvas";
import { colorResolver, drawEffect, isCanvasFx, type DrawEnv, type EffectLayer } from "../../shared/effects";
import { fontStack } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";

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


type Level = {
  layer: Pick<VLayer, "animations"> & Partial<VLayer>;
  el: HTMLElement;
  rest: DOMMatrix;
  w: number;
  h: number;
  /** Clip drawing to this box in the level's own (animated) space: split-text units. */
  clipTo?: Rect;
};

type Sprite = {
  levels: Level[];
  /** Product of the levels' rest matrices (stage space), inverted. */
  restInv: DOMMatrix;
  kind: "raster" | "video" | "effect";
  /** Canvas effects: redrawn every frame by the shared drawer (src/shared/effects.ts). */
  fx?: { layer: EffectLayer; env: DrawEnv; scratch: HTMLCanvasElement };
  bitmap: ImageBitmap | null;
  crop: Rect;
  blend: GlobalCompositeOperation;
  /** Static frame opacity of the levels (baked into rasters, applied by hand for video). */
  frameAlpha: number;
  video: HTMLVideoElement | null;
  fit: "cover" | "contain";
  radius: number;
  blurCache: Map<number, ImageBitmap>;
  /** Added to scene time when sampling motion: global layers run on project time. */
  tOffset: number;
};

const STATIC = (l: VLayer) => !(l.animations?.length ?? 0);

/** A group is drawn as one bitmap unless something inside it moves on its own or is a video. */
function needsSplit(l: VLayer): boolean {
  return l.type === "group" && l.children.some((c) => c.type === "video" || isCanvasFx(c) || !STATIC(c) || needsSplit(c));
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

    let tOffset = 0;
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
          tOffset,
        };
        if (isCanvasFx(layer)) {
          sprite.kind = "effect";
          sprite.radius = (layer.radius ?? 0) * this.k;
          sprite.fx = { layer, env: { color: colorResolver(el), images: await this.loadImages(layer.assetIds), font: (f) => fontStack(f, fontCategory(f)) }, scratch: document.createElement("canvas") };
        } else if (layer.type === "video") {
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
          const units = layer.type === "text" && splitPlan(layer) ? [...el.querySelectorAll<HTMLElement>(".vx-u[data-u]")] : [];
          if (units.length) {
            await this.splitSprites(sprite, units, keep, restChain);
            continue;
          }
          sprite.bitmap = await this.raster(keep, sprite.crop, true);
        }
        this.sprites.push(sprite);
      }
    };
    await walk(this.scene.layers, this.stage, []);
    if (this.doc.globals?.layers.length) {
      const i = this.doc.scenes.findIndex((x) => x.id === this.scene.id);
      tOffset = i > 0 ? sceneTimeline(this.doc).starts[i] : 0;
      await walk(this.doc.globals.layers, this.stage, []);
    }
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
        const st = sampleLayer(lv.layer, t + sp.tOffset);
        alpha *= st.opacity;
        blur += st.blur * this.k;
        m = m.multiply(lv.rest).multiply(animMatrix(st, lv.w, lv.h, this.k));
        if (st.clip > 0) clips.push({ m, r: clipRect(st, lv.w, lv.h) });
        if (lv.layer.type === "group" && lv.layer.clip && lv !== sp.levels[sp.levels.length - 1]) clips.push({ m, r: { x: 0, y: 0, w: lv.w, h: lv.h } });
        if (lv.clipTo) clips.push({ m, r: lv.clipTo });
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
      } else if (sp.kind === "effect" && sp.fx) {
        // Draw at output resolution in the layer's own box, then place it with the motion matrix.
        const last = sp.levels[sp.levels.length - 1];
        const c = sp.fx.scratch;
        const cw = Math.max(1, Math.round(last.w * s));
        const chh = Math.max(1, Math.round(last.h * s));
        if (c.width !== cw) c.width = cw;
        if (c.height !== chh) c.height = chh;
        drawEffect(c.getContext("2d")!, sp.fx.layer, t + sp.tOffset, cw, chh, this.k * s, sp.fx.env);
        out.globalAlpha = alpha * sp.frameAlpha;
        if (blurPx > 0.3 && CANVAS_FILTER) out.filter = `blur(${blurPx}px)`;
        out.setTransform(m);
        if (sp.radius > 0) {
          out.beginPath();
          out.roundRect(0, 0, last.w, last.h, sp.radius);
          out.clip();
        }
        out.drawImage(c, 0, 0, last.w, last.h);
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
      this.warnings.push(sprintf(__("A layer could not be captured (%s)", "vastcr"), (e as Error).message));
      return null;
    }
  }

  /**
   * Split text: the layer box is drawn without its letters, then every word/letter unit is
   * its own sprite with its own motion (core/split.ts). Letters are captured in ONE raster
   * and cropped per unit, so a 40-letter headline costs two captures, not forty.
   */
  private async splitSprites(box: Sprite, units: HTMLElement[], keep: (n: Node) => boolean, restChain: DOMMatrix) {
    const layerLevel = box.levels[box.levels.length - 1];
    const plan = splitPlan(layerLevel.layer as VLayer)!;
    const hide = (v: string) => units.forEach((u) => (u.style.visibility = v));
    hide("hidden");
    box.bitmap = await this.raster(keep, box.crop, true);
    hide("");
    this.sprites.push(box);

    // Letters only: no box fill, shadow or padding background.
    const a = layerLevel.el.querySelector<HTMLElement>(":scope > .vx-a");
    const text = a?.querySelector<HTMLElement>(".vx-text");
    const saved = [a?.style.boxShadow, text?.style.background];
    if (a) a.style.boxShadow = "none";
    if (text) text.style.background = "none";
    const letters = await this.raster(keep, box.crop, true);
    if (a) a.style.boxShadow = saved[0] ?? "";
    if (text) text.style.background = saved[1] ?? "";
    if (!letters) return;

    const r = this.rs;
    for (const u of units) {
      const i = Number(u.dataset.u);
      const anims = plan.units[i];
      if (!anims) continue;
      const w = u.offsetWidth;
      const h = u.offsetHeight;
      // Small side padding keeps italic overhang; neighbours are separated by side bearings.
      const pad = h * 0.08;
      const level: Level = { layer: { type: "text", animations: anims } as Level["layer"], el: u, rest: new DOMMatrix().translate(u.offsetLeft, u.offsetTop), w, h, clipTo: { x: -pad, y: -pad, w: w + 2 * pad, h: h + 2 * pad } };
      const chain = restChain.multiply(level.rest);
      const crop = this.boundsOf(chain, -pad, -pad, w + 2 * pad, h + 2 * pad, box.crop);
      // Offsets in raster px from the letters bitmap's own (floored) origin.
      const px = Math.floor(crop.x * r);
      const py = Math.floor(crop.y * r);
      const bmp = await createImageBitmap(letters, px - Math.floor(box.crop.x * r), py - Math.floor(box.crop.y * r), Math.max(1, Math.ceil(crop.w * r)), Math.max(1, Math.ceil(crop.h * r)));
      this.sprites.push({ ...box, levels: [...box.levels, level], restInv: chain.inverse(), bitmap: bmp, crop: { x: px / r, y: py / r, w: crop.w, h: crop.h }, blurCache: new Map() });
    }
    letters.close();
  }

  /** Axis-aligned stage-space bounds of a local box, clamped to `within`. */
  private boundsOf(m: DOMMatrix, x: number, y: number, w: number, h: number, within: Rect): Rect {
    const pts = [new DOMPoint(x, y), new DOMPoint(x + w, y), new DOMPoint(x, y + h), new DOMPoint(x + w, y + h)].map((p) => m.transformPoint(p));
    const minX = Math.max(within.x, Math.min(...pts.map((p) => p.x)));
    const minY = Math.max(within.y, Math.min(...pts.map((p) => p.y)));
    const maxX = Math.min(within.x + within.w, Math.max(...pts.map((p) => p.x)));
    const maxY = Math.min(within.y + within.h, Math.max(...pts.map((p) => p.y)));
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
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

  private async loadImages(ids: string[]): Promise<DrawEnv["images"]> {
    const map: DrawEnv["images"] = new Map();
    await Promise.all(
      ids.map(
        (id) =>
          new Promise<void>((resolve) => {
            const src = this.doc.assets[id]?.src;
            if (!src) return resolve();
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              map.set(id, img);
              resolve();
            };
            img.onerror = () => {
              this.warnings.push(sprintf(__("An effect image could not be loaded: %s", "vastcr"), src.split("/").pop() ?? ""));
              resolve();
            };
            img.src = src;
          }),
      ),
    );
    return map;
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
      this.warnings.push(sprintf(__("A video could not be loaded and is left out: %s", "vastcr"), src.split("/").pop() ?? ""));
      releaseVideo(v);
      return null;
    }
    return v;
  }
}

/* ------------------------------------------------------------------ helpers */

/** The `.vx-a` motion transform (translate · rotate · scale · rotateY · skewX around the box centre), in stage px. */
export function animMatrix(st: LayerState, w: number, h: number, k: number): DOMMatrix {
  return new DOMMatrix(stateMatrix2D(st, w, h, k));
}

/** The reveal mask (`inset()` from stateToCss) as a rectangle in the layer box. */
export function clipRect(st: LayerState, w: number, h: number): Rect {
  return clipBox(st, w, h);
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
