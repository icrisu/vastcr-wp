import type { VAnimation, VAsset, VBrand, VDocument, VFill, VLayer, VProjectType, VScene, VTextStyle, VTrack, VTransition } from "../../schema/document";
import { cleanBrand, createBlankDocument } from "../blank";
import { adaptSceneToArtboard } from "../adapt";
import { closeUp } from "../beats";
import { alignPrices, priceFrame } from "../price";
import { applyOperations } from "../../ops/apply";
import { isEntry, type CatalogProduct } from "../lookbook";

/**
 * Small, pure toolkit for code-built templates. A template is a function of its inputs
 * (title, brand, products, media) that returns a document; ids come from a seeded
 * counter so the same inputs give the same document (stable previews and tests).
 */

export type TemplateInput = {
  title: string;
  brand?: Partial<VBrand> | null;
  products?: CatalogProduct[];
  /** Images chosen from the media library, used before product images. */
  images?: VAsset[];
  /** Plugin URL of the bundled placeholder art (…/assets/templates/), used when nothing else fills a slot. */
  placeholderBase?: string;
};

export type Frame = [x: number, y: number, w: number, h: number];
type AnimOpts = { kind?: VAnimation["kind"]; intensity?: number; easing?: VAnimation["easing"]; split?: VAnimation["split"]; iterations?: number; tracks?: VTrack[] };

/** Number of bundled abstract placeholder images (assets/templates/ph-N.svg). */
export const PLACEHOLDERS = 6;

export class Kit {
  readonly doc: VDocument;
  readonly products: CatalogProduct[];
  private n = 0;
  private fonts = new Set<string>();
  private slotIds: (string | null)[] = [];

  constructor(
    type: VProjectType,
    readonly input: TemplateInput,
    readonly key: string,
  ) {
    this.doc = createBlankDocument(type, input.title, `p_${key}`);
    this.doc.scenes = [];
    this.products = (input.products ?? []).filter((p) => !!p);
    // Image slots: media picks first, then product photos, then placeholder art.
    for (const a of input.images ?? []) this.slotIds.push(this.addAsset(a));
    const wp = (im: NonNullable<CatalogProduct["image"]>, title: string) => this.addAsset({ id: `wp${im.wpId}`, kind: "image", src: im.src, wpId: im.wpId, width: im.width, height: im.height, alt: (im.alt || title).slice(0, 500) });
    for (const p of this.products) if (p.image) this.slotIds.push(wp(p.image, p.title));
    // Then gallery images (ACF or meta galleries of entries), after every main photo.
    for (const p of this.products) for (const im of p.gallery ?? []) if (!this.doc.assets[`wp${im.wpId}`]) this.slotIds.push(wp(im, p.title));
  }

  /** True when the content is posts or custom post type entries: no prices, no cart. */
  get entries(): boolean {
    return this.products.length > 0 && this.products.every(isEntry);
  }

  /** The call to action for an item: the template's shop label, or "Read more" for entries. */
  cta(p: CatalogProduct | undefined, shop: string): string {
    return isEntry(p) ? "Read more" : shop;
  }

  id(prefix: string): string {
    return `${prefix}_${this.key.replace(/[^a-z0-9]/gi, "").slice(0, 10)}${(++this.n).toString(36)}`;
  }

  private addAsset(a: VAsset): string {
    this.doc.assets[a.id] ??= a;
    return a.id;
  }

  /** Asset id for image slot i (wraps around real images), a placeholder, or null. */
  image(i: number, placeholder = i): string | null {
    const real = this.slotIds.filter((x): x is string => !!x);
    if (real.length) return real[i % real.length];
    const base = this.input.placeholderBase;
    if (!base) return null;
    const n = (placeholder % PLACEHOLDERS) + 1;
    return this.addAsset({ id: `ph${n}`, kind: "image", src: `${base.replace(/\/?$/, "/")}ph-${n}.svg`, width: 1600, height: 1200, alt: "" });
  }

  /** True when slot images are the user's own (not placeholders). */
  get hasImages(): boolean {
    return this.slotIds.some(Boolean);
  }

  product(i: number): CatalogProduct | undefined {
    return this.products.length ? this.products[i % this.products.length] : undefined;
  }

