import type { VAnimation, VAsset, VBrand, VDocument, VLayer, VScene, VTextStyle } from "../schema/document";
import { createBlankDocument } from "./blank";
import { adaptSceneToArtboard } from "./adapt";
import { beats, closeUp } from "./beats";
import { alignPrices, priceFrame } from "./price";
import { contrastRatio } from "../core/color";
import { applyOperations } from "../ops/apply";

type CatalogImage = { wpId: number; src: string; width: number; height: number; alt?: string };

/**
 * Product data as returned by the plugin's catalog (WooCatalog::normalize), or a post /
 * custom post type entry (ContentCatalog::normalize) with kind "entry": entries have no
 * price or cart, so designs link to them instead of binding a live product.
 */
export type CatalogProduct = {
  id: number;
  kind?: "product" | "entry";
  sku?: string;
  title: string;
  url: string;
  price: string;
  regularPrice?: string | null;
  shortDescription?: string;
  image: CatalogImage | null;
  /** More images (an entry's ACF or meta gallery); they fill extra image slots. */
  gallery?: CatalogImage[];
};

/** True for a post / custom post type entry (no price, no cart). */
export const isEntry = (p: CatalogProduct | undefined): boolean => p?.kind === "entry";

export type LookbookInput = {
  title: string;
  products: CatalogProduct[];
  brand?: Partial<VBrand> | null;
  /** "light": gallery wall (default). "dark": full-height photos, cinematic. "shop": product slides that sell. */
  mood?: "light" | "dark" | "shop";
  ctaLabel?: string;
  /** Images from the media library: they fill products that have no photo. */
  images?: VAsset[];
  /** Plugin URL of the bundled placeholder art (…/assets/templates/), the last fallback for a photo. */
  placeholderBase?: string;
};

/** Stand-in looks for previews when no products are picked (never product-linked). */
const SAMPLES: { title: string; price: string; text: string }[] = [
  { title: "The linen overshirt", price: "€89.00", text: "Washed linen, relaxed through the shoulder. Wear it open over everything." },
  { title: "Wide-leg trousers", price: "€110.00", text: "High rise, deep pleats and a soft drape that moves with you." },
  { title: "Knitted vest", price: "€75.00", text: "Merino and cotton, ribbed edges. The layer you reach for first." },
  { title: "Canvas tote", price: "€45.00", text: "Heavy canvas, leather handles, a pocket for the small things." },
];

type Palette = { bg: string; bg2: string; ink: string; muted: string; accent: string };

function palette(brand: LookbookInput["brand"], mood: LookbookInput["mood"]): Palette {
  const c = brand?.colors;
  if (mood === "dark") return { bg: "#1d1612", bg2: "#251c17", ink: "#efe6da", muted: "#b3a89c", accent: c?.primary ?? "#c39a5f" };
  if (mood === "shop") return { bg: c?.background ?? "#f2f4f5", bg2: c?.background ? "#ffffff" : "#dde5e7", ink: c?.text ?? "#15181c", muted: c?.muted ?? "#4d565d", accent: c?.primary ?? "#0f4c5c" };
  return { bg: c?.background ?? "#e7e8e3", bg2: c?.background ? "#ffffff" : "#f6f6f3", ink: c?.text ?? "#23262b", muted: c?.muted ?? "#5a5f68", accent: c?.primary ?? "#23262b" };
}

const FONTS = { light: ["Manrope", "Manrope"], dark: ["Cormorant Garamond", "Inter"], shop: ["Space Grotesk", "Inter"] } as const;

/** Title size for its length: the largest step that suits it, small enough for its longest word. */
function titleSize(title: string, width: number, [short, medium, long]: [number, number, number], em: number): number {
  const step = title.length <= 18 ? short : title.length <= 34 ? medium : long;
  const word = Math.max(...title.split(/\s+/).map((w) => w.length), 1);
  return Math.max(32, Math.min(step, Math.floor(width / (word * em))));
}

