import { __ } from "../../i18n";
import type { VDocument } from "../../schema/document";
import { beats } from "../beats";
import type { CatalogProduct } from "../lookbook";
import { priceFrame } from "../price";
import type { TemplateDef, TemplateInput } from "./kit";
import { Kit } from "./kit";

/* Sliders and carousels: several scenes, presentation "slider", desktop 1440 × 810. */

function asSlider(doc: VDocument, nav: NonNullable<VDocument["settings"]["nav"]>, autoplay = true): VDocument {
  doc.settings = { ...doc.settings, presentation: "slider", autoplay, loop: true, controls: true, nav };
  return doc;
}

/** Most products a product slider shows (one slide each, or three per carousel slide). */
const MAX_ITEMS = 9;

/**
 * The picked products (photo or not: Kit fills a missing photo from the user's images or
 * placeholder art), or stand-ins with the template's own names when none were picked.
 */
function items(input: TemplateInput, fallback: { title: string; price: string; text: string }[]): (CatalogProduct & { stand?: boolean })[] {
  const real = input.products ?? [];
  if (real.length) return real.slice(0, MAX_ITEMS);
  return fallback.map((f, i) => ({ id: -(i + 1), title: f.title, url: "#shop", price: f.price, shortDescription: f.text, image: null, stand: true }));
}

const studio: TemplateDef = {
  id: "slider-studio",
  name: __("Architecture practice", "vastcr"),
  description: __("Three slides with three different compositions (split, full-bleed, manifesto) tied together by one quiet type system and clip-panel reveals.", "vastcr"),
  format: "slider",
  type: "slider",
  goal: "story",
  industries: ["architecture", "creative", "home"],
  effects: ["mask-reveal", "advanced-transitions"],
  keywords: ["architect", "studio", "agency", "portfolio", "projects", "interior design", "engineering", "minimal", "split screen"],
  wantsImages: 2,
  build(input) {
    const k = new Kit("slider", input, "studio");
    const plaster = "#ecebe6";
    const ink = k.color("text", "#1e2226");
    const concrete = "#b9b6ae";
    const H = k.font("heading", "Manrope");
    const a = k.img("Project", 0, [720, 0, 720, 810], [k.anim("revealLeft", 0, 1300, { easing: "easeInOutExpo" }), k.anim("kenBurns", 1300, 14000, { kind: "loop", intensity: 0.25 })], { ph: 5 });
    k.scene("Practice", {
      duration: 5500,
      bg: plaster,
      transition: { type: "fade", duration: 800, easing: "easeInOutCubic" },
      layers: [
        a ?? k.rect("Project", [720, 0, 720, 810], concrete),
        k.text("Headline", "h1", "Buildings that\nage well", [96, 220, 560, 230], { fontFamily: H, fontSize: 96, fontWeight: 300, lineHeight: 1.02, letterSpacing: -0.04, color: ink }, [k.anim("fadeIn", 900, 1100)]),
        k.text("About", "p", "Nine architects designing homes, schools and small civic buildings in timber and lime.", [100, 484, 470, 90], { fontFamily: H, fontSize: 19, lineHeight: 1.6, color: "#555a60" }, [k.anim("fadeIn", 1150, 1000)]),
      ],
    });
    const b = k.img("School", 1, [0, 0, 1440, 810], [k.anim("zoomOut", 0, 2600, { intensity: 0.35, easing: "easeOutCubic" })], { focalY: 0.6 });
    k.scene("Project", {
      duration: 5500,
      bg: ink,
      transition: { type: "wipe", duration: 900, easing: "easeInOutCubic" },
      layers: [
        b,
        k.rect("Shade", [0, 0, 1440, 810], { type: "gradient", kind: "linear", angle: 180, stops: [{ color: "#1e2226d0", at: 0 }, { color: "#1e222600", at: 0.55 }] }),
        k.text("Caption", "p", "Rye Valley School, 2025", [96, 92, 600, 34], { fontFamily: H, fontSize: 22, fontWeight: 500, color: "#ecebe6" }, [k.anim("fadeIn", 500, 900)]),
        k.text("Statement", "h2", "Timber frame, lime plaster,\nno air conditioning.", [96, 138, 1000, 170], { fontFamily: H, fontSize: 64, fontWeight: 300, lineHeight: 1.08, letterSpacing: -0.03, color: "#ffffff" }, [k.anim("revealUp", 700, 1200)]),
      ],
    });
    k.scene("Manifesto", {
      duration: 5500,
      bg: concrete,
      transition: { type: "fade", duration: 900, easing: "easeInOutCubic" },
      layers: [
        k.text("Manifesto", "h2", "We draw slowly\nand build once.", [96, 210, 1100, 250], { fontFamily: H, fontSize: 112, fontWeight: 300, lineHeight: 1, letterSpacing: -0.045, color: ink }, [k.anim("fadeIn", 300, 1400, { split: { by: "words", stagger: 140, order: "forward" }, easing: "easeInOutExpo" })]),
        k.button("Start a project", "#contact", [96, 540, 214, 58], { bg: "transparent", color: ink, font: H, size: 16, variant: "outline" }, [k.anim("fadeIn", 1500, 900)]),
      ],
    });
    return asSlider(k.finish(), { arrows: "square", arrowsAt: "sides", dots: "none", theme: "light" });
  },
};

