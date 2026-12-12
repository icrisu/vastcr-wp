import { __ } from "../../i18n";
import { beats } from "../beats";
import type { TemplateDef } from "./kit";
import { Kit } from "./kit";

/* Website heroes: one scene, 1440 × 810 desktop; tablet/mobile come from adaptSceneToArtboard. */

const kinetic: TemplateDef = {
  id: "hero-kinetic",
  name: __("Night market", "vastcr"),
  description: __("Type-only poster hero: giant words drop in letter by letter, scatter and land again on a cobalt field, with a ticker of what’s on along the bottom.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "launch",
  industries: ["food", "events"],
  effects: ["split-text", "marquee"],
  keywords: ["festival", "event", "food market", "kinetic typography", "poster", "tickets", "bold", "launch"],
  popular: true,
  build(input) {
    const k = new Kit("landing", input, "kinetic");
    const field = k.color("primary", "#2234e0");
    const paper = "#fbfaf7";
    const sun = k.color("accent", "#ffd23f");
    const ink = "#101114";
    const H = k.font("heading", "Space Grotesk");
    k.scene("Hero", {
      duration: 6000,
      bg: field,
      label: "Night market",
      layers: [
        // Deliberately wider than the stage: the last letters crop at the right edge.
        k.text("Headline", "h1", "Eat late,\nstay loud.", [88, 64, 1440, 480], { fontFamily: H, fontSize: 224, fontWeight: 700, lineHeight: 0.86, letterSpacing: -0.045, color: paper }, beats(
          k.anim("dropIn", 150, 800, { split: { by: "chars", stagger: 30, order: "random" }, intensity: 0.8 }),
          1000,
          k.out("slideOutUp", 300, { split: { by: "chars", stagger: 16, order: "random" }, intensity: 1.5 }),
          k.anim("skewIn", 0, 700, { split: { by: "chars", stagger: 28, order: "forward" }, intensity: 0.8 }),
          320,
        )),
        k.text("Dates", "p", "Fri 12 – Sun 14 September", [96, 560, 640, 36], { fontFamily: H, fontSize: 28, fontWeight: 600, color: sun }, [k.anim("fadeIn", 1300, 700)]),
        k.text("Where", "p", "Pier 9 food hall, from 6 pm till the last tram", [96, 604, 640, 30], { fontFamily: H, fontSize: 20, fontWeight: 400, color: paper }, [k.anim("fadeIn", 1450, 700)]),
        k.button("Get tickets", "#tickets", [1144, 572, 200, 60], { bg: paper, color: ink, font: H, size: 18, weight: 700 }, [k.anim("elasticIn", 1600, 800, { intensity: 0.6 })], { interact: { hover: { scale: 1.06, lift: 0, brightness: 1, duration: 250 } } }),
        k.effect("Line-up ticker", [0, 716, 1440, 94], { kind: "marquee", background: sun, items: ["Smoked brisket buns", "Hand-pulled noodles", "Tacos al pastor", "Mochi ice cream", "Natural wine bar", "Live DJs from 9"], separator: "✺", speed: 70, direction: "left", style: { fontFamily: H, fontSize: 34, fontWeight: 600, lineHeight: 1, letterSpacing: -0.01, color: ink, align: "left", verticalAlign: "top", transform: "none", italic: false } }),
      ],
    });
    return k.finish();
  },
};

const coastal: TemplateDef = {
  id: "hero-coastal",
  name: __("Harbour hotel", "vastcr"),
  description: __("Full-bleed photo with a slow push-in; a quiet serif title breaks the image edge. Calm, cinematic, for places people stay.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "sell",
  industries: ["hospitality", "travel"],
  effects: ["ken-burns", "parallax"],
  keywords: ["hotel", "bed and breakfast", "rooms", "booking", "cinematic", "photo hero", "calm", "coast", "villa"],
  wantsImages: 1,
  build(input) {
    const k = new Kit("landing", input, "coastal");
    const slate = "#1c2a33";
    const foam = "#eef2ef";
    const sand = k.color("accent", "#c9b48f");
    const H = k.font("heading", "Cormorant Garamond");
    const B = k.font("body", "Inter");
    const photo = k.img("Photo", 0, [0, 0, 1440, 810], [k.anim("zoomOut", 0, 2200, { intensity: 0.4, easing: "easeOutCubic" }), k.anim("kenBurns", 2200, 16000, { kind: "loop", intensity: 0.35 })], { parallax: 0.15, focalY: 0.55, ph: 1 });
    k.scene("Hero", {
      duration: 6000,
      bg: slate,
      label: "Welcome",
      layers: [
        photo ?? k.effect("Sea", [0, 0, 1440, 810], { kind: "gradientFlow", colors: [slate, "#3f6d7c", "#8fb3bf", "#c9b48f"], speed: 0.6, scale: 1.1, seed: 12 }),
        k.rect("Shade", [0, 0, 1440, 810], { type: "gradient", kind: "linear", angle: 180, stops: [{ color: "#1c2a3300", at: 0.35 }, { color: "#1c2a33e0", at: 1 }] }),
        k.text("Title", "h1", "Rooms with the\ntide outside", [96, 392, 900, 270], { fontFamily: H, fontSize: 124, fontWeight: 500, lineHeight: 0.98, letterSpacing: -0.02, color: foam }, [k.anim("blurIn", 400, 1600, { easing: "easeInOutExpo" })]),
        k.text("Line", "p", "Twelve rooms on the harbour wall. Breakfast until noon, boats at the door.", [100, 676, 560, 64], { fontFamily: B, fontSize: 18, lineHeight: 1.6, color: "#eef2efcc" }, [k.anim("fadeIn", 1300, 900)]),
        k.button("Check dates", "#book", [1148, 676, 196, 58], { bg: sand, color: slate, font: B, size: 16 }, [k.anim("fadeIn", 1500, 900)]),
      ],
    });
    return k.finish();
  },
};

const summit: TemplateDef = {
  id: "hero-summit",
  name: __("Ridgeline", "vastcr"),
  description: __("Layered depth hero for gear: the product opens in close-up, then settles among a landscape and a huge light word that move at different depths with the mouse and on scroll.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "sell",
  industries: ["outdoor", "retail"],
  effects: ["close-up", "mouse-depth", "parallax", "float"],
  keywords: ["outdoor", "hiking", "gear", "jacket", "mountain", "3d", "depth", "interactive", "product hero"],
  wantsProduct: true,
  build(input) {
    const k = new Kit("landing", input, "summit");
    const glacier = "#e9eef0";
    const granite = k.color("text", "#2b3036");
    const signal = k.color("accent", "#ff5b1f");
    const H = k.font("heading", "Space Grotesk");
    const B = k.font("body", "Inter");
    const p = k.product(0);
    const land = k.img("Landscape", 1, [0, 0, 1440, 810], [k.anim("zoomOut", 0, 2400, { intensity: 0.3, easing: "easeOutCubic" })], { parallax: 0.3, interact: { cursor: { kind: "depth", strength: 0.25 } }, focalY: 0.7, ph: 2 });
    k.scene("Hero", {
      duration: 6000,
      bg: glacier,
      label: p?.title ?? "Ridgeline",
      layers: [
        land,
        land && k.rect("Haze", [0, 0, 1440, 810], { type: "gradient", kind: "linear", angle: 90, stops: [{ color: "#e9eef0f2", at: 0 }, { color: "#e9eef0b0", at: 0.45 }, { color: "#e9eef000", at: 0.75 }] }),
        k.text("Depth word", "p", "Higher", [520, 70, 960, 340], { fontFamily: H, fontSize: 300, fontWeight: 300, lineHeight: 1, letterSpacing: -0.06, color: "#ffffff" }, [k.anim("fadeIn", 200, 1600, { easing: "easeInOutExpo" })], { interact: { cursor: { kind: "depth", strength: 0.5 } }, a11y: { decorative: true }, parallax: -0.2 }),
        // A product cut-out only when the shop has a real one; the landscape carries the placeholder look.
        k.hasImages && k.img("Product", 0, [840, 170, 470, 560], [...beats(k.closeUp(1.6, 200, 1100), 100, k.out("blurOut", 320), k.anim("slideUp", 0, 1200, { intensity: 0.6 })), k.anim("float", 3000, 7000, { kind: "loop", intensity: 0.4 })], { fit: "contain", interact: { cursor: { kind: "depth", strength: 0.9 } } }),
        k.text("Claim", "h1", p ? p.title : "Built for the long way up", [96, 300, 620, 170], { fontFamily: H, fontSize: 68, fontWeight: 500, lineHeight: 1.02, letterSpacing: -0.03, color: granite }, [k.anim("revealUp", 700, 1200)]),
        k.text("Detail", "p", p?.shortDescription?.slice(0, 140) || "Three-layer shell, 410 g, packs into its own pocket. Tested on winter ridges, not in a lab.", [100, 492, 460, 84], { fontFamily: B, fontSize: 18, lineHeight: 1.55, color: "#4a525b" }, [k.anim("fadeIn", 1200, 900)]),
        k.button(p ? k.cta(p, "Shop the shell") : "Shop the range", p?.url || "#shop", [96, 604, 210, 58], { bg: signal, color: "#ffffff", font: B, size: 16 }, [k.anim("fadeIn", 1400, 900)], { interact: { hover: { scale: 1.04, lift: 3, brightness: 1.05, duration: 250 } } }),
      ],
    });
    return k.finish();
  },
};

const renovate: TemplateDef = {
  id: "hero-renovate",
  name: __("Before & after", "vastcr"),
  description: __("A drag-to-compare image is the hero: two thirds of the screen, with a short promise and one action beside it.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "leads",
  industries: ["home", "beauty", "health"],
  effects: ["before-after", "mask-reveal"],
  keywords: ["before after", "renovation", "kitchen", "transformation", "compare", "clinic", "results", "interior", "cleaning"],
  wantsImages: 2,
  build(input) {
    const k = new Kit("landing", input, "renovate");
    const plaster = "#e7e8e3";
    const graphite = k.color("text", "#23262b");
    const muted = "#5f646d";
    const brass = k.color("accent", "#8f6c33");
    const H = k.font("heading", "Manrope");
    const before = k.image(0, 3);
    const after = k.image(1, 0);
    k.scene("Hero", {
      duration: 6000,
      bg: plaster,
      label: "Before and after",
      layers: [
        k.text("Headline", "h1", "Same kitchen.\nNew mornings.", [96, 150, 520, 220], { fontFamily: H, fontSize: 84, fontWeight: 300, lineHeight: 1.02, letterSpacing: -0.035, color: graphite }, [k.anim("fadeIn", 900, 1100)]),
        k.text("Body", "p", "We redesign and rebuild kitchens in six weeks, with one team from the first drawing to the last tile.", [100, 400, 440, 90], { fontFamily: H, fontSize: 18, lineHeight: 1.6, color: muted }, [k.anim("fadeIn", 1100, 1000)]),
        k.button("Book a home visit", "#visit", [96, 520, 236, 58], { bg: graphite, color: plaster, font: H, size: 16 }, [k.anim("fadeIn", 1300, 900)]),
        k.text("Promise", "p", "Fixed price, agreed before we start.", [100, 600, 440, 28], { fontFamily: H, fontSize: 15, fontWeight: 500, color: brass }, [k.anim("fadeIn", 1450, 900)]),
        before && after ? k.effect("Compare", [640, 80, 704, 650], { kind: "beforeAfter", position: 0.5, beforeLabel: "Before", afterLabel: "After", handleColor: "#ffffff" }, [before, after], [k.anim("revealLeft", 0, 1400, { easing: "easeInOutExpo" })], { radius: 4 }) : k.rect("Compare area", [640, 80, 704, 650], "#d4d6d0"),
      ],
    });
    return k.finish();
  },
};

const filmstrip: TemplateDef = {
  id: "hero-filmstrip",
  name: __("Portfolio strip", "vastcr"),
  description: __("A still, quiet name over an endless strip of your photographs. For photographers, studios and anyone whose work speaks first.", "vastcr"),
  format: "hero",
  type: "landing",
  goal: "story",
  industries: ["creative", "events"],
  effects: ["filmstrip"],
  keywords: ["portfolio", "photographer", "wedding", "gallery", "artist", "studio", "minimal", "infinite scroll images"],
  wantsImages: 4,
  build(input) {
    const k = new Kit("landing", input, "filmstrip");
    const stone = "#ecebe7";
    const ink = k.color("text", "#1b1b1b");
    const H = k.font("heading", "DM Serif Display");
    const B = k.font("body", "Manrope");
    const ids = [0, 1, 2, 3, 4, 5].map((i) => k.image(i, i)).filter((x): x is string => !!x);
    k.scene("Hero", {
      duration: 6000,
      bg: stone,
      label: "Portfolio",
      layers: [
        ids.length
          ? k.effect("Work", [0, 96, 1440, 420], { kind: "filmstrip", speed: 28, direction: "left", itemWidth: 300, gap: 14, radius: 2 }, [...new Set(ids)], [k.anim("fadeIn", 0, 1400, { easing: "easeInOutExpo" })])
          : k.rect("Work area", [0, 96, 1440, 420], "#d9d7d1"),
        k.text("Name", "h1", "Ines Varga", [320, 560, 800, 96], { fontFamily: H, fontSize: 80, fontWeight: 400, lineHeight: 1.1, letterSpacing: -0.01, color: ink, align: "center" }, [k.anim("fadeIn", 600, 1700, { easing: "easeInOutExpo" })]),
        k.text("Line", "p", "Weddings and quiet portraits, on film and digital.", [420, 662, 600, 30], { fontFamily: B, fontSize: 17, color: "#5c5a55", align: "center" }, [k.anim("fadeIn", 1200, 1200)]),
        k.button("See the work", "#work", [632, 712, 176, 50], { bg: "transparent", color: ink, font: B, size: 15, variant: "outline" }, [k.anim("fadeIn", 1500, 1200)]),
      ],
    });
    return k.finish();
  },
};

export const HERO_TEMPLATES = [kinetic, coastal, summit, renovate, filmstrip];
