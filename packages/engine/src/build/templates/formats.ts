import { __ } from "../../i18n";
import type { VDocument, VLayer } from "../../schema/document";
import { beats } from "../beats";
import { isEntry } from "../lookbook";
import { priceFrame } from "../price";
import type { Frame, TemplateDef } from "./kit";
import { Kit } from "./kit";
import { ARTBOARD_PRESETS } from "../../core/responsive";

/*
 * Social posts, ads and videos. Each layer gets a frame per format with Kit.place() (these are
 * separate canvases, not responsive breakpoints). Story 9:16 keeps the top 14% and the
 * bottom 20% free of text for the platform's own UI.
 */

type Frames = { [ab: string]: Frame };
const rot = (l: VLayer | null | false, deg: number) => (l ? ((l.frame.rotation = deg), l) : null);

/** Reorders artboards so `first` is the base (the format the template is designed on). */
function baseFirst(doc: VDocument, first: string) {
  const i = doc.artboards.findIndex((a) => a.id === first);
  if (i > 0) doc.artboards.unshift(doc.artboards.splice(i, 1)[0]);
  for (const a of doc.artboards) delete a.maxContainerWidth;
}

const flash: TemplateDef = {
  id: "social-flash",
  name: __("Flash sale post", "vastcr"),
  description: __("The discount is the picture: a huge number that hits twice, cropped by the edge, then the product lands over it in confetti. Square, 4:5 and story in one go.", "vastcr"),
  format: "social",
  type: "social",
  goal: "sell",
  industries: ["retail", "fashion", "beauty"],
  effects: ["split-text", "particles"],
  keywords: ["sale", "discount", "black friday", "promo", "instagram", "post", "story", "percent off", "poster"],
  popular: true,
  build(input) {
    const k = new Kit("social", input, "flash");
    const sun = k.color("primary", "#ffd23f");
    const ink = "#121212";
    const H = k.font("heading", "Space Grotesk");
    const B = k.font("body", "Inter");
    const all = (sq: Frame, po: Frame, st: Frame): Frames => ({ square: sq, portrait: po, story: st });
    k.scene("Sale", {
      duration: 5000,
      bg: sun,
      layers: [
        k.place(k.effect("Confetti", [0, 0, 1080, 1080], { kind: "particles", preset: "confetti", density: 1.4, size: 1.6, speed: 0.9, wind: 0.15, colors: [ink, "#ffffff", "#ff4d4d"], seed: 4 }), all([0, 0, 1080, 1080], [0, 0, 1080, 1350], [0, 0, 1080, 1920])),
        k.place(k.text("Offer", "h1", "Flash sale", [72, 72, 700, 90], { fontFamily: H, fontSize: 76, fontWeight: 700, lineHeight: 1, letterSpacing: -0.03, color: ink }, [k.anim("slideRight", 100, 700, { intensity: 0.4 })]), all([72, 72, 700, 90], [72, 96, 700, 90], [72, 300, 900, 90])),
        k.place(k.text("Ends", "p", "Ends Sunday at midnight", [76, 170, 700, 44], { fontFamily: B, fontSize: 34, fontWeight: 600, color: ink }, [k.anim("fadeIn", 400, 600)]), all([76, 170, 700, 44], [76, 196, 700, 44], [76, 400, 900, 44])),
        k.place(k.text("Number", "p", "−40%", [-40, 250, 1200, 520], { fontFamily: H, fontSize: 500, fontWeight: 700, lineHeight: 1, letterSpacing: -0.07, color: ink }, beats(k.anim("dropIn", 300, 700, { split: { by: "chars", stagger: 70, order: "forward" } }), 650, k.out("zoomOutExit", 260, { intensity: 2 }), k.anim("elasticIn", 0, 900))), all([-40, 250, 1200, 520], [-40, 330, 1200, 520], [-40, 520, 1200, 520])),
        k.place(rot(k.hasImages && k.img("Product", 0, [560, 470, 480, 560], [k.anim("elasticIn", 2350, 900, { intensity: 0.6 })], { fit: "contain" }), -6), all([560, 470, 480, 560], [540, 640, 500, 620], [480, 960, 560, 640])),
        k.place(k.text("Where", "p", "Online and in store", [76, 960, 500, 44], { fontFamily: B, fontSize: 30, fontWeight: 600, color: ink }, [k.anim("fadeIn", 1500, 600)]), all([76, 960, 500, 44], [76, 1240, 500, 44], [76, 1460, 600, 44])),
      ],
    });
    const doc = k.finish({ adapt: false });
    return doc;
  },
};

