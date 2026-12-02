import type { VAnimation, VAsset, VBrand, VDocument, VLayer, VScene, VTextStyle } from "../schema/document";
import { createBlankDocument } from "./blank";
import { adaptSceneToArtboard } from "./adapt";
import { applyOperations } from "../ops/apply";

/** Product data as returned by the plugin's catalog (WooCatalog::normalize). */
export type CatalogProduct = {
  id: number;
  sku?: string;
  title: string;
  url: string;
  price: string;
  regularPrice?: string | null;
  shortDescription?: string;
  image: { wpId: number; src: string; width: number; height: number; alt?: string } | null;
};

export type LookbookInput = {
  title: string;
  products: CatalogProduct[];
  /** Short intro line under the title. */
  intro?: string;
  /** Small label above the title (e.g. "Autumn / Winter"). */
  eyebrow?: string;
  brand?: Partial<VBrand> | null;
  /** Light editorial (default) or a dark, high-contrast mood. */
  mood?: "light" | "dark";
  ctaLabel?: string;
};

type Palette = { bg: string; bg2: string; ink: string; muted: string; accent: string; accentText: string; dark: string; onDark: string };

function palette(brand: LookbookInput["brand"], mood: LookbookInput["mood"]): Palette {
  const c = brand?.colors;
  const base: Palette =
    mood === "dark"
      ? { bg: "#0f0e0d", bg2: "#171513", ink: "#f2ede6", muted: "#a59c91", accent: c?.primary ?? "#c8a27a", accentText: c?.primary ?? "#c8a27a", dark: "#f2ede6", onDark: "#0f0e0d" }
      : { bg: c?.background ?? "#f3efe9", bg2: "#ffffff", ink: c?.text ?? "#141414", muted: c?.muted ?? "#5f574f", accent: c?.primary ?? "#8c6a4f", accentText: c?.primary ?? "#6f5240", dark: "#141414", onDark: "#f3efe9" };
  return base;
}

