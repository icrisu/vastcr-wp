import type { VAsset, VBrand, VDocument } from "../schema/document";
import { createBlankPage, sectionPreset, type SectionPresetInput } from "./page";
import { buildLookbook, type CatalogProduct } from "./lookbook";

/**
 * Template recipes: a template is a list of section presets plus how to fill them, not a
 * frozen document. composeFromRecipe() is pure — the same inputs give the same page in
 * Studio's wizard, in template previews and in VASTCR Cloud. Product fields used by
 * bound blocks stay live (resolved on render from the page's product).
 */
export type RecipeKind = "page" | "lookbook" | "slider";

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
  mood?: "light" | "dark";
};

export const RECIPES: TemplateRecipe[] = [
  {
    id: "page-product-launch",
    kind: "page",
    name: "Product launch",
    description: "Hero, live product spotlight, benefits, reviews, FAQ and a closing call to action.",
    goal: "launch",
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
    name: "Flash sale",
    description: "Urgent, focused: a bold offer, the product with its live price, proof and one action.",
    goal: "sell",
    wantsProduct: true,
    sections: [
      { preset: "hero-centered", input: { headline: "48 hours only", body: "Our best prices of the season — while stock lasts." }, fromProduct: true },
      { preset: "product-spotlight" },
      { preset: "testimonials-3" },
      { preset: "cta-banner", input: { headline: "Don't miss it" }, fromProduct: true },
      { preset: "footer-simple" },
    ],
  },
  {
    id: "page-lead-capture",
    kind: "page",
    name: "Lead capture",
    description: "A clear promise, three reasons and an email signup. Ideal for waitlists and offers.",
    goal: "leads",
    sections: [{ preset: "hero-centered" }, { preset: "features-3" }, { preset: "newsletter" }, { preset: "faq" }, { preset: "footer-simple" }],
  },
  {
    id: "page-services",
    kind: "page",
    name: "Services & pricing",
    description: "Explain the offer, compare plans, answer objections and convert.",
    goal: "sell",
    sections: [{ preset: "hero-centered" }, { preset: "features-3" }, { preset: "pricing-2" }, { preset: "testimonials-3" }, { preset: "faq" }, { preset: "cta-banner" }, { preset: "footer-simple" }],
  },
  { id: "page-blank", kind: "page", name: "Blank page", description: "One empty section in your brand. Build it your way.", goal: "blank", sections: [] },
  { id: "lookbook-editorial", kind: "lookbook", name: "Editorial lookbook", description: "Light, airy scroll story with shoppable products.", goal: "story", wantsProduct: true, mood: "light" },
  { id: "lookbook-noir", kind: "lookbook", name: "Noir lookbook", description: "Dark, high-contrast and cinematic.", goal: "story", wantsProduct: true, mood: "dark" },
  { id: "slider-products", kind: "slider", name: "Product slider", description: "Animated slides, one product each, with live prices.", goal: "sell", wantsProduct: true, mood: "light" },
];

export function recipe(id: string): TemplateRecipe | undefined {
  return RECIPES.find((r) => r.id === id);
}

export type ComposeInput = {
  title: string;
  brand?: Partial<VBrand> | null;
  /** Products chosen in the wizard (first = the page's product). */
  products?: CatalogProduct[];
  /** Short line under the title (lookbooks). */
  intro?: string;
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
  if (r.kind === "lookbook" || r.kind === "slider") {
    const doc = buildLookbook({ title: input.title, products, brand: input.brand ?? null, mood: r.mood, intro: input.intro });
    if (r.kind === "slider") {
      doc.type = "slider";
      doc.settings = { ...doc.settings, presentation: "slider", autoplay: true, loop: true, controls: true };
    }
    return { doc };
  }
  const doc = createBlankPage(input.title, input.brand);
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
  return { doc, pageProductId: p?.id };
}