const roastery: TemplateDef = {
  id: "slider-roastery",
  name: __("Coffee roaster", "vastcr"),
  description: __("One product per slide on its own colour field. Each opens on a close-up of the pack, which then pops onto its plate as the name, live price and button arrive.", "vastcr"),
  format: "slider",
  type: "slider",
  goal: "sell",
  industries: ["food", "retail"],
  effects: ["close-up", "particles", "elastic-pop"],
  keywords: ["coffee", "tea", "product slider", "shop", "woocommerce", "colour block", "playful", "packaging", "bakery"],
  wantsProduct: true,
  popular: true,
  build(input) {
    const k = new Kit("slider", input, "roastery");
    const H = k.font("heading", "Fraunces");
    const B = k.font("body", "Manrope");
    const pairs = [
      { field: "#f3d9b1", ink: "#3b1f14" },
      { field: "#c7e3d4", ink: "#12352a" },
      { field: "#f6c7c1", ink: "#4a1630" },
    ];
    const list = items(input, [
      { title: "Guji, Ethiopia", price: "€16.00", text: "Washed, light roast. Bergamot, peach and a long honey finish." },
      { title: "Huila, Colombia", price: "€14.50", text: "Medium roast for every brewer. Red apple, cocoa, brown sugar." },
      { title: "House espresso", price: "€13.00", text: "Our daily blend: chocolate, hazelnut and a short sweet crema." },
    ]);
    list.forEach((p, i) => {
      const c = pairs[i % pairs.length];
      const motion = () => [...beats(k.closeUp(1.75, 0, 900), 100, k.out("zoomOutExit", 280), k.anim("elasticIn", 0, 900, { intensity: 0.7 })), k.anim("float", 2400, 6000, { kind: "loop", intensity: 0.35 })];
      // Real product photo when the shop has one; otherwise a simple drawn coffee bag.
      const pack = k.hasImages
        ? k.img(p.title, i, [150, 135, 460, 560], motion(), { fit: "contain", interact: { cursor: { kind: "tilt", strength: 0.6 } } })
        : k.group(`${p.title} bag`, [250, 150, 260, 380], [
            k.rect("Bag", [0, 0, 260, 380], c.ink, [], { radius: 22 }),
            k.rect("Fold", [0, 0, 260, 46], "#00000030", [], { radius: 22 }),
            k.text("Bag label", "p", p.title.split(",")[0], [26, 210, 208, 120], { fontFamily: H, fontSize: 34, fontWeight: 600, lineHeight: 1.05, color: c.field }, [], { a11y: { decorative: true } }),
          ], motion(), { interact: { cursor: { kind: "tilt", strength: 0.6 } } });
      k.scene(p.title.slice(0, 40), {
        duration: 6000,
        bg: c.field,
        transition: { type: "slide", duration: 700, easing: "easeInOutCubic" },
        layers: [
          k.ellipse("Plate", [140, 160, 480, 480], c.ink + "14"),
          pack,
          k.effect("Steam", [140, 40, 480, 300], { kind: "particles", preset: "dust", density: 3, size: 1.6, speed: 0.5, wind: 0.1, colors: ["#ffffff"], seed: 7 + i }),
          k.text("Name", "h2", p.title, [700, 210, 640, 220], { fontFamily: H, fontSize: 92, fontWeight: 600, lineHeight: 0.98, letterSpacing: -0.03, color: c.ink }, [k.anim("slideLeft", 1350, 1000, { intensity: 0.4 })]),
          k.text("Notes", "p", (p.shortDescription || "").slice(0, 120), [704, 450, 480, 64], { fontFamily: B, fontSize: 18, lineHeight: 1.55, color: c.ink }, [k.anim("fadeIn", 1700, 900)]),
          p.stand
            ? k.text("Price", "p", p.price, [704, 540, 240, 40], { fontFamily: B, fontSize: 26, fontWeight: 700, color: c.ink }, [k.anim("fadeIn", 1850, 900)])
            : k.price(p, [704, 540, 320], 26, c.ink, B, [k.anim("fadeIn", 1850, 900)]),
          !!p.url && k.button(k.cta(p, "Add to bag"), p.url, [704, 604, 190, 56], { bg: c.ink, color: c.field, font: B, size: 16 }, [k.anim("fadeIn", 2000, 900)], { interact: { hover: { scale: 1.05, lift: 0, brightness: 1.1, duration: 200 } } }),
        ],
      });
    });
    return asSlider(k.finish(), { arrows: "minimal", arrowsAt: "sides", dots: "progress", theme: "dark" });
  },
};