/** The first words that fit in `max` characters, never cut mid-word. */
const excerpt = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "").replace(/[,;:.]$/, "")}…`);

let seq = 0;
const id = (p: string) => `${p}_${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const anim = (preset: VAnimation["preset"], start: number, duration = 1100, kind: VAnimation["kind"] = "in", intensity = 1, easing: VAnimation["easing"] = "easeOutExpo"): VAnimation => ({ id: id("a"), kind, preset, intensity, start, duration, easing });

type Runs = { text: string; color?: string; bold?: boolean }[];

function text(name: string, tag: "h1" | "h2" | "h3" | "p", content: string | Runs, frame: [number, number, number, number], style: Partial<VTextStyle>, animations: VAnimation[] = []): VLayer {
  return {
    id: id("l"),
    name,
    type: "text",
    tag,
    frame: { x: frame[0], y: frame[1], w: frame[2], h: frame[3], rotation: 0, opacity: 1 },
    paragraphs: typeof content === "string" ? content.split("\n").map((t) => ({ runs: [{ text: t }] })) : [{ runs: content }],
    style: { fontFamily: "Inter", fontSize: 20, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0, color: "#141414", align: "left", verticalAlign: "top", transform: "none", italic: false, ...style },
    animations,
  } as VLayer;
}

function productAsset(p: CatalogProduct): VAsset | null {
  if (!p.image) return null;
  return { id: `wp${p.image.wpId}`, kind: "image", src: p.image.src, wpId: p.image.wpId, width: p.image.width, height: p.image.height, alt: (p.image.alt || p.title).slice(0, 500) };
}

/** What a look needs to lay out one product. */
type Look = {
  p: CatalogProduct;
  /** Its photo, when there is any. */
  a: VAsset | null;
  left: boolean;
  tag: "h1" | "h2";
  bg: string;
  pal: Palette;
  H: string;
  B: string;
  cta: string;
  stand: boolean;
  body: string;
};

const photo = ({ p, a }: Look, [x, y, w, h]: [number, number, number, number], radius: number, animations: VAnimation[]): VLayer | null =>
  a && ({ id: id("l"), name: p.title, type: "image", assetId: a.id, fit: "cover", focalX: 0.5, focalY: 0.5, alt: a.alt || p.title, frame: { x, y, w, h, rotation: 0, opacity: 1 }, radius, animations } as VLayer);

/** The price, with the old one beside it when on sale. */
const priceRuns = (p: CatalogProduct, muted: string): Runs => [{ text: p.price }, ...(p.regularPrice ? [{ text: `  was ${p.regularPrice}`, color: muted }] : [])];

const link = ({ p, cta, B }: Look, [x, y, w, h]: [number, number, number, number], o: { variant: "solid" | "outline"; background: string; color: string; radius: number; size: number }, animations: VAnimation[]): VLayer | false =>
  !!p.url && ({ id: id("l"), name: "Shop", type: "button", label: cta, href: p.url, variant: o.variant, background: o.background, color: o.color, radius: o.radius, style: { fontFamily: B, fontSize: o.size, fontWeight: 600 }, frame: { x, y, w, h, rotation: 0, opacity: 1 }, animations } as VLayer);

/** Live product marker on the photo (never for stand-ins or entries). */
const hotspot = ({ p, a, stand }: Look, [x, y, w, h]: [number, number, number, number], start: number): VLayer | null | false =>
  !stand && !isEntry(p) && a && ({
    id: id("l"),
    name: `Hotspot: ${p.title}`.slice(0, 120),
    type: "hotspot",
    product: { productId: p.id, ...(p.sku ? { sku: p.sku } : {}), snapshot: { title: p.title, price: p.price, url: p.url } },
    href: p.url || "#",
    label: p.title,
    dotColor: "#ffffff",
    placement: "top",
    frame: { x: Math.round(x + w * 0.62), y: Math.round(y + h * 0.42), w: 26, h: 26, rotation: 0, opacity: 1 },
    animations: [anim("zoomIn", start, 700, "in", 1, "easeOutBack")],
  } as VLayer);

type Layers = (VLayer | null | false)[];

/** Gallery wall: the photo hangs off-centre, a large light name at its top and the details at its foot. */
function galleryLook(l: Look): Layers {
  const { p, left, pal, H, B } = l;
  const box: [number, number, number, number] = [left ? 96 : 704, 72, 640, 756];
  const x = left ? 816 : 96;
  const size = titleSize(p.title, 528, [100, 80, 60], 0.56);
  return [
    photo(l, box, 0, [anim("revealLeft", 0, 1300, "in", 1, "easeInOutExpo")]),
    text("Look title", l.tag, p.title, [x, 112, 528, 330], { fontFamily: H, fontSize: size, fontWeight: 300, lineHeight: 1.04, letterSpacing: -0.04, color: pal.ink }, [anim("fadeIn", 500, 1100)]),
    !isEntry(p) && text("Price", "p", priceRuns(p, pal.muted), [x, 600, 480, 34], { fontFamily: B, fontSize: 22, fontWeight: 500, color: pal.ink }, [anim("fadeIn", 800, 900)]),
    text("Description", "p", l.body, [x, 644, 440, 112], { fontFamily: B, fontSize: 17, lineHeight: 1.6, color: pal.muted }, [anim("fadeIn", 900, 900)]),
    link(l, [x, 774, 176, 54], { variant: "outline", background: pal.ink, color: l.bg, radius: 0, size: 16 }, [anim("fadeIn", 1000, 900)]),
    hotspot(l, box, 1400),
  ];
}

/** Cinematic: the photo fills the stage's height to its edge and the name crosses into it. */
function noirLook(l: Look): Layers {
  const { p, a, left, pal, H, B, bg } = l;
  const box: [number, number, number, number] = [left ? 0 : 580, 0, 860, 900];
  const size = titleSize(p.title, 704, [150, 120, 88], 0.46);
  const x = left ? 924 : 96;
  // The shade darkens only the side the name crosses. It runs 80 px past the photo, which starts slightly enlarged.
  const stops = left ? [{ color: `${bg}00`, at: 0.35 }, { color: `${bg}d9`, at: 0.9 }] : [{ color: `${bg}d9`, at: 0.1 }, { color: `${bg}00`, at: 0.65 }];
  return [
    photo(l, box, 0, [anim("zoomOut", 0, 3200, "in", 0.5, "easeOutCubic")]),
    a && ({ id: id("l"), name: "Shade", type: "shape", shape: "rect", fill: { type: "gradient", kind: "linear", angle: 90, stops }, frame: { x: left ? 0 : 500, y: 0, w: 940, h: 900, rotation: 0, opacity: 1 }, animations: [], a11y: { decorative: true }, hiddenOn: ["tablet", "mobile"] } as VLayer),
    text("Look title", l.tag, p.title, [left ? 640 : 96, 190, 704, 350], { fontFamily: H, fontSize: size, fontWeight: 500, lineHeight: 0.94, letterSpacing: -0.025, color: pal.ink }, [anim("blurIn", 350, 1400, "in", 1, "easeInOutExpo")]),
    !isEntry(p) && text("Price", "p", priceRuns(p, pal.muted), [x, 612, 420, 34], { fontFamily: B, fontSize: 22, fontWeight: 500, color: pal.accent }, [anim("fadeIn", 1000, 900)]),
    text("Description", "p", l.body, [x, 656, 420, 112], { fontFamily: B, fontSize: 17, lineHeight: 1.6, color: pal.muted }, [anim("fadeIn", 1100, 900)]),
    link(l, [x, 790, 176, 54], { variant: "outline", background: pal.ink, color: bg, radius: 999, size: 16 }, [anim("fadeIn", 1200, 900)]),
    hotspot(l, box, 1600),
  ];
}

const SHOP_PRICE = 36;

/** Product slide: opens on a close-up, then the whole product with its name, live price and button. */
function shopLook(l: Look): Layers {
  const { p, left, pal, H, B, stand } = l;
  const x = left ? 864 : 88;
  const size = titleSize(p.title, 500, [88, 68, 50], 0.6);
  const landing = beats({ ...anim("zoomIn", 0, 900), tracks: closeUp(1.9) }, 100, anim("zoomOutExit", 0, 280, "out", 1, "easeInOutCubic"), anim("revealUp", 0, 1000, "in", 1, "easeInOutExpo"));
  const at = landing[2].start;
  const [priceX, priceY, priceW, priceH] = priceFrame(x, 572, 420, SHOP_PRICE);
  const onAccent = (contrastRatio("#ffffff", pal.accent) ?? 21) >= 4.5 ? "#ffffff" : "#15181c";
  return [
    photo(l, [left ? 72 : 648, 90, 720, 720], 32, landing),
    text("Look title", l.tag, p.title, [x, 130, 500, 300], { fontFamily: H, fontSize: size, fontWeight: 700, lineHeight: 1, letterSpacing: -0.04, verticalAlign: "bottom", color: pal.ink }, [anim("slideLeft", at + 200, 1000, "in", 0.4)]),
    text("Description", "p", l.body, [x, 462, 440, 90], { fontFamily: B, fontSize: 18, lineHeight: 1.55, color: pal.muted }, [anim("fadeIn", at + 500, 900)]),
    !isEntry(p) &&
      (stand
        ? text("Price", "p", p.price, [x, 572, 320, 50], { fontFamily: H, fontSize: SHOP_PRICE, fontWeight: 700, color: pal.ink }, [anim("fadeIn", at + 600, 900)])
        : ({
            id: id("l"),
            name: "Price",
            type: "product-card",
            product: { productId: p.id, ...(p.sku ? { sku: p.sku } : {}), snapshot: { title: p.title.slice(0, 300), price: p.price, ...(p.regularPrice ? { regularPrice: p.regularPrice } : {}), url: p.url } },
            show: { image: false, title: false, price: true, button: false },
            buttonLabel: "Add to bag",
            theme: { background: "transparent", color: pal.ink, accent: pal.ink },
            style: { fontFamily: H, fontSize: SHOP_PRICE, fontWeight: 700 },
            frame: { x: priceX, y: priceY, w: priceW, h: priceH, rotation: 0, opacity: 1 },
            animations: [anim("fadeIn", at + 600, 900)],
          } as VLayer)),
    link(l, [x, 660, 208, 62], { variant: "solid", background: pal.accent, color: onAccent, radius: 16, size: 18 }, [anim("fadeIn", at + 700, 900)]),
  ];
}

/**
 * Builds a complete lookbook or product slider from real catalog products: one scene per
 * product with the same motion, the photo alternating left and right. No cover, no grid.
 * The result is a valid vastcr.doc/1 document with desktop, tablet and mobile layouts.
 */
export function buildLookbook(input: LookbookInput): VDocument {
  seq = 0;
  const mood = input.mood ?? "light";
  const pal = palette(input.brand, mood);
  const H = input.brand?.fonts?.heading ?? FONTS[mood][0];
  const B = input.brand?.fonts?.body ?? FONTS[mood][1];
  // Every picked product gets its look, photo or not; without products the preview uses stand-ins.
  const real = input.products.slice(0, 9);
  const stand = !real.length;
  // Posts or custom post type entries: linked stories, no prices or live product cards.
  const entries = !stand && real.every(isEntry);
  const products: CatalogProduct[] = stand ? SAMPLES.map((x, i) => ({ id: -(i + 1), title: x.title, url: "#shop", price: x.price, shortDescription: x.text, image: null })) : real;
  const doc = createBlankDocument("lookbook", input.title);
  doc.artboards[0].height = 900;
  if (input.brand?.colors?.primary) {
    doc.brand = { colors: { primary: pal.accent, text: pal.ink, background: pal.bg }, fonts: { heading: H, body: B }, ...(input.brand.tone ? { tone: input.brand.tone } : {}) };
  }
  // Photo for look i: the product's own, else one of the user's images, else placeholder art.
  const own = (input.images ?? []).filter((a) => a.kind === "image");
  let spare = 0;
  const photos = products.map((p, i): VAsset | null => {
    const a = productAsset(p);
    if (a) return a;
    if (own.length) return own[spare++ % own.length];
    if (!input.placeholderBase) return null;
    const n = (i % 6) + 1;
    return { id: `ph${n}`, kind: "image", src: `${input.placeholderBase.replace(/\/?$/, "/")}ph-${n}.svg`, width: 1600, height: 1200, alt: "" };
  });
  for (const a of photos) if (a) doc.assets[a.id] ??= a;
  const scenes: VScene[] = [];
  const cta = input.ctaLabel ?? (entries ? "Read more" : "Shop now");

  // ── One scene per product: same motion everywhere, the photo's side alternates ──
  const look = { light: galleryLook, dark: noirLook, shop: shopLook }[mood];
  products.forEach((p, i) => {
    const bg = i % 2 ? pal.bg2 : pal.bg;
    const layers = look({
      p,
      a: photos[i],
      left: i % 2 === 0,
      // The first look carries the page heading.
      tag: i === 0 ? "h1" : "h2",
      bg,
      pal,
      H,
      B,
      cta,
      stand,
      body: excerpt(p.shortDescription || "Designed to be lived in: an essential piece of this edit.", 150),
    }).filter((l): l is VLayer => !!l);
    scenes.push({ id: id("s"), name: p.title.slice(0, 60) || `Look ${i + 1}`, duration: mood === "shop" ? 6000 : 5000, background: { type: "solid", color: bg }, trigger: "enter", layers, label: p.title, heights: { desktop: 900 } });
  });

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
  alignPrices(out);
  return out;
}
