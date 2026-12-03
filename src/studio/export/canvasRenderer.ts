import type { VArtboard, VDocument, VFill, VLayer, VScene } from "@vastcr/engine/core";
import { baseArtboard, clipBox, isHiddenOn, resolveFontSize, resolveFrame, sampleLayer, sceneHeight, sceneTimeline, stateMatrix2D } from "@vastcr/engine/core";
import { fontStack } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";
import { colorResolver, drawEffect } from "../../shared/effects";

/**
 * Canvas2D renderer for video export. Draws the same document model with the same
 * engine sampler as Studio and the website player, so motion and timing match.
 * Text layout is done here (canvas has no CSS), using the bundled fonts.
 */
export class CanvasRenderer {
  private images = new Map<string, HTMLImageElement>();
  private scratch = document.createElement("canvas");
  constructor(private doc: VDocument, private artboard: VArtboard, private ctx: CanvasRenderingContext2D) {}

  /** Preloads every image and font the export needs (must succeed before rendering). */
  async prepare(): Promise<string[]> {
    const missing: string[] = [];
    await Promise.all(
      Object.values(this.doc.assets)
        .filter((a) => a.kind === "image" || a.kind === "svg")
        .map(
          (a) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () => {
                this.images.set(a.id, img);
                resolve();
              };
              img.onerror = () => {
                missing.push(a.id);
                resolve();
              };
              img.src = a.src;
            }),
        ),
    );
    const families = new Set<string>();
    for (const s of this.doc.globals ? [...this.doc.scenes, this.doc.globals] : this.doc.scenes)
      for (const l of s.layers) {
        if ("style" in l && l.style && "fontFamily" in l.style && l.style.fontFamily) families.add(l.style.fontFamily);
        if (l.type === "effect" && l.fx.kind === "marquee") families.add(l.fx.style.fontFamily);
      }
    await Promise.all([...families].flatMap((f) => [400, 500, 600, 700].map((w) => document.fonts.load(`${w} 32px '${f}'`).catch(() => null))));
    return missing;
  }

  /** Draws `scene` at local time `t` (ms). `alpha` is used for crossfades. */
  draw(scene: VScene, t: number, alpha = 1) {
    const { ctx } = this;
    const ab = this.artboard;
    const H = sceneHeight(scene, ab);
    const sx = ctx.canvas.width / ab.width;
    const sy = ctx.canvas.height / H;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    this.fill(scene.background, 0, 0, ab.width, H);
    for (const l of scene.layers) this.layer(l, t);
    if (this.doc.globals) {
      const i = this.doc.scenes.findIndex((x) => x.id === scene.id);
      const offset = i > 0 ? sceneTimeline(this.doc).starts[i] : 0;
      for (const l of this.doc.globals.layers) this.layer(l, t + offset);
    }
    ctx.restore();
  }

  private fill(f: VFill | undefined, x: number, y: number, w: number, h: number, radius = 0) {
    const { ctx } = this;
    if (!f || f.type === "none") return;
    ctx.save();
    this.roundRect(x, y, w, h, radius);
    ctx.clip();
    if (f.type === "solid") {
      ctx.fillStyle = f.color;
      ctx.fillRect(x, y, w, h);
    } else if (f.type === "gradient") {
      let g: CanvasGradient;
      if (f.kind === "radial") g = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 2);
      else {
        const a = ((f.angle - 90) * Math.PI) / 180;
        const r = Math.abs(w * Math.cos(a)) / 2 + Math.abs(h * Math.sin(a)) / 2;
        g = ctx.createLinearGradient(x + w / 2 - Math.cos(a) * r, y + h / 2 - Math.sin(a) * r, x + w / 2 + Math.cos(a) * r, y + h / 2 + Math.sin(a) * r);
      }
      f.stops.forEach((s) => g.addColorStop(s.at, s.color));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    } else if (f.type === "image") {
      const img = this.images.get(f.assetId);
      if (img) this.drawImage(img, x, y, w, h, f.fit, f.focalX, f.focalY);
      if (f.overlay) {
        ctx.fillStyle = f.overlay;
        ctx.fillRect(x, y, w, h);
      }
    }
    ctx.restore();
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const { ctx } = this;
    ctx.beginPath();
    if (r > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else ctx.rect(x, y, w, h);
  }

  private drawImage(img: HTMLImageElement, x: number, y: number, w: number, h: number, fit: "cover" | "contain", fx = 0.5, fy = 0.5) {
    const ir = img.naturalWidth / img.naturalHeight;
    const br = w / h;
    let dw = w;
    let dh = h;
    if (fit === "cover" ? ir > br : ir < br) dw = h * ir;
    else dh = w / ir;
    this.ctx.drawImage(img, x + (w - dw) * fx, y + (h - dh) * fy, dw, dh);
  }

  private layer(l: VLayer, t: number) {
    const ab = this.artboard;
    if (isHiddenOn(l, ab.id)) return;
    const base = baseArtboard(this.doc);
    const k = ab.width / base.width;
    const f = resolveFrame(l, base, ab);
    const s = sampleLayer(l, t);
    const { ctx } = this;
    ctx.save();
    // Rest frame (position + rotation around the centre), then the shared motion matrix.
    ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
    ctx.rotate((f.rotation * Math.PI) / 180);
    ctx.translate(-f.w / 2, -f.h / 2);
    ctx.transform(...stateMatrix2D(s, f.w, f.h, k));
    ctx.globalAlpha *= (f.opacity ?? 1) * s.opacity;
    if (s.blur > 0) ctx.filter = `blur(${s.blur * k}px)`;
    if (s.clip > 0) {
      const r = clipBox(s, f.w, f.h);
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
    }
    const radius = (l.radius ?? 0) * k;
    if (l.shadow) {
      ctx.shadowColor = l.shadow.color;
      ctx.shadowBlur = l.shadow.blur * k;
      ctx.shadowOffsetX = l.shadow.x * k;
      ctx.shadowOffsetY = l.shadow.y * k;
    }
    switch (l.type) {
      case "image": {
        const img = this.images.get(l.assetId);
        if (img) {
          this.roundRect(0, 0, f.w, f.h, radius);
          ctx.clip();
          if (l.filter) ctx.filter = `brightness(${l.filter.brightness}) contrast(${l.filter.contrast}) saturate(${l.filter.saturate}) grayscale(${l.filter.grayscale})`;
          this.drawImage(img, 0, 0, f.w, f.h, l.fit, l.focalX, l.focalY);
        }
        break;
      }
      case "shape":
        if (l.shape === "rect" || l.shape === "ellipse") {
          if (l.shape === "ellipse") {
            ctx.beginPath();
            ctx.ellipse(f.w / 2, f.h / 2, f.w / 2, f.h / 2, 0, 0, Math.PI * 2);
            ctx.clip();
          }
          this.fill(l.fill, 0, 0, f.w, f.h, radius);
          if (l.stroke && l.stroke.width > 0) {
            ctx.strokeStyle = l.stroke.color;
            ctx.lineWidth = l.stroke.width * k * 2;
            this.roundRect(0, 0, f.w, f.h, radius);
            ctx.stroke();
          }
        } else if (l.shape === "line") {
          ctx.strokeStyle = l.stroke?.color ?? "#111";
          ctx.lineWidth = (l.stroke?.width ?? 2) * k;
          ctx.beginPath();
          ctx.moveTo(0, f.h / 2);
          ctx.lineTo(f.w, f.h / 2);
          ctx.stroke();
        } else if (l.path) {
          ctx.scale(f.w / 100, f.h / 100);
          const p = new Path2D(l.path);
          if (l.fill.type === "solid") {
            ctx.fillStyle = l.fill.color;
            ctx.fill(p);
          }
        }
        break;
      case "text": {
        this.fill(l.background, 0, 0, f.w, f.h, radius);
        const size = resolveFontSize(l, l.style.fontSize, base, ab);
        const pad = (l.padding ?? 0) * k;
        const lines = this.wrap(
          l.paragraphs.map((p) => p.runs.map((r) => r.text).join("")),
          `${l.style.italic ? "italic " : ""}${l.style.fontWeight} ${size}px ${fontStack(l.style.fontFamily, fontCategory(l.style.fontFamily))}`,
          f.w - 2 * pad,
          l.style.letterSpacing * size,
          l.style.transform,
        );
        const lh = size * l.style.lineHeight;
        const total = lines.length * lh;
        let y = pad + (l.style.verticalAlign === "middle" ? (f.h - total) / 2 : l.style.verticalAlign === "bottom" ? f.h - total - pad : 0);
        ctx.fillStyle = l.style.color;
        ctx.textBaseline = "middle";
        for (const line of lines) {
          const w = ctx.measureText(line).width;
          const x = l.style.align === "center" ? (f.w - w) / 2 : l.style.align === "right" ? f.w - pad - w : pad;
          ctx.fillText(line, x, y + lh / 2);
          y += lh;
        }
        break;
      }
      case "button": {
        const solid = l.variant === "solid";
        this.roundRect(0, 0, f.w, f.h, radius);
        if (solid) {
          ctx.fillStyle = l.background;
          ctx.fill();
        } else if (l.variant === "outline") {
          ctx.strokeStyle = l.background;
          ctx.lineWidth = 1.5 * k;
          ctx.stroke();
        }
        const size = resolveFontSize(l, l.style?.fontSize ?? 18, base, ab);
        ctx.font = `${l.style?.fontWeight ?? 600} ${size}px ${fontStack(l.style?.fontFamily ?? "Inter", fontCategory(l.style?.fontFamily ?? "Inter"))}`;
        ctx.fillStyle = solid ? l.color : l.background;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.fillText(l.label, f.w / 2, f.h / 2);
        break;
      }
      case "product-card": {
        this.fill({ type: "solid", color: l.theme.background }, 0, 0, f.w, f.h, radius);
        const snap = l.product.snapshot;
        const img = snap?.imageAssetId ? this.images.get(snap.imageAssetId) : undefined;
        const size = resolveFontSize(l, l.style?.fontSize ?? 18, base, ab);
        const bodyH = size * 5.2;
        if (img && l.show.image) {
          ctx.save();
          this.roundRect(0, 0, f.w, f.h - bodyH, radius);
          ctx.clip();
          this.drawImage(img, 0, 0, f.w, f.h - bodyH, "cover");
          ctx.restore();
        }
        ctx.fillStyle = l.theme.color;
        ctx.textBaseline = "top";
        let y = f.h - bodyH + size * 1.1;
        ctx.font = `600 ${size}px ${fontStack(l.style?.fontFamily ?? "Inter")}`;
        if (l.show.title && snap?.title) {
          ctx.fillText(this.ellipsize(snap.title, f.w - size * 2.4), size * 1.2, y);
          y += size * 1.4;
        }
        ctx.font = `400 ${size}px ${fontStack(l.style?.fontFamily ?? "Inter")}`;
        if (l.show.price && snap?.price) ctx.fillText(snap.price, size * 1.2, y);
        break;
      }
      case "hotspot":
        ctx.beginPath();
        ctx.arc(f.w / 2, f.h / 2, f.w / 2, 0, Math.PI * 2);
        ctx.fillStyle = l.dotColor;
        ctx.fill();
        break;
      case "gallery": {
        const cols = l.layout === "strip" ? l.assetIds.length : l.columns;
        const gap = l.gap * k;
        const rows = Math.ceil(l.assetIds.length / cols);
        const cw = (f.w - gap * (cols - 1)) / cols;
        const ch = (f.h - gap * (rows - 1)) / rows;
        l.assetIds.forEach((id, i) => {
          const img = this.images.get(id);
          if (!img) return;
          ctx.save();
          const x = (i % cols) * (cw + gap);
          const y = Math.floor(i / cols) * (ch + gap);
          this.roundRect(x, y, cw, ch, 0);
          ctx.clip();
          this.drawImage(img, x, y, cw, ch, "cover");
          ctx.restore();
        });
        break;
      }
      case "effect": {
        if (l.fx.kind === "beforeAfter") {
          const [b, a] = l.assetIds.map((id) => this.images.get(id));
          if (b) this.drawImage(b, 0, 0, f.w, f.h, "cover");
          if (a) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(f.w * l.fx.position, 0, f.w * (1 - l.fx.position), f.h);
            ctx.clip();
            this.drawImage(a, 0, 0, f.w, f.h, "cover");
            ctx.restore();
          }
          ctx.fillStyle = l.fx.handleColor.startsWith("#") ? l.fx.handleColor : "#fff";
          ctx.fillRect(f.w * l.fx.position - k, 0, 2 * k, f.h);
          break;
        }
        // Same drawer as Studio and the website, on a scratch canvas at output resolution.
        const m = ctx.getTransform();
        const sc = Math.hypot(m.a, m.b) || 1;
        const cw = Math.max(1, Math.round(f.w * sc));
        const chh = Math.max(1, Math.round(f.h * sc));
        this.scratch.width = cw;
        this.scratch.height = chh;
        drawEffect(this.scratch.getContext("2d")!, l, t, cw, chh, k * sc, { color: colorResolver(document.documentElement), images: this.images, font: (fam) => fontStack(fam, fontCategory(fam)) });
        ctx.drawImage(this.scratch, 0, 0, f.w, f.h);
        break;
      }
      case "group":
        for (const c of l.children) this.layer(c, t);
        break;
      case "video":
        // Video layers export their poster frame (frame-accurate video decoding is not supported yet).
        if (l.posterAssetId && this.images.get(l.posterAssetId)) this.drawImage(this.images.get(l.posterAssetId)!, 0, 0, f.w, f.h, l.fit);
        break;
    }
    ctx.restore();
  }

  private ellipsize(text: string, max: number) {
    if (this.ctx.measureText(text).width <= max) return text;
    let s = text;
    while (s.length > 1 && this.ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
    return `${s}…`;
  }

  private wrap(paragraphs: string[], font: string, width: number, letterSpacing: number, transform: string): string[] {
    const { ctx } = this;
    ctx.font = font;
    if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
    const out: string[] = [];
    for (let p of paragraphs) {
      if (transform === "uppercase") p = p.toUpperCase();
      else if (transform === "lowercase") p = p.toLowerCase();
      const words = p.split(/\s+/);
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > width && line) {
          out.push(line);
          line = w;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  }
}