  /** Brand colour for a role, else the template's own. */
  color(role: "primary" | "accent" | "background" | "text" | "muted" | "surface", fallback: string): string {
    return (this.input.brand?.colors as Record<string, string | undefined> | undefined)?.[role] ?? fallback;
  }

  font(role: "heading" | "body", fallback: string): string {
    return this.input.brand?.fonts?.[role] ?? fallback;
  }

  anim(preset: VAnimation["preset"], start: number, duration = 1000, o: AnimOpts = {}): VAnimation {
    return {
      id: this.id("a"),
      kind: o.kind ?? "in",
      preset,
      intensity: o.intensity ?? 1,
      start,
      duration,
      easing: o.easing ?? (o.kind === "loop" ? "easeInOut" : "easeOutExpo"),
      ...(o.split ? { split: o.split } : {}),
      ...(o.iterations ? { iterations: o.iterations } : {}),
      ...(o.tracks ? { tracks: o.tracks } : {}),
    };
  }

  /** Opening beat of a layer: a close-up, `scale` times its size (see build/beats.ts). */
  closeUp(scale: number, start: number, duration: number): VAnimation {
    return this.anim("zoomIn", start, duration, { tracks: closeUp(scale) });
  }

  /** An exit to chain with beats(), which sets its start. */
  out(preset: VAnimation["preset"], duration: number, o: AnimOpts = {}): VAnimation {
    return this.anim(preset, 0, duration, { easing: "easeInOutCubic", ...o, kind: "out" });
  }

  private f(fr: Frame, rotation = 0) {
    return { x: fr[0], y: fr[1], w: fr[2], h: fr[3], rotation, opacity: 1 };
  }

  text(name: string, tag: "h1" | "h2" | "h3" | "p" | "blockquote", content: string | { text: string; color?: string; bold?: boolean; italic?: boolean }[][], fr: Frame, style: Partial<VTextStyle>, animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    const st: VTextStyle = { fontFamily: "Inter", fontSize: 20, fontWeight: 400, lineHeight: 1.4, letterSpacing: 0, color: "#111111", align: "left", verticalAlign: "top", transform: "none", italic: false, ...style };
    this.fonts.add(st.fontFamily);
    const paragraphs = typeof content === "string" ? content.split("\n").map((t) => ({ runs: [{ text: t }] })) : content.map((runs) => ({ runs }));
    return { id: this.id("l"), name, type: "text", tag, frame: this.f(fr), paragraphs, style: st, animations, ...extra } as VLayer;
  }

  rect(name: string, fr: Frame, fill: VFill | string, animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    return { id: this.id("l"), name, type: "shape", shape: "rect", fill: typeof fill === "string" ? { type: "solid", color: fill } : fill, frame: this.f(fr), animations, a11y: { decorative: true }, ...extra } as VLayer;
  }

  ellipse(name: string, fr: Frame, fill: VFill | string, animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    return { ...this.rect(name, fr, fill, animations, extra), shape: "ellipse" } as VLayer;
  }

  /** An image from slot i; null when no image or placeholder is available (callers fall back). */
  img(name: string, slot: number, fr: Frame, animations: VAnimation[] = [], extra: Partial<VLayer> & { focalX?: number; focalY?: number; fit?: "cover" | "contain"; ph?: number } = {}): VLayer | null {
    const { ph, ...rest } = extra;
    extra = rest;
    const assetId = this.image(slot, ph ?? slot);
    if (!assetId) return null;
    const alt = this.doc.assets[assetId]?.alt ?? "";
    return { id: this.id("l"), name, type: "image", assetId, fit: "cover", focalX: 0.5, focalY: 0.5, alt, frame: this.f(fr), animations, ...(alt ? {} : { a11y: { decorative: true } }), ...extra } as VLayer;
  }

  effect(name: string, fr: Frame, fx: Extract<VLayer, { type: "effect" }>["fx"], assetIds: string[] = [], animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    if (fx.kind === "marquee") this.fonts.add(fx.style.fontFamily);
    return { id: this.id("l"), name, type: "effect", assetIds, fx, frame: this.f(fr), animations, ...(fx.kind === "marquee" || fx.kind === "beforeAfter" ? {} : { a11y: { decorative: true } }), ...extra } as VLayer;
  }