const arrival: TemplateDef = {
  id: "social-arrival",
  name: __("New arrival", "vastcr"),
  description: __("Dark, cinematic post for a new piece: a detail of the photo, then the full frame pushing in, the name arriving letter by letter, the live price in brass.", "vastcr"),
  format: "social",
  type: "social",
  goal: "launch",
  industries: ["fashion", "beauty", "retail"],
  effects: ["close-up", "ken-burns", "split-text"],
  keywords: ["new in", "new arrival", "product post", "instagram", "story", "reel", "luxury", "dark", "launch", "fashion"],
  wantsProduct: true,
  build(input) {
    const k = new Kit("social", input, "arrival");
    baseFirst(k.doc, "story");
    const espresso = "#1d1612";
    const bone = "#efe6da";
    const brass = k.color("accent", "#b88a4a");
    const H = k.font("heading", "Cormorant Garamond");
    const B = k.font("body", "Inter");
    const p = k.product(0);
    // Products show their live price; an entry links to its page instead.
    const price = !!p && !isEntry(p);
    const full = (ab: keyof typeof ARTBOARD_PRESETS): Frame => [0, 0, ARTBOARD_PRESETS[ab].width, ARTBOARD_PRESETS[ab].height];
    k.scene("New in", {
      duration: 7000,
      bg: espresso,
      layers: [
        k.place(k.img("Photo", 0, full("story"), [...beats(k.closeUp(2, 0, 1400), 0, k.out("blurOut", 380), k.anim("zoomOut", 0, 2200, { intensity: 0.5, easing: "easeOutCubic" })), k.anim("kenBurns", 4000, 12000, { kind: "loop", intensity: 0.3 })], { focalY: 0.35, ph: 5 }), { story: full("story"), square: full("square"), portrait: full("portrait") }),
        k.place(k.rect("Shade", full("story"), { type: "gradient", kind: "linear", angle: 180, stops: [{ color: "#1d161200", at: 0.36 }, { color: "#1d1612b8", at: 0.62 }, { color: "#1d1612f0", at: 0.85 }] }), { story: full("story"), square: full("square"), portrait: full("portrait") }),
        k.place(k.text("Label", "p", "New in", [80, 1080, 600, 40], { fontFamily: B, fontSize: 30, fontWeight: 500, color: bone }, [k.anim("fadeIn", 2000, 800)]), { story: [80, 1080, 600, 40], square: [72, 640, 600, 40], portrait: [72, 860, 600, 40] }),
        k.place(k.text("Name", "h1", p?.title ?? "Linen overshirt", [76, 1130, 930, 250], { fontFamily: H, fontSize: 112, fontWeight: 500, lineHeight: 1, letterSpacing: -0.02, color: bone }, [k.anim("fadeIn", 2200, 700, { split: { by: "chars", stagger: 40, order: "forward" } })]), { story: [76, 1130, 930, 250], square: [68, 690, 940, 230], portrait: [68, 910, 940, 250] }, { square: 92, portrait: 100 }),
        k.place(
          price
            ? k.price(p!, [80, 1400, 600], 40, brass, B, [k.anim("fadeIn", 3200, 800)])
            : p
              ? k.card(p, [80, 1400, 420, 60], { background: "transparent", color: brass, accent: brass }, B, { image: false, title: false, button: false }, [k.anim("fadeIn", 3200, 800)])
              : k.text("Price", "p", "€120", [80, 1400, 420, 60], { fontFamily: B, fontSize: 40, fontWeight: 500, color: brass }, [k.anim("fadeIn", 3200, 800)]),
          price
            ? { story: priceFrame(80, 1400, 600, 40), square: priceFrame(72, 950, 600, 40), portrait: priceFrame(72, 1200, 600, 40) }
            : { story: [80, 1400, 420, 60], square: [72, 950, 420, 60], portrait: [72, 1200, 420, 60] },
        ),
      ],
    });
    return k.finish({ adapt: false });
  },
};