let seq = 0;
const id = (p: string) => `${p}_${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const anim = (preset: VAnimation["preset"], start: number, duration = 1100, kind: VAnimation["kind"] = "in", intensity = 1, easing: VAnimation["easing"] = "easeOutExpo"): VAnimation => ({ id: id("a"), kind, preset, intensity, start, duration, easing });

function text(name: string, tag: "h1" | "h2" | "h3" | "p", content: string, frame: [number, number, number, number], style: Partial<VTextStyle>, animations: VAnimation[] = []): VLayer {
  return {
    id: id("l"),
    name,
    type: "text",
    tag,
    frame: { x: frame[0], y: frame[1], w: frame[2], h: frame[3], rotation: 0, opacity: 1 },
    paragraphs: content.split("\n").map((t) => ({ runs: [{ text: t }] })),
    style: { fontFamily: "Inter", fontSize: 20, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0, color: "#141414", align: "left", verticalAlign: "top", transform: "none", italic: false, ...style },
    animations,
  } as VLayer;
}

function productAsset(p: CatalogProduct): VAsset | null {
  if (!p.image) return null;
  return { id: `wp${p.image.wpId}`, kind: "image", src: p.image.src, wpId: p.image.wpId, width: p.image.width, height: p.image.height, alt: (p.image.alt || p.title).slice(0, 500) };
}

/**
 * Builds a complete, premium editorial lookbook from real catalog products.
 * The result is a valid vastcr.doc/1 document with desktop, tablet and mobile layouts.
 */
export function buildLookbook(input: LookbookInput): VDocument {
  seq = 0;
  const pal = palette(input.brand, input.mood);
  const H = input.brand?.fonts?.heading ?? "Fraunces";
  const B = input.brand?.fonts?.body ?? "Inter";
  const products = input.products.filter((p) => p.image).slice(0, 9);
  const doc = createBlankDocument("lookbook", input.title);
  doc.artboards[0].height = 900;
  if (input.brand?.colors?.primary) {
    doc.brand = { colors: { primary: pal.accent, text: pal.ink, background: pal.bg }, fonts: { heading: H, body: B }, ...(input.brand.tone ? { tone: input.brand.tone } : {}) };
  }
  for (const p of products) {
    const a = productAsset(p);
    if (a) doc.assets[a.id] = a;
  }
  const scenes: VScene[] = [];
  const W = 1440;
  const cta = input.ctaLabel ?? "Shop now";

  // ── Cover ──
  const hero = products[0];
  const coverLayers: VLayer[] = [
    { id: id("l"), name: "Panel", type: "shape", shape: "rect", fill: { type: "solid", color: pal.bg2 }, frame: { x: 780, y: 0, w: 660, h: 900, rotation: 0, opacity: 1 }, animations: [anim("revealUp", 0, 1300, "in", 0, "easeInOutExpo")], a11y: { decorative: true } } as VLayer,
    text("Eyebrow", "p", (input.eyebrow ?? "The Lookbook").toUpperCase(), [120, 214, 520, 24], { fontFamily: B, fontSize: 13, fontWeight: 600, letterSpacing: 0.28, color: pal.accentText }, [anim("fadeIn", 200, 900)]),
    text("Title", "h1", input.title, [120, 252, 620, 330], { fontFamily: H, fontSize: 112, fontWeight: 400, lineHeight: 0.98, letterSpacing: -0.035, color: pal.ink }, [anim("revealUp", 320, 1300)]),
    text("Intro", "p", input.intro ?? `A considered edit of ${products.length} pieces — shop every look directly from the page.`, [120, 600, 460, 90], { fontFamily: B, fontSize: 18, lineHeight: 1.6, color: pal.muted }, [anim("slideUp", 700, 1100, "in", 0.4)]),
    {
      id: id("l"),
      name: "Cover CTA",
      type: "button",
      label: "Explore the edit",
      href: hero ? hero.url : "#",
      variant: "solid",
      background: pal.dark,
      color: pal.onDark,
      radius: 999,
      style: { fontFamily: B, fontSize: 15, fontWeight: 600, letterSpacing: 0.04 },
      frame: { x: 120, y: 724, w: 230, h: 56, rotation: 0, opacity: 1 },
      animations: [anim("slideUp", 900, 1000, "in", 0.3)],
    } as VLayer,
  ];
  if (hero) {
    const a = productAsset(hero)!;
    coverLayers.push(
      { id: id("l"), name: hero.title, type: "image", assetId: a.id, fit: "cover", focalX: 0.5, focalY: 0.5, alt: a.alt, frame: { x: 860, y: 110, w: 500, h: 640, rotation: 0, opacity: 1 }, radius: 4, animations: [anim("zoomOut", 250, 1800, "in", 0.6), anim("kenBurns", 2000, 14000, "loop", 0.4, "easeInOut")] } as VLayer,
      text("Caption", "p", `No. 01 — ${hero.title}`, [860, 774, 500, 24], { fontFamily: B, fontSize: 13, letterSpacing: 0.06, color: pal.muted }, [anim("fadeIn", 1300, 900)]),
    );
  }
  scenes.push({ id: id("s"), name: "Cover", duration: 4500, background: { type: "solid", color: pal.bg }, trigger: "enter", layers: coverLayers, label: input.title, heights: { desktop: 900 } });

  // ── Looks ──
  products.slice(1, 6).forEach((p, i) => {
    const a = productAsset(p)!;
    const left = i % 2 === 0;
    const dark = i % 3 === 2;
    const bg = dark ? pal.dark : i % 2 ? pal.bg2 : pal.bg;
    const ink = dark ? pal.onDark : pal.ink;
    const muted = dark ? "#b9b1a6" : pal.muted;
    const imgX = left ? 120 : 760;
    const txtX = left ? 780 : 120;
    const n = String(i + 2).padStart(2, "0");
    const layers: VLayer[] = [
      { id: id("l"), name: p.title, type: "image", assetId: a.id, fit: "cover", focalX: 0.5, focalY: 0.5, alt: a.alt, frame: { x: imgX, y: 100, w: 560, h: 700, rotation: 0, opacity: 1 }, radius: 4, animations: [anim(left ? "revealLeft" : "revealUp", 0, 1400, "in", 1, "easeInOutExpo"), anim("kenBurns", 1500, 16000, "loop", 0.35, "easeInOut")] } as VLayer,
      text("Number", "p", n, [txtX, 180, 200, 70], { fontFamily: H, fontSize: 56, fontWeight: 300, lineHeight: 1, color: pal.accent, italic: true }, [anim("fadeIn", 300, 1000)]),
      text("Look title", "h2", p.title, [txtX, 270, 520, 180], { fontFamily: H, fontSize: 68, fontWeight: 400, lineHeight: 1.02, letterSpacing: -0.025, color: ink }, [anim("revealUp", 450, 1200)]),
      text("Price", "p", p.regularPrice ? `${p.price}  ·  was ${p.regularPrice}` : p.price, [txtX, 476, 420, 30], { fontFamily: B, fontSize: 17, fontWeight: 500, letterSpacing: 0.02, color: ink }, [anim("fadeIn", 800, 900)]),
      text("Description", "p", (p.shortDescription || "Designed to be lived in — an essential piece of this edit.").slice(0, 220), [txtX, 528, 440, 120], { fontFamily: B, fontSize: 17, lineHeight: 1.65, color: muted }, [anim("slideUp", 900, 1000, "in", 0.35)]),
      {
        id: id("l"),
        name: "Shop",
        type: "button",
        label: cta,
        href: p.url,
        variant: "outline",
        background: ink,
        color: bg,
        radius: 999,
        style: { fontFamily: B, fontSize: 15, fontWeight: 600, letterSpacing: 0.04 },
        frame: { x: txtX, y: 680, w: 180, h: 52, rotation: 0, opacity: 1 },
        animations: [anim("slideUp", 1100, 1000, "in", 0.3)],
      } as VLayer,
      {
        id: id("l"),
        name: `Hotspot · ${p.title}`,
        type: "hotspot",
        product: { productId: p.id, ...(p.sku ? { sku: p.sku } : {}), snapshot: { title: p.title, price: p.price, url: p.url } },
        href: p.url,
        label: p.title,
        dotColor: "#ffffff",
        placement: "top",
        frame: { x: imgX + 560 * 0.62, y: 100 + 700 * 0.42, w: 26, h: 26, rotation: 0, opacity: 1 },
        animations: [anim("zoomIn", 1500, 700, "in", 1, "easeOutBack")],
      } as VLayer,
    ];
    scenes.push({ id: id("s"), name: `Look ${n}`, duration: 4000, background: { type: "solid", color: bg }, trigger: "enter", layers, label: p.title, heights: { desktop: 900 } });
  });

  // ── The edit (grid) ──
  const grid = products.slice(0, 4);
  if (grid.length >= 2) {
    const cols = grid.length;
    const gap = 32;
    const cardW = Math.floor((W - 240 - gap * (cols - 1)) / cols);
    const layers: VLayer[] = [
      text("Edit eyebrow", "p", "SHOP THE EDIT", [120, 110, 400, 24], { fontFamily: B, fontSize: 13, fontWeight: 600, letterSpacing: 0.28, color: pal.accentText }, [anim("fadeIn", 0, 800)]),
      text("Edit title", "h2", "Every piece, one place.", [120, 146, 900, 100], { fontFamily: H, fontSize: 64, lineHeight: 1.05, letterSpacing: -0.025, color: pal.ink }, [anim("revealUp", 150, 1200)]),
      ...grid.map(
        (p, i) =>
          ({
            id: id("l"),
            name: p.title,
            type: "product-card",
            product: { productId: p.id, ...(p.sku ? { sku: p.sku } : {}), snapshot: { title: p.title, price: p.price, ...(p.regularPrice ? { regularPrice: p.regularPrice } : {}), url: p.url, imageAssetId: productAsset(p)!.id } },
            show: { image: true, title: true, price: true, button: true },
            buttonLabel: cta,
            theme: { background: pal.bg2, color: pal.ink, accent: pal.accent },
            style: { fontFamily: B, fontSize: 16 },
            radius: 4,
            frame: { x: 120 + i * (cardW + gap), y: 300, w: cardW, h: Math.round(cardW * 1.5), rotation: 0, opacity: 1 },
            animations: [anim("slideUp", 350 + i * 140, 1100, "in", 0.6)],
          }) as VLayer,
      ),
    ];
    const height = 300 + Math.round(cardW * 1.5) + 120;
    scenes.push({ id: id("s"), name: "The edit", duration: 3500, background: { type: "solid", color: pal.bg }, trigger: "enter", layers, label: "Shop the edit", heights: { desktop: height } });
  }

  doc.scenes = scenes;
  doc.fonts = [...new Set([H, B])].map((family) => ({ family, source: "local" as const }));

  // Responsive layouts for every non-base artboard.
  let out = doc;
  for (const ab of doc.artboards.slice(1)) {
    for (const s of out.scenes) {
      const ops = adaptSceneToArtboard(out, s.id, ab.id);
      if (ops.length) out = applyOperations(out, ops).doc;
    }
  }
  return out;
}