const voices: TemplateDef = {
  id: "slider-voices",
  name: __("Patient voices", "vastcr"),
  description: __("Testimonial slider: one large quote per slide whose words rise in order, the person small beneath. Warm, credible, unhurried.", "vastcr"),
  format: "slider",
  type: "slider",
  goal: "leads",
  industries: ["health", "beauty", "hospitality"],
  effects: ["split-text"],
  keywords: ["testimonials", "reviews", "quotes", "dentist", "clinic", "trust", "social proof", "customers", "carousel"],
  build(input) {
    const k = new Kit("slider", input, "voices");
    const mint = "#e3f1ec";
    const teal = k.color("text", "#0f3b3a");
    const coral = k.color("accent", "#e8603f");
    const H = k.font("heading", "Fraunces");
    const B = k.font("body", "Inter");
    const quotes = [
      { q: "I used to cancel every check-up. Here I actually look forward to the coffee.", who: "Maria, patient since 2021" },
      { q: "They explained every step before doing it. Nothing was a surprise, including the bill.", who: "Tomás, crown and cleaning" },
      { q: "My son asked when we can come back. That has never happened before.", who: "Ana, family plan" },
    ];
    quotes.forEach((x, i) =>
      k.scene(`Review ${i + 1}`, {
        duration: 6500,
        bg: mint,
        transition: { type: "fade", duration: 900, easing: "easeInOutCubic" },
        layers: [
          k.text("Mark", "p", "“", [130, 90, 200, 220], { fontFamily: H, fontSize: 260, fontWeight: 600, lineHeight: 1, color: coral }, [k.anim("fadeIn", 0, 900)], { a11y: { decorative: true } }),
          k.text("Stars", "p", "★★★★★", [240, 556, 200, 30], { fontFamily: B, fontSize: 22, letterSpacing: 0.12, color: coral }, [k.anim("fadeIn", 200, 800)], { a11y: { label: "Five out of five stars" } }),
          k.text("Quote", "blockquote", x.q, [236, 230, 980, 300], { fontFamily: H, fontSize: 56, fontWeight: 400, italic: true, lineHeight: 1.15, letterSpacing: -0.015, color: teal }, [k.anim("slideUp", 300, 900, { intensity: 0.3, split: { by: "words", stagger: 55, order: "forward" } })]),
          k.text("Who", "p", x.who, [240, 596, 600, 30], { fontFamily: B, fontSize: 17, fontWeight: 500, color: "#0f3b3ab3" }, [k.anim("fadeIn", 1500, 900)]),
        ],
      }),
    );
    return asSlider(k.finish(), { arrows: "none", arrowsAt: "bottom", dots: "numbers", theme: "dark" });
  },
};