const quote: TemplateDef = {
  id: "social-quote",
  name: __("Quote card", "vastcr"),
  description: __("A sentence worth sharing, typed out letter by letter on a soft field, with an oversized quotation mark. For bookshops, podcasts and coaches.", "vastcr"),
  format: "social",
  type: "social",
  goal: "story",
  industries: ["creative", "retail", "saas"],
  effects: ["typewriter"],
  keywords: ["quote", "book", "podcast", "coach", "tip", "thought", "card", "instagram", "linkedin", "typewriter"],
  build(input) {
    const k = new Kit("social", input, "quote");
    const lilac = "#d9d3f5";
    const aub = k.color("text", "#2b1840");
    const H = k.font("heading", "Fraunces");
    const B = k.font("body", "Manrope");
    k.scene("Quote", {
      duration: 7000,
      bg: lilac,
      layers: [
        k.place(k.text("Mark", "p", "“", [60, 20, 400, 420], { fontFamily: H, fontSize: 420, fontWeight: 700, lineHeight: 1, color: "#2b184026" }, [k.anim("fadeIn", 0, 800)], { a11y: { decorative: true } }), { square: [60, 20, 400, 420], portrait: [60, 80, 400, 420], story: [60, 300, 400, 420] }),
        k.place(k.text("Quote", "blockquote", "Read the first page in the shop. If you can put it down there, it isn’t your book yet.", [96, 260, 888, 560], { fontFamily: H, fontSize: 64, fontWeight: 400, italic: true, lineHeight: 1.18, letterSpacing: -0.01, color: aub }, [k.anim("fadeIn", 400, 3600, { split: { by: "chars", stagger: 0, order: "forward", typewriter: true } })]), { square: [96, 260, 888, 560], portrait: [96, 380, 888, 640], story: [96, 620, 888, 720] }, { story: 70 }),
        k.place(k.text("Who", "p", "Hollow Oak Books, Tuesday note", [100, 900, 800, 40], { fontFamily: B, fontSize: 28, fontWeight: 600, color: aub }, [k.anim("fadeIn", 4200, 800)]), { square: [100, 900, 800, 40], portrait: [100, 1130, 800, 40], story: [100, 1400, 800, 40] }),
      ],
    });
    return k.finish({ adapt: false });
  },
};

