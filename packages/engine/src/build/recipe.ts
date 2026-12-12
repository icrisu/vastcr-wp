import { __ } from "../i18n";
import type { VAsset, VBrand, VDocument } from "../schema/document";
import { createBlankPage, sectionPreset, type SectionPresetInput } from "./page";
import { buildLookbook, isEntry, type CatalogProduct } from "./lookbook";
import { TEMPLATES, templateById, type Industry, type TemplateFormat } from "./templates";

/**
 * Template recipes: a template is a list of section presets plus how to fill them, not a
 * frozen document. composeFromRecipe() is pure: the same inputs give the same page in
 * Studio's wizard, in template previews and in VASTCR Cloud. Product fields used by
 * bound blocks stay live (resolved on render from the page's product).
 */
export type RecipeKind = "page" | "lookbook" | "slider" | "template";

export type TemplateRecipe = {
  id: string;
  kind: RecipeKind;
  name: string;
  description: string;
  /** What it is best for (wizard filters). */
  goal: "sell" | "leads" | "launch" | "story" | "blank";
  /** Needs a product (Woo) to look complete. */
  wantsProduct?: boolean;
  /** Page recipes: ordered section presets with optional fixed inputs. */
  sections?: { preset: string; input?: SectionPresetInput; fromProduct?: boolean }[];
  /** Lookbook/slider recipes. */
  mood?: "light" | "dark" | "shop";
  /** Code-built template (kind "template"): id in build/templates. */
  templateId?: string;
  /** Gallery metadata (filters, counts, search). */
  format: TemplateFormat;
  industries?: Industry[];
  effects?: string[];
  keywords?: string[];
  popular?: boolean;
  /** Needs this many images to look right (the wizard asks for media). */
  wantsImages?: number;
  /** Colours and fonts used when the project has no brand yet (one-page industry recipes). */
  palette?: Partial<VBrand>;
};

export const RECIPES: TemplateRecipe[] = [
  {
    id: "page-product-launch",
    kind: "page",
    name: __("Product launch", "vastcr"),
    description: __("Hero, live product spotlight, benefits, reviews, FAQ and a closing call to action.", "vastcr"),
    goal: "launch",
    format: "page",
    industries: ["retail", "saas"],
    keywords: ["product page", "launch", "landing page", "woocommerce", "faq", "reviews"],
    wantsProduct: true,
    sections: [
      { preset: "hero-split", fromProduct: true },
      { preset: "product-spotlight" },
      { preset: "features-3" },
      { preset: "testimonials-3" },
      { preset: "faq" },
      { preset: "cta-banner", fromProduct: true },
      { preset: "footer-simple" },
    ],
  },
  {
    id: "page-flash-sale",
    kind: "page",
    name: __("Flash sale", "vastcr"),
    description: __("Urgent, focused: a bold offer, the product with its live price, proof and one action.", "vastcr"),
    goal: "sell",
    format: "page",
    industries: ["retail", "fashion"],
    keywords: ["sale", "discount", "offer", "urgent", "landing page"],
    wantsProduct: true,
    sections: [
      { preset: "hero-centered", input: { headline: "48 hours only", body: "Our best prices of the season, while stock lasts." }, fromProduct: true },
      { preset: "product-spotlight" },
      { preset: "testimonials-3" },
      { preset: "cta-banner", input: { headline: "Don't miss it" }, fromProduct: true },
      { preset: "footer-simple" },
    ],
  },
  {
    id: "page-lead-capture",
    kind: "page",
    name: __("Lead capture", "vastcr"),
    description: __("A clear promise, three reasons and an email signup. Ideal for waitlists and offers.", "vastcr"),
    goal: "leads",
    format: "page",
    industries: ["saas", "creative"],
    keywords: ["waitlist", "newsletter", "signup", "email", "lead generation"],
    sections: [{ preset: "hero-centered" }, { preset: "features-3" }, { preset: "newsletter" }, { preset: "faq" }, { preset: "footer-simple" }],
  },
  {
    id: "page-services",
    kind: "page",
    name: __("Services & pricing", "vastcr"),
    description: __("Explain the offer, compare plans, answer objections and convert.", "vastcr"),
    goal: "sell",
    format: "page",
    industries: ["saas", "creative", "health"],
    keywords: ["services", "pricing", "plans", "consultant", "agency"],
    sections: [{ preset: "hero-centered" }, { preset: "features-3" }, { preset: "pricing-2" }, { preset: "testimonials-3" }, { preset: "faq" }, { preset: "cta-banner" }, { preset: "footer-simple" }],
  },
  { id: "page-blank", kind: "page", name: __("Blank page", "vastcr"), description: __("One empty section in your brand. Build it your way.", "vastcr"), goal: "blank", format: "page", keywords: ["blank", "empty", "scratch"], sections: [] },
  { id: "lookbook-editorial", kind: "lookbook", name: __("Editorial lookbook", "vastcr"), description: __("Scroll story hung like a gallery wall: one tall photo and one large, light name per product, with a live hotspot.", "vastcr"), goal: "story", format: "lookbook", industries: ["fashion", "home"], keywords: ["lookbook", "collection", "editorial", "scroll story", "shoppable"], wantsProduct: true, mood: "light" },
  { id: "lookbook-noir", kind: "lookbook", name: __("Noir lookbook", "vastcr"), description: __("Dark and cinematic: photos run to the edge of the screen and a large serif name crosses into them.", "vastcr"), goal: "story", format: "lookbook", industries: ["fashion", "beauty"], keywords: ["lookbook", "dark", "luxury", "cinematic", "collection"], wantsProduct: true, mood: "dark" },
  { id: "slider-products", kind: "slider", name: __("Product slider", "vastcr"), description: __("One product per slide: a close-up first, then the whole product with its name, live price and a clear button.", "vastcr"), goal: "sell", format: "slider", industries: ["retail"], effects: ["close-up", "mask-reveal"], keywords: ["product slider", "shop", "woocommerce", "carousel"], wantsProduct: true, mood: "shop" },
];

