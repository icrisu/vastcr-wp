import type { VArtboard, VAsset, VDocument, VLayer, VTextStyle } from "@vastcr/engine/core";
import { baseArtboard, newId, sceneHeight } from "@vastcr/engine/core";
import type { Product } from "../api";
import { productImageAsset } from "../media";

/** Converts a box drawn on the current artboard into base-artboard coordinates. */
export function centeredFrame(doc: VDocument, artboard: VArtboard, sceneH: number, w: number, h: number) {
  const base = baseArtboard(doc);
  const k = base.width / artboard.width;
  const ww = Math.min(w, artboard.width * 0.9);
  const hh = h * (ww / w);
  return { x: Math.round(((artboard.width - ww) / 2) * k), y: Math.round(((sceneH - hh) / 2) * k), w: Math.round(ww * k), h: Math.round(hh * k), rotation: 0, opacity: 1 };
}

function style(doc: VDocument, s: Partial<VTextStyle>): VTextStyle {
  return {
    fontFamily: "Inter",
    fontSize: 32,
    fontWeight: 400,
    lineHeight: 1.25,
    letterSpacing: 0,
    color: doc.brand?.colors.text ?? "#111111",
    align: "left",
    verticalAlign: "top",
    transform: "none",
    italic: false,
    ...s,
  };
}

export const TEXT_PRESETS = [
  { key: "display", label: "Display", sample: "Autumn Edit", tag: "h1" as const, w: 980, h: 210, style: { fontFamily: "Fraunces", fontSize: 168, fontWeight: 400, lineHeight: 0.95, letterSpacing: -0.035 } },
  { key: "headline", label: "Headline", sample: "Crafted for the season", tag: "h2" as const, w: 860, h: 130, style: { fontFamily: "Fraunces", fontSize: 72, fontWeight: 400, lineHeight: 1.05, letterSpacing: -0.02 } },
  { key: "subhead", label: "Subheading", sample: "New arrivals in wool, silk and cashmere", tag: "h3" as const, w: 680, h: 80, style: { fontFamily: "Inter", fontSize: 28, fontWeight: 500, lineHeight: 1.3, letterSpacing: -0.01 } },
  { key: "body", label: "Body", sample: "Each piece is cut in small batches from natural fibres and finished by hand.", tag: "p" as const, w: 560, h: 110, style: { fontFamily: "Inter", fontSize: 20, fontWeight: 400, lineHeight: 1.55 } },
  { key: "eyebrow", label: "Eyebrow", sample: "COLLECTION 01", tag: "p" as const, w: 360, h: 30, style: { fontFamily: "Inter", fontSize: 14, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0.24, transform: "uppercase" as const } },
  { key: "quote", label: "Quote", sample: "“Quiet luxury, made to last.”", tag: "blockquote" as const, w: 760, h: 110, style: { fontFamily: "Cormorant Garamond", fontSize: 56, fontWeight: 500, lineHeight: 1.1, italic: true } },
];

export function makeText(doc: VDocument, artboard: VArtboard, sceneH: number, presetKey: string): VLayer {
  const p = TEXT_PRESETS.find((x) => x.key === presetKey) ?? TEXT_PRESETS[1];
  const brandFont = p.style.fontFamily === "Inter" ? doc.brand?.fonts.body : doc.brand?.fonts.heading;
  return {
    id: newId("l"),
    name: p.label,
    type: "text",
    tag: p.tag,
    frame: centeredFrame(doc, artboard, sceneH, p.w, p.h),
    paragraphs: [{ runs: [{ text: p.sample }] }],
    style: style(doc, { ...p.style, ...(brandFont ? { fontFamily: brandFont } : {}) }),
    animations: [],
  } as VLayer;
}

export function makeShape(doc: VDocument, artboard: VArtboard, sceneH: number, shape: "rect" | "ellipse" | "line"): VLayer {
  const size = shape === "line" ? [400, 8] : [320, 320];
  return {
    id: newId("l"),
    name: shape === "rect" ? "Rectangle" : shape === "ellipse" ? "Ellipse" : "Line",
    type: "shape",
    shape,
    frame: centeredFrame(doc, artboard, sceneH, size[0], size[1]),
    fill: shape === "line" ? { type: "none" } : { type: "solid", color: doc.brand?.colors.primary ?? "#e9e4dc" },
    ...(shape === "line" ? { stroke: { color: doc.brand?.colors.text ?? "#111111", width: 2 } } : {}),
    animations: [],
  } as VLayer;
}