const special: TemplateDef = {
  id: "ad-special",
  name: __("Dish of the day", "vastcr"),
  description: __("Restaurant ad: the dish up close first, then its plate spins onto a cream rim on a tomato field with a little steam, the dish named in a warm serif, price on a basil badge.", "vastcr"),
  format: "ad",
  type: "product_ad",
  goal: "sell",
  industries: ["food", "hospitality"],
  effects: ["close-up", "particles", "rotate-in"],
  keywords: ["restaurant", "menu", "lunch", "special", "dish", "cafe", "food ad", "delivery", "daily offer"],
  wantsImages: 1,
  build(input) {
    const k = new Kit("product_ad", input, "special");
    const tomato = k.color("primary", "#c8402c");
    const cream = "#fff6e8";
    const basil = "#2f5d3a";
    const H = k.font("heading", "DM Serif Display");
    const B = k.font("body", "Manrope");
    const plateMotion = () => [...beats(k.closeUp(1.6, 0, 900), 100, k.out("zoomOutExit", 280), k.anim("rotateIn", 0, 1200, { intensity: 2 })), k.anim("drift", 2600, 9000, { kind: "loop", intensity: 0.3 })];
    // The user's dish photo, or a warm saffron plate until they add one.
    const plate = k.hasImages ? k.img("Dish", 0, [190, 120, 700, 700], plateMotion(), { radius: 999 }) : k.ellipse("Dish", [190, 120, 700, 700], { type: "gradient", kind: "radial", angle: 0, stops: [{ color: "#f6c453", at: 0 }, { color: "#e89b2e", at: 0.7 }, { color: "#c9731f", at: 1 }] }, plateMotion());
    k.scene("Special", {
      duration: 6000,
      bg: tomato,
      layers: [
        k.place(k.ellipse("Rim", [170, 100, 740, 740], cream, [k.anim("zoomIn", 1150, 900, { intensity: 0.6 })]), { portrait: [170, 100, 740, 740], square: [520, 140, 500, 500], story: [140, 420, 800, 800] }),
        k.place(plate, { portrait: [190, 120, 700, 700], square: [535, 155, 470, 470], story: [160, 440, 760, 760] }),
        k.place(k.effect("Steam", [240, 40, 600, 320], { kind: "particles", preset: "dust", density: 2.4, size: 2, speed: 0.6, wind: 0, colors: [cream], seed: 21 }), { portrait: [240, 40, 600, 320], square: [560, 60, 420, 260], story: [200, 300, 680, 360] }),
        k.place(k.text("When", "p", "Today, 12 till 3", [80, 900, 700, 44], { fontFamily: B, fontSize: 34, fontWeight: 600, color: cream }, [k.anim("fadeIn", 1600, 700)]), { portrait: [80, 900, 700, 44], square: [64, 170, 440, 44], story: [80, 1270, 700, 44] }),
        k.place(k.text("Dish name", "h1", "Saffron risotto with charred lemon", [76, 956, 760, 250], { fontFamily: H, fontSize: 84, fontWeight: 400, lineHeight: 1.04, letterSpacing: -0.01, color: cream }, [k.anim("slideUp", 1750, 900, { intensity: 0.4 })]), { portrait: [76, 956, 760, 250], square: [60, 230, 440, 420], story: [76, 1320, 900, 220] }, { square: 64 }),
        k.place(k.ellipse("Badge", [830, 1040, 190, 190], basil, [k.anim("elasticIn", 2300, 800)]), { portrait: [830, 1040, 190, 190], square: [80, 800, 170, 170], story: [830, 1180, 190, 190] }),
        k.place(k.text("Price", "p", "€14", [830, 1098, 190, 80], { fontFamily: H, fontSize: 64, lineHeight: 1, color: cream, align: "center" }, [k.anim("elasticIn", 2400, 800)]), { portrait: [830, 1098, 190, 80], square: [80, 848, 170, 80], story: [830, 1238, 190, 80] }, { square: 56 }),
      ],
    });
    return k.finish({ adapt: false });
  },
};

const gym: TemplateDef = {
  id: "video-gym",
  name: __("Class launch video", "vastcr"),
  description: __("Four fast scenes with wipe cuts: two words that each hit twice, the schedule, the offer. Chalk and ink with one volt bar per scene.", "vastcr"),
  format: "video",
  type: "video",
  goal: "launch",
  industries: ["fitness", "events"],
  effects: ["skew", "advanced-transitions"],
  keywords: ["gym", "fitness", "boxing", "class", "workout", "promo video", "reel", "energetic", "launch", "sport"],
  build(input) {
    const k = new Kit("video", input, "gym");
    const ink = "#0e0f12";
    const chalk = "#f1f1ec";
    const volt = k.color("accent", "#d7ff3a");
    const H = k.font("heading", "Space Grotesk");
    const big = (text: string, fg: string) =>
      k.place(k.text(text, "h2", text, [120, 300, 1680, 460], { fontFamily: H, fontSize: 380, fontWeight: 700, lineHeight: 1, letterSpacing: -0.06, color: fg }, beats(k.anim("skewIn", 0, 320, { intensity: 1.2 }), 180, k.out("fadeOut", 90), k.anim("zoomOut", 0, 420, { intensity: 1.6 }), 40)), { square: [80, 300, 920, 460], story: [80, 700, 920, 460] }, { square: 250, story: 260 });
    const bar = (y: number) => k.place(k.rect("Volt", [120, y, 360, 28], volt, [k.anim("revealLeft", 200, 450, { easing: "easeInOutExpo" })]), { square: [80, y - 80, 300, 24], story: [80, y + 420, 300, 24] });
    const cut = { type: "wipe" as const, duration: 300, easing: "easeInOutCubic" as const };
    k.scene("Hit", { duration: 1600, bg: ink, layers: [big("Hit", chalk), bar(800)] });
    k.scene("Hard", { duration: 1600, bg: chalk, transition: cut, layers: [big("Hard.", ink), bar(800)] });
    k.scene("When", {
      duration: 2400,
      bg: ink,
      transition: cut,
      layers: [
        k.place(k.text("When", "h2", "Boxing basics\nTue & Thu, 7 pm", [120, 330, 1680, 400], { fontFamily: H, fontSize: 150, fontWeight: 700, lineHeight: 1.02, letterSpacing: -0.04, color: chalk }, [k.anim("slideUp", 0, 600, { intensity: 0.6, split: { by: "words", stagger: 70, order: "forward" } })]), { square: [80, 340, 920, 400], story: [80, 760, 920, 520] }, { square: 96, story: 104 }),
        bar(280),
      ],
    });
    k.scene("Offer", {
      duration: 2600,
      bg: volt,
      transition: cut,
      layers: [
        k.place(k.text("Offer", "h2", "First class free", [120, 340, 1680, 220], { fontFamily: H, fontSize: 190, fontWeight: 700, lineHeight: 1, letterSpacing: -0.05, color: ink }, [k.anim("elasticIn", 0, 700, { intensity: 0.5 })]), { square: [80, 360, 920, 300], story: [80, 780, 920, 360] }, { square: 130, story: 140 }),
        k.place(k.text("How", "p", "Book in the app, gloves on us", [124, 600, 1200, 60], { fontFamily: H, fontSize: 48, fontWeight: 500, color: ink }, [k.anim("fadeIn", 500, 500)]), { square: [84, 690, 900, 60], story: [84, 1180, 900, 60] }, { square: 40, story: 42 }),
      ],
    });
    return k.finish({ adapt: false });
  },
};