const ceramics: TemplateDef = {
  id: "slider-ceramics",
  name: __("Ceramics studio", "vastcr"),
  description: __("Gallery-wall slider: each slide opens on the glaze up close, then hangs the whole piece off-centre with its caption and live price beside it, alternating sides.", "vastcr"),
  format: "slider",
  type: "slider",
  goal: "sell",
  industries: ["home", "creative", "retail"],
  effects: ["close-up", "mask-reveal", "tilt-hover"],
  keywords: ["ceramics", "pottery", "handmade", "gallery", "art", "craft", "home decor", "jewellery", "calm", "product slider"],
  wantsProduct: true,
  build(input) {
    const k = new Kit("slider", input, "ceramics");
    const bone = "#f1eee8";
    const umber = k.color("text", "#2a211c");
    const muted = "#6e625a";
    const H = k.font("heading", "Manrope");
    const list = items(input, [
      { title: "Tide bowl", price: "€48.00", text: "Stoneware, celadon glaze. Each one leans a little differently." },
      { title: "Field vase", price: "€72.00", text: "Wheel-thrown, raw clay foot, 24 cm. Fired twice for a dry, chalky white." },
      { title: "Morning cups, set of two", price: "€38.00", text: "Fits the hand, not the dishwasher rack. Speckled oat glaze." },
    ]);
    k.scene("Studio", {
      duration: 4500,
      bg: bone,
      transition: { type: "fade", duration: 800, easing: "easeInOutCubic" },
      layers: [
        k.text("Headline", "h1", "Made by hand,\nfired twice", [96, 250, 900, 260], { fontFamily: H, fontSize: 120, fontWeight: 300, lineHeight: 1, letterSpacing: -0.045, color: umber }, [k.anim("fadeIn", 200, 1400, { easing: "easeInOutExpo" })]),
        k.text("Intro", "p", "Small batches from a two-person studio. New pieces on the first Sunday of the month.", [100, 540, 520, 64], { fontFamily: H, fontSize: 18, lineHeight: 1.6, color: muted }, [k.anim("fadeIn", 900, 1000)]),
      ],
    });
    list.forEach((p, i) => {
      const left = i % 2 === 0;
      const ix = left ? 200 : 820;
      const tx = left ? 820 : 160;
      k.scene(p.title.slice(0, 40), {
        duration: 6500,
        bg: bone,
        transition: { type: "fade", duration: 800, easing: "easeInOutCubic" },
        layers: [
          k.img(p.title, i, [ix, 110, 420, 560], beats(k.closeUp(1.9, 0, 1200), 0, k.out("revealOut", 500, { easing: "easeInOutExpo" }), k.anim("revealLeft", 0, 1200, { easing: "easeInOutExpo" })), { interact: { cursor: { kind: "tilt", strength: 0.4 } }, ph: 3, focalX: 0.47 }) ?? k.rect(p.title, [ix, 110, 420, 560], "#ddd6cb"),
          k.text("Title", "h2", p.title, [tx, 300, 460, 140], { fontFamily: H, fontSize: 56, fontWeight: 300, lineHeight: 1.05, letterSpacing: -0.03, color: umber }, [k.anim("fadeIn", 2100, 1000)]),
          k.text("Note", "p", (p.shortDescription || "").slice(0, 110), [tx + 4, 460, 380, 60], { fontFamily: H, fontSize: 16, lineHeight: 1.6, color: muted }, [k.anim("fadeIn", 2300, 1000)]),
          p.stand
            ? k.text("Price", "p", p.price, [tx + 4, 540, 200, 30], { fontFamily: H, fontSize: 18, fontWeight: 600, color: umber }, [k.anim("fadeIn", 2450, 900)])
            : k.card(p, priceFrame(tx + 4, 540, 300, 16, true), { background: "transparent", color: umber, accent: umber }, H, { image: false, title: false }, [k.anim("fadeIn", 2450, 900)]),
        ],
      });
    });
    return asSlider(k.finish(), { arrows: "minimal", arrowsAt: "sides", dots: "lines", theme: "dark" });
  },
};