export function makeButton(doc: VDocument, artboard: VArtboard, sceneH: number): VLayer {
  return {
    id: newId("l"),
    name: "Button",
    type: "button",
    label: "Shop the collection",
    href: "/",
    variant: "solid",
    background: doc.brand?.colors.primary ?? "#111111",
    color: "#ffffff",
    radius: 999,
    style: { fontFamily: doc.brand?.fonts.body ?? "Inter", fontSize: 17, fontWeight: 600, letterSpacing: 0.02 },
    frame: centeredFrame(doc, artboard, sceneH, 280, 60),
    animations: [],
  } as VLayer;
}

export function makeImage(doc: VDocument, artboard: VArtboard, sceneH: number, asset: VAsset): VLayer {
  const ratio = asset.width && asset.height ? asset.width / asset.height : 4 / 5;
  const h = Math.min(sceneH * 0.8, 720);
  return {
    id: newId("l"),
    name: asset.alt?.slice(0, 40) || "Image",
    type: "image",
    assetId: asset.id,
    fit: "cover",
    focalX: 0.5,
    focalY: 0.5,
    frame: centeredFrame(doc, artboard, sceneH, h * ratio, h),
    animations: [],
  } as VLayer;
}

export function makeVideo(doc: VDocument, artboard: VArtboard, sceneH: number, asset: VAsset): VLayer {
  return {
    id: newId("l"),
    name: "Video",
    type: "video",
    assetId: asset.id,
    fit: "cover",
    autoplay: true,
    muted: true,
    loop: true,
    controls: false,
    frame: centeredFrame(doc, artboard, sceneH, 960, 540),
    animations: [],
  } as VLayer;
}

/** Product card + the asset for its image (if any). */
export function makeProductCard(doc: VDocument, artboard: VArtboard, sceneH: number, p: Product): { layer: VLayer; asset: VAsset | null } {
  const asset = p.image ? productImageAsset(p.image) : null;
  return {
    asset,
    layer: {
      id: newId("l"),
      name: p.title.slice(0, 60),
      type: "product-card",
      product: { productId: p.id, sku: p.sku || undefined, snapshot: { title: p.title, price: p.price, ...(p.regularPrice ? { regularPrice: p.regularPrice } : {}), url: p.url, ...(asset ? { imageAssetId: asset.id } : {}) } },
      show: { image: true, title: true, price: true, button: true },
      buttonLabel: "Shop now",
      theme: { background: "#ffffff", color: "#111111", accent: doc.brand?.colors.primary ?? "#111111" },
      style: { fontFamily: doc.brand?.fonts.body ?? "Inter", fontSize: 18 },
      frame: centeredFrame(doc, artboard, sceneH, 360, 520),
      animations: [],
    } as VLayer,
  };
}

export function makeHotspot(doc: VDocument, artboard: VArtboard, sceneH: number, p?: Product): VLayer {
  const f = centeredFrame(doc, artboard, sceneH, 28, 28);
  return {
    id: newId("l"),
    name: p ? `Hotspot · ${p.title.slice(0, 40)}` : "Hotspot",
    type: "hotspot",
    dotColor: "#ffffff",
    placement: "top",
    ...(p ? { product: { productId: p.id, sku: p.sku || undefined, snapshot: { title: p.title, price: p.price, url: p.url } }, href: p.url, label: p.title } : { label: "Hotspot" }),
    frame: f,
    animations: [{ id: newId("a"), kind: "in", preset: "zoomIn", intensity: 1, start: 600, duration: 600, easing: "easeOutBack" }],
  } as VLayer;
}

export function sceneH(doc: VDocument, sceneId: string | null, artboard: VArtboard) {
  const scene = doc.scenes.find((s) => s.id === sceneId) ?? doc.scenes[0];
  return sceneHeight(scene, artboard);
}