const bakery: TemplateDef = {
  id: "video-bakery",
  name: __("Bakery slideshow", "vastcr"),
  description: __("Vertical slideshow of your photos with gentle push-ins, blur cuts and one warm caption per shot. Add music in Export.", "vastcr"),
  format: "video",
  type: "video",
  goal: "story",
  industries: ["food", "hospitality", "retail"],
  effects: ["ken-burns", "advanced-transitions"],
  keywords: ["slideshow", "photos", "bakery", "cafe", "reel", "tiktok", "story", "music", "behind the scenes", "warm"],
  wantsImages: 5,
  build(input) {
    const k = new Kit("video", input, "bakery");
    baseFirst(k.doc, "story");
    const flour = "#f7f1e7";
    const crust = k.color("primary", "#8a4b22");
    const H = k.font("heading", "Fraunces");
    const captions = ["Up at four", "Rye, slow and sour", "Out of the oven at seven", "Still warm at the counter", "Open daily from 7:30"];
    captions.forEach((c, i) => {
      const full: Frame = [0, 0, 1080, 1920];
      k.scene(c, {
        duration: 3200,
        bg: crust,
        transition: i ? { type: "blur", duration: 700, easing: "easeInOutCubic" } : undefined,
        layers: [
          k.place(k.img(`Photo ${i + 1}`, i, full, [k.anim("kenBurns", 0, 3200, { kind: "in", intensity: 0.5, easing: "easeInOut" })], { focalY: 0.45 }), { story: full, square: [0, 0, 1080, 1080], landscape: [0, 0, 1920, 1080] }),
          k.place(k.rect("Caption band", [0, 1310, 1080, 150], flour + "e6", [k.anim("revealLeft", 300, 700, { easing: "easeInOutExpo" })]), { story: [0, 1310, 1080, 150], square: [0, 860, 1080, 130], landscape: [0, 860, 1920, 130] }),
          k.place(k.text("Caption", "h2", c, [72, 1340, 940, 90], { fontFamily: H, fontSize: 64, fontWeight: 500, lineHeight: 1.2, color: crust }, [k.anim("fadeIn", 700, 700)]), { story: [72, 1340, 940, 90], square: [64, 880, 950, 90], landscape: [96, 880, 1700, 90] }, { square: 56, landscape: 60 }),
        ],
      });
    });
    return k.finish({ adapt: false });
  },
};

export const FORMAT_TEMPLATES = [flash, arrival, quote, special, gym, bakery];