const drop: TemplateDef = {
  id: "carousel-drop",
  name: __("Streetwear drop", "vastcr"),
  description: __("Poster-loud product carousel: a giant drop number that hits twice, then three live product cards per slide on a saturated field that switches colour.", "vastcr"),
  format: "carousel",
  type: "slider",
  goal: "launch",
  industries: ["fashion", "retail"],
  effects: ["split-text", "elastic-pop"],
  keywords: ["drop", "streetwear", "sneakers", "launch", "product carousel", "new collection", "poster", "loud", "ecommerce"],
  wantsProduct: true,
  build(input) {
    const k = new Kit("slider", input, "drop");
    const red = k.color("primary", "#e5322d");
    const cobalt = "#2340d9";
    const paper = "#fbfaf7";
    const ink = "#121212";
    const H = k.font("heading", "Space Grotesk");
    const list = items(input, [
      { title: "Boxy tee, washed black", price: "€45.00", text: "" },
      { title: "Cargo pant, olive", price: "€95.00", text: "" },
      { title: "Coach jacket", price: "€140.00", text: "" },
      { title: "Logo cap", price: "€35.00", text: "" },
      { title: "Heavy hoodie", price: "€110.00", text: "" },
      { title: "Tote, natural", price: "€25.00", text: "" },
    ]);
    k.scene("Drop", {
      duration: 4500,
      bg: red,
      transition: { type: "wipe", duration: 500, easing: "easeInOutCubic" },
      layers: [
        k.text("Number", "h1", "Drop 04", [72, 250, 1500, 400], { fontFamily: H, fontSize: 300, fontWeight: 700, lineHeight: 0.9, letterSpacing: -0.06, color: paper }, beats(
          k.anim("skewIn", 100, 600, { split: { by: "chars", stagger: 40, order: "forward" }, intensity: 0.8 }),
          500,
          k.out("slideOutUp", 260, { split: { by: "chars", stagger: 35, order: "edges" }, intensity: 2 }),
          k.anim("dropIn", 0, 800, { split: { by: "chars", stagger: 45, order: "center" } }),
          200,
        )),
        k.text("When", "p", "Thursday 18:00, online only, while sizes last", [80, 150, 900, 40], { fontFamily: H, fontSize: 30, fontWeight: 500, color: paper }, [k.anim("fadeIn", 900, 700)]),
      ],
    });
    for (let s = 0; s < Math.ceil(list.length / 3); s++) {
      const field = s % 2 === 0 ? cobalt : red;
      k.scene(`Pieces ${s + 1}`, {
        duration: 4500,
        bg: field,
        transition: { type: "slide", duration: 600, easing: "easeInOutCubic" },
        layers: list.slice(s * 3, s * 3 + 3).map((p, j) => {
          const fr: [number, number, number, number] = [96 + j * 432, 120, 384, 570];
          const a = [k.anim("elasticIn", 150 + j * 120, 900, { intensity: 0.5 })];
          if (!p.stand) return k.card(p, fr, { background: paper, color: ink, accent: ink }, H, {}, a, { interact: { hover: { scale: 1.03, lift: 8, brightness: 1, shadow: true, duration: 250 } } });
          // No shop products yet: a drawn card with the piece's name and price, same proportions.
          return k.group(p.title, fr, [
            k.rect("Card", [0, 0, 384, 570], paper, [], { radius: 6 }),
            k.rect("Photo", [16, 16, 352, 400], s % 2 === 0 ? "#e9e6df" : "#efe9e2", [], { radius: 4 }),
            k.text("Piece", "p", p.title, [20, 436, 344, 60], { fontFamily: H, fontSize: 22, fontWeight: 600, lineHeight: 1.2, color: ink }),
            k.text("Price", "p", p.price, [20, 502, 344, 34], { fontFamily: H, fontSize: 20, fontWeight: 500, color: ink }),
          ], a);
        }),
      });
    }
    return asSlider(k.finish(), { arrows: "round", arrowsAt: "sides", dots: "lines", theme: "light" });
  },
};