/* One-page websites per industry: flow sections with the industry's own copy and palette. */
const onePage = (id: string, name: string, description: string, industries: Industry[], keywords: string[], palette: Partial<VBrand>, hero: SectionPresetInput, cta: SectionPresetInput, middle: string[]): TemplateRecipe => ({
  id,
  kind: "page",
  name,
  description,
  goal: "leads",
  format: "onepage",
  industries,
  keywords: ["one page", "website", "small business", ...keywords],
  palette,
  sections: [{ preset: "hero-split", input: hero }, ...middle.map((preset) => ({ preset })), { preset: "cta-banner", input: cta }, { preset: "footer-simple" }],
});

RECIPES.push(
  onePage("onepage-restaurant", "Neighbourhood restaurant", "Menu highlights, opening hours and bookings on one page. Warm tomato and cream.", ["food", "hospitality"], ["restaurant", "menu", "bistro", "reservations", "cafe"], { colors: { primary: "#c8402c", background: "#fff6e8", text: "#2a1a12", muted: "#7a5c4c" }, fonts: { heading: "DM Serif Display", body: "Manrope" } }, { headline: "Cooked slowly, served late", body: "A small kitchen on the corner: seasonal plates, natural wine and a table until midnight.", cta: { label: "Book a table", href: "#book" } }, { headline: "Walk-ins welcome at the bar", cta: { label: "See tonight’s menu", href: "#menu" } }, ["features-3", "testimonials-3", "faq"]),
  onePage("onepage-clinic", "Calm clinic", "Services, trust and an easy first appointment. Mint, teal and plenty of white space.", ["health", "beauty"], ["clinic", "dentist", "physio", "therapy", "appointments", "medical"], { colors: { primary: "#0f5a57", background: "#f3faf7", text: "#0f2e2d", muted: "#4f6b69" }, fonts: { heading: "Fraunces", body: "Inter" } }, { headline: "Care that explains itself", body: "Every treatment talked through first, every price agreed before we begin.", cta: { label: "Book a first visit", href: "#book" } }, { headline: "New patients this week", cta: { label: "Find a time", href: "#book" } }, ["features-3", "pricing-2", "testimonials-3", "faq"]),
  onePage("onepage-agency", "Small studio", "Work, services and a clear way to start a project. Graphite and plaster, one bold line.", ["creative", "architecture", "saas"], ["agency", "studio", "freelancer", "portfolio", "services", "design"], { colors: { primary: "#23262b", background: "#e7e8e3", text: "#23262b", muted: "#5f646d", accent: "#3a5bd9" }, fonts: { heading: "Manrope", body: "Manrope" } }, { headline: "Websites people finish reading", body: "A three-person studio for brands that would rather be clear than loud.", cta: { label: "Start a project", href: "#contact" } }, { headline: "Two project slots open in spring", cta: { label: "Tell us about it", href: "#contact" } }, ["features-3", "testimonials-3", "pricing-2"]),
  onePage("onepage-coach", "Strength coach", "Programmes, results and a free first session. Chalk and ink with a volt call to action.", ["fitness", "health"], ["coach", "personal trainer", "gym", "fitness", "programme", "sessions"], { colors: { primary: "#0e0f12", background: "#f1f1ec", text: "#0e0f12", muted: "#55575c", accent: "#c4e830" }, fonts: { heading: "Space Grotesk", body: "Inter" } }, { headline: "Stronger in twelve weeks", body: "Three sessions a week, a plan that fits your calendar and a coach who checks in.", cta: { label: "Book a free session", href: "#book" } }, { headline: "The first session is on me", cta: { label: "Pick a time", href: "#book" } }, ["features-3", "pricing-2", "testimonials-3", "faq"]),
);