  button(label: string, href: string, fr: Frame, o: { bg: string; color: string; font: string; size?: number; weight?: number; radius?: number; variant?: "solid" | "outline" }, animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    this.fonts.add(o.font);
    return {
      id: this.id("l"),
      name: label,
      type: "button",
      label,
      // The document schema needs a link: an item without a page of its own falls back to "#".
      href: href || "#",
      variant: o.variant ?? "solid",
      background: o.bg,
      color: o.color,
      radius: o.radius ?? 999,
      style: { fontFamily: o.font, fontSize: o.size ?? 17, fontWeight: o.weight ?? 600 },
      frame: this.f(fr),
      animations,
      ...extra,
    } as VLayer;
  }

  /** A group of layers positioned inside its own box (frames relative to it); adapts as one block. */
  group(name: string, fr: Frame, children: (VLayer | null | false)[], animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer {
    return { id: this.id("l"), name, type: "group", frame: this.f(fr), children: children.filter((c): c is VLayer => !!c), animations, ...extra } as VLayer;
  }

  /** A live product card (price stays current on the website). */
  card(p: CatalogProduct, fr: Frame, theme: { background: string; color: string; accent: string }, font: string, show: Partial<{ image: boolean; title: boolean; price: boolean; button: boolean }> = {}, animations: VAnimation[] = [], extra: Partial<VLayer> = {}): VLayer | null {
    if (isEntry(p)) return this.entryCard(p, fr, theme, font, { image: true, title: true, button: true, ...show }, animations, extra);
    this.fonts.add(font);
    const imageAssetId = p.image ? `wp${p.image.wpId}` : undefined;
    return {
      id: this.id("l"),
      name: p.title.slice(0, 60),
      type: "product-card",
      product: { productId: p.id, ...(p.sku ? { sku: p.sku } : {}), snapshot: { title: p.title.slice(0, 300), price: p.price, ...(p.regularPrice ? { regularPrice: p.regularPrice } : {}), url: p.url, ...(imageAssetId && this.doc.assets[imageAssetId] ? { imageAssetId } : {}) } },
      show: { image: true, title: true, price: true, button: true, ...show },
      buttonLabel: "Add to bag",
      theme,
      style: { fontFamily: font, fontSize: 16 },
      frame: this.f(fr),
      animations,
      ...extra,
    } as VLayer;
  }

  /** A live price alone, its words starting at x, y (nothing for entries, which have no price). */
  price(p: CatalogProduct, at: [x: number, y: number, w: number], size: number, color: string, font: string, animations: VAnimation[] = []): VLayer | null {
    if (isEntry(p)) return null;
    const card = this.card(p, priceFrame(at[0], at[1], at[2], size), { background: "transparent", color, accent: color }, font, { image: false, title: false, button: false }, animations);
    return card ? ({ ...card, style: { fontFamily: font, fontSize: size, fontWeight: 600 } } as VLayer) : null;
  }

  /**
   * An entry's card: no product binding, no price. Photo, title and a "Read more" link to
   * the entry. A price-only slot (no image, title or button) becomes just the link, or
   * nothing when the entry has no page of its own (admin-only types such as menu items).
   */
  private entryCard(p: CatalogProduct, fr: Frame, theme: { background: string; color: string; accent: string }, font: string, show: { image: boolean; title: boolean; button: boolean }, animations: VAnimation[], extra: Partial<VLayer>): VLayer | null {
    const [, , w, h] = fr;
    const link = (box: Frame) => this.button(this.cta(p, ""), p.url, box, { bg: theme.color, color: theme.background === "transparent" ? theme.color : theme.background, font, size: 15, variant: "outline" });
    if (!show.image && !show.title) return p.url ? ({ ...link([fr[0], fr[1], Math.min(w, 180), Math.min(h, 48)]), animations, ...extra } as VLayer) : null;
    const imgH = show.image ? Math.round(h * 0.68) : 0;
    const asset = p.image ? `wp${p.image.wpId}` : null;
    return this.group(p.title.slice(0, 60), fr, [
      theme.background !== "transparent" && this.rect("Card", [0, 0, w, h], theme.background, [], { radius: 6 }),
      show.image && asset && this.doc.assets[asset] ? ({ id: this.id("l"), name: p.title.slice(0, 60), type: "image", assetId: asset, fit: "cover", focalX: 0.5, focalY: 0.5, alt: this.doc.assets[asset]!.alt ?? p.title, frame: this.f([16, 16, w - 32, imgH - 16]), animations: [], radius: 4 } as VLayer) : null,
      show.title && this.text("Title", "p", p.title.slice(0, 120), [20, imgH + 16, w - 40, 60], { fontFamily: font, fontSize: 22, fontWeight: 600, lineHeight: 1.2, color: theme.color }),
      show.button && !!p.url && link([20, h - 64, Math.min(w - 40, 180), 44]),
    ], animations, extra);
  }

  scene(name: string, o: { duration?: number; bg: VFill | string; layers: (VLayer | null | false)[]; transition?: VTransition; label?: string; heights?: Record<string, number> }): VScene {
    const s: VScene = {
      id: this.id("s"),
      name,
      duration: o.duration ?? 5000,
      background: typeof o.bg === "string" ? { type: "solid", color: o.bg } : o.bg,
      trigger: "enter",
      layers: o.layers.filter((l): l is VLayer => !!l),
      ...(o.transition ? { transition: o.transition } : {}),
      ...(o.label ? { label: o.label } : {}),
      ...(o.heights ? { heights: o.heights } : {}),
    };
    this.doc.scenes.push(s);
    return s;
  }

  /** Per-artboard frames for format templates (social/video): { story: [x,y,w,h], … }. */
  place(layer: VLayer | null, frames: Partial<Record<string, Frame>>, fontSizes: Partial<Record<string, number>> = {}): VLayer | null {
    if (!layer) return null;
    const base = this.doc.artboards[0].id;
    for (const ab of this.doc.artboards) {
      if (ab.id === base) continue;
      const fr = frames[ab.id];
      const fs = fontSizes[ab.id];
      if (!fr && fs === undefined) continue;
      layer.overrides = { ...(layer.overrides ?? {}), [ab.id]: { ...(fr ? { x: fr[0], y: fr[1], w: fr[2], h: fr[3] } : {}), ...(fs !== undefined ? { fontSize: fs } : {}) } };
    }
    if (frames[base]) layer.frame = this.f(frames[base]!, layer.frame.rotation);
    return layer;
  }

  /**
   * Finishes the document: brand, fonts, and (website projects) tablet/mobile layouts from
   * adaptSceneToArtboard. Format projects (social/ad/video) use the frames given to place().
   */
  finish(o: { adapt?: boolean; brand?: boolean } = {}): VDocument {
    let doc = this.doc;
    const brand = o.brand !== false ? cleanBrand(this.input.brand) : undefined;
    if (brand) doc.brand = brand;
    doc.fonts = [...this.fonts].slice(0, 10).map((family) => ({ family, source: "local" as const }));
    if (o.adapt !== false) {
      for (const s of doc.scenes) for (const ab of doc.artboards.slice(1)) doc = applyOperations(doc, adaptSceneToArtboard(doc, s.id, ab.id)).doc;
      alignPrices(doc);
    }
    return doc;
  }
}

/** Gallery metadata of a template (filters, search). */
export type TemplateFormat = "hero" | "slider" | "carousel" | "onepage" | "social" | "ad" | "video" | "page" | "lookbook";
export type Industry = "food" | "hospitality" | "fashion" | "beauty" | "health" | "fitness" | "home" | "architecture" | "creative" | "retail" | "travel" | "events" | "outdoor" | "saas";

export type TemplateDef = {
  id: string;
  name: string;
  description: string;
  format: TemplateFormat;
  type: VProjectType;
  goal: "sell" | "leads" | "launch" | "story" | "blank";
  industries: Industry[];
  effects: string[];
  keywords: string[];
  /** Shows the user's products (prices stay live). */
  wantsProduct?: boolean;
  /** Needs at least this many images to look right (the wizard asks for them). */
  wantsImages?: number;
  popular?: boolean;
  build(input: TemplateInput): VDocument;
};