const bento: TemplateDef = {
  id: "bento-travel",
  name: __("Bento trips", "vastcr"),
  description: __("Bento grid hero: one large photo, two small ones and a colour tile with the offer; tiles reveal on a diagonal.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "leads",
  industries: ["travel", "hospitality", "events"],
  effects: ["mask-reveal", "bento"],
  keywords: ["bento", "grid", "travel", "tours", "retreat", "trips", "gallery hero", "collage", "experiences"],
  wantsImages: 3,
  build(input) {
    const k = new Kit("landing", input, "bento");
    const sand = "#efe6d8";
    const ink = k.color("text", "#22201c");
    const lagoon = k.color("primary", "#1f6f6f");
    const H = k.font("heading", "Fraunces");
    const B = k.font("body", "Manrope");
    const tile = (slot: number, fr: [number, number, number, number], delay: number, ph: string) =>
      k.img(`Photo ${slot + 1}`, slot, fr, [k.anim("revealUp", delay, 1100, { easing: "easeInOutExpo" })], { radius: 18 }) ?? k.rect(`Photo ${slot + 1}`, fr, ph, [k.anim("revealUp", delay, 1100, { easing: "easeInOutExpo" })], { radius: 18 });
    k.scene("Hero", {
      duration: 6000,
      bg: sand,
      label: "Small-group trips",
      layers: [
        tile(0, [64, 64, 600, 682], 0, "#d9cdb9"),
        // One group, so the tile and its text reflow together on tablet and mobile.
        k.group("Offer tile", [680, 64, 696, 380], [
          k.rect("Tile", [0, 0, 696, 380], lagoon, [], { radius: 18 }),
          k.text("Offer", "h1", "Twelve people,\nnine days,\none coastline.", [48, 40, 600, 210], { fontFamily: H, fontSize: 56, fontWeight: 500, lineHeight: 1.04, letterSpacing: -0.02, color: sand }, [k.anim("fadeIn", 900, 1000)]),
          k.text("Next", "p", "Next departures in May and September.", [52, 276, 360, 28], { fontFamily: B, fontSize: 17, color: "#efe6d8cc" }, [k.anim("fadeIn", 1100, 900)]),
          k.button("See the trips", "#trips", [480, 288, 176, 52], { bg: sand, color: ink, font: B, size: 15 }, [k.anim("fadeIn", 1250, 900)]),
        ], [k.anim("revealUp", 150, 1100, { easing: "easeInOutExpo" })]),
        tile(1, [680, 460, 340, 286], 300, "#cdbfa8"),
        tile(2, [1036, 460, 340, 286], 450, "#bfb197"),
      ],
    });
    return k.finish();
  },
};

export const SLIDER_TEMPLATES = [studio, roastery, voices, ceramics, drop, bento];