/* Code-built templates (heroes, sliders, carousels, social, ads, video). */
for (const t of TEMPLATES) {
  RECIPES.push({ id: t.id, kind: "template", templateId: t.id, name: t.name, description: t.description, goal: t.goal, format: t.format, industries: t.industries, effects: t.effects, keywords: t.keywords, popular: t.popular, wantsProduct: t.wantsProduct, wantsImages: t.wantsImages });
}

export function recipe(id: string): TemplateRecipe | undefined {
  return RECIPES.find((r) => r.id === id);
}

export type ComposeInput = {
  title: string;
  brand?: Partial<VBrand> | null;
  /** Products chosen in the wizard (first = the page's product). */
  products?: CatalogProduct[];
  /** Images picked from the media library (templates use them before product photos). */
  images?: VAsset[];
  /** Plugin URL of the bundled placeholder art (…/assets/templates/), for previews without images. */
  placeholderBase?: string;
};

export type Composed = {
  doc: VDocument;
  /** The page product, to save in page settings (bound blocks resolve it live). */
  pageProductId?: number;
};

function productAsset(p: CatalogProduct): VAsset | null {
  if (!p.image) return null;
  return { id: `wp${p.image.wpId}`, kind: "image", src: p.image.src, wpId: p.image.wpId, width: p.image.width, height: p.image.height, ...(p.image.alt ? { alt: p.image.alt } : {}) };
}

/** Builds a document from a recipe. Pure: no I/O, ids from newId(). */
export function composeFromRecipe(r: TemplateRecipe, input: ComposeInput): Composed {
  const products = input.products ?? [];
  if (r.kind === "template") {
    const t = templateById(r.templateId ?? r.id);
    if (!t) throw new Error(`Unknown template "${r.templateId ?? r.id}"`);
    const doc = t.build({ title: input.title, brand: input.brand, products, images: input.images, placeholderBase: input.placeholderBase });
    return { doc, pageProductId: t.wantsProduct && products[0] && !isEntry(products[0]) ? products[0].id : undefined };
  }
  if (r.kind === "lookbook" || r.kind === "slider") {
    const doc = buildLookbook({ title: input.title, products, brand: input.brand ?? null, mood: r.mood, images: input.images, placeholderBase: input.placeholderBase });
    if (r.kind === "slider") {
      doc.type = "slider";
      doc.settings = { ...doc.settings, presentation: "slider", autoplay: true, loop: true, controls: true };
    }
    return { doc };
  }
  const doc = createBlankPage(input.title, input.brand?.colors?.primary ? input.brand : (r.palette ?? input.brand));
  const p = products[0];
  const asset = p ? productAsset(p) : null;
  if (asset) doc.assets[asset.id] = asset;
  const fromProduct: SectionPresetInput = p
    ? {
        headline: p.title,
        body: p.shortDescription || undefined,
        cta: { label: "Buy now", href: p.url },
        ...(asset ? { imageAssetId: asset.id, imageAlt: p.image?.alt || p.title } : {}),
      }
    : {};
  const scenes = (r.sections ?? [])
    .map((s) => {
      const preset = sectionPreset(s.preset);
      if (!preset) return null;
      return preset.build({ ...(s.fromProduct ? fromProduct : {}), ...(s.input ?? {}) });
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (scenes.length) doc.scenes = scenes;
  // Product spotlight images fall back to the stored product image when not bound live.
  if (asset) {
    for (const sc of doc.scenes) {
      const walk = (nodes: NonNullable<typeof sc.flow>["children"]) =>
        nodes.forEach((n) => {
          if (n.type === "image" && n.bind?.source === "product" && !n.assetId) (n as { assetId?: string }).assetId = asset.id;
          if ("children" in n) walk(n.children);
        });
      if (sc.flow) walk(sc.flow.children);
    }
  }
  if (p) doc.meta.description = (p.shortDescription ?? "").slice(0, 1000) || undefined;
  if (!doc.meta.description) delete doc.meta.description;
  return { doc, pageProductId: p && !isEntry(p) ? p.id : undefined };
}
