import { __ } from "../i18n";
import type { VBrand, VDocument, VFlowBlock, VFlowBox, VFlowNode, VNodeStyle, VScene, VTokens } from "../schema/document";
import { cleanBrand, createBlankDocument } from "./blank";
import { newId } from "../core/tree";
import { tokenRef } from "../core/flow";

/**
 * Page (flow layout) builders: design tokens from the brand, a blank page, terse node
 * factories and the first section presets. Pure and deterministic given ids, so the
 * same code builds pages in Studio, the wizard and VASTCR Cloud.
 */

/** Default type scale (px). */
const TEXT_SCALE = { xs: 12, sm: 14, base: 17, lg: 20, xl: 24, "2xl": 32, "3xl": 44, display: 64 } as const;
/** Default spacing scale (px). */
const SPACE_SCALE = { none: 0, "3xs": 4, "2xs": 8, xs: 12, sm: 16, md: 24, lg: 32, xl: 48, "2xl": 64, "3xl": 96, "4xl": 128 } as const;

/** Design tokens seeded from a brand (BrandVault shape); sensible neutrals otherwise. */
export function tokensFromBrand(brand?: Partial<VBrand> | null): VTokens {
  const c = brand?.colors;
  const r = brand?.radius ?? 10;
  return {
    color: {
      primary: c?.primary ?? "#111111",
      "on-primary": "#ffffff",
      secondary: c?.secondary ?? c?.primary ?? "#444444",
      accent: c?.accent ?? c?.primary ?? "#c8a27a",
      background: c?.background ?? "#ffffff",
      surface: c?.surface ?? "#f5f3f0",
      text: c?.text ?? "#141414",
      muted: c?.muted ?? "#5f5a54",
      border: "#e4e0da",
    },
    font: { heading: brand?.fonts?.heading ?? "Inter", body: brand?.fonts?.body ?? "Inter" },
    text: { ...TEXT_SCALE },
    space: { ...SPACE_SCALE },
    radius: { none: 0, sm: Math.round(r / 2), md: r, lg: r * 2, full: 999 },
    shadow: {
      sm: { x: 0, y: 1, blur: 2, spread: 0, color: "#0000001a" },
      md: { x: 0, y: 8, blur: 24, spread: -6, color: "#00000026" },
      lg: { x: 0, y: 24, blur: 48, spread: -12, color: "#00000033" },
    },
  };
}

// ── node factories ──

type Common = {
  id?: string;
  name?: string;
  style?: VNodeStyle;
  overrides?: Record<string, VNodeStyle>;
  link?: { href: string; newTab?: boolean };
  anchor?: string;
  motion?: VFlowNode["motion"];
};

function base<T extends Common>(o: T, prefix = "n") {
  const { id, name, style, overrides, link, anchor, motion } = o;
  return {
    id: id ?? newId(prefix),
    ...(name ? { name } : {}),
    ...(style ? { style } : {}),
    ...(overrides ? { overrides } : {}),
    ...(link ? { link } : {}),
    ...(anchor ? { anchor } : {}),
    ...(motion ? { motion } : {}),
  };
}

export const space = (k: keyof typeof SPACE_SCALE) => tokenRef("space", k);
export const color = (k: string) => tokenRef("color", k);
export const textSize = (k: keyof typeof TEXT_SCALE) => tokenRef("text", k);

export function box(type: VFlowBox["type"], children: VFlowNode[], o: Common = {}): VFlowBox {
  return { ...base(o), type, children };
}
export const container = (children: VFlowNode[], o: Common = {}) => box("container", children, { ...o, style: { maxWidth: 1200, paddingLeft: space("md"), paddingRight: space("md"), ...o.style } });
export const stack = (children: VFlowNode[], o: Common = {}) => box("stack", children, { ...o, style: { direction: "column", gap: space("sm"), ...o.style } });
export const row = (children: VFlowNode[], o: Common = {}) => box("stack", children, { ...o, style: { direction: "row", gap: space("sm"), align: "center", wrap: true, ...o.style } });
export const grid = (children: VFlowNode[], columns: number, o: Common = {}) => box("grid", children, { ...o, style: { columns, gap: space("lg"), ...o.style } });

export function text(tag: Extract<VFlowBlock, { type: "text" }>["tag"], value: string, o: Common = {}): VFlowBlock {
  const heading = /^h[1-6]$/.test(tag);
  return {
    ...base(o),
    type: "text",
    tag,
    paragraphs: value.split("\n\n").map((p) => ({ runs: [{ text: p }] })),
    ...(heading && !o.style?.fontFamily ? { style: { fontFamily: tokenRef("font", "heading"), ...o.style } } : {}),
  } as VFlowBlock;
}

export function button(label: string, href = "#", o: Common & { variant?: "solid" | "outline" | "ghost" | "link" } = {}): VFlowBlock {
  return { ...base(o), type: "button", label, href, variant: o.variant ?? "solid" };
}

export function image(assetId: string, alt: string, o: Common = {}): VFlowBlock {
  return { ...base(o), type: "image", assetId, alt, fit: "cover", focalX: 0.5, focalY: 0.5 };
}

export function section(name: string, children: VFlowNode[], o: { id?: string; tag?: NonNullable<VScene["flow"]>["tag"]; anchor?: string; style?: VNodeStyle; overrides?: Record<string, VNodeStyle> } = {}): VScene {
  return {
    id: o.id ?? newId("s"),
    name,
    duration: 4000,
    background: { type: "none" },
    trigger: "enter",
    layers: [],
    layout: "flow",
    flow: {
      tag: o.tag ?? "section",
      ...(o.anchor ? { anchor: o.anchor } : {}),
      style: { paddingTop: space("3xl"), paddingBottom: space("3xl"), ...o.style },
      ...(o.overrides ? { overrides: o.overrides } : {}),
      children,
    },
  };
}

/** A blank landing page: one empty flow section and brand tokens. */
export function createBlankPage(title: string, brand?: Partial<VBrand> | null, id?: string): VDocument {
  const doc = createBlankDocument("page", title, id);
  doc.scenes = [section("Section 1", [container([])])];
  doc.tokens = tokensFromBrand(brand);
  const clean = cleanBrand(brand);
  if (clean && brand?.fonts) doc.brand = clean;
  return doc;
}

// ── section presets (the start of the section library) ──

export type SectionPresetInput = { headline?: string; body?: string; cta?: { label: string; href: string }; imageAssetId?: string; imageAlt?: string };

export type SectionPreset = {
  id: string;
  name: string;
  category: "hero" | "features" | "social-proof" | "pricing" | "faq" | "cta" | "footer" | "product" | "motion";
  build: (input?: SectionPresetInput) => VScene;
};

export const SECTION_PRESETS: SectionPreset[] = [
  {
    id: "hero-split",
    name: __("Hero · split", "vastcr"),
    category: "hero",
    build: (i = {}) =>
      section("Hero", [
        container([
          grid(
            [
              stack(
                [
                  text("p", "New collection", { style: { fontSize: textSize("sm"), transform: "uppercase", letterSpacing: 0.12, color: color("muted") } }),
                  text("h1", i.headline ?? "Made to be noticed", { style: { fontSize: textSize("display"), lineHeight: 1.05, fontWeight: 700 }, overrides: { mobile: { fontSize: textSize("3xl") } } }),
                  text("p", i.body ?? "Tell visitors in one sentence why this matters to them.", { style: { fontSize: textSize("lg"), color: color("muted") } }),
                  row([button(i.cta?.label ?? "Shop now", i.cta?.href ?? "#"), button("Learn more", "#details", { variant: "link" })]),
                ],
                { style: { justify: "center", gap: space("md") } },
              ),
              ...(i.imageAssetId ? [image(i.imageAssetId, i.imageAlt ?? "", { style: { aspectRatio: 0.8, radius: tokenRef("radius", "lg") } })] : []),
            ],
            2,
            { style: { align: "center", gap: space("2xl") }, overrides: { mobile: { columns: 1, gap: space("lg") } } },
          ),
        ]),
      ], { overrides: { mobile: { paddingTop: space("xl"), paddingBottom: space("xl") } } }),
  },
  {
    id: "features-3",
    name: __("Features · three columns", "vastcr"),
    category: "features",
    build: (i = {}) =>
      section("Features", [
        container([
          stack(
            [
              text("h2", i.headline ?? "Why customers love it", { style: { fontSize: textSize("3xl"), textAlign: "center" } }),
              grid(
                [
                  ["Free shipping", "On every order over 50."],
                  ["30-day returns", "Change your mind, no questions asked."],
                  ["Made to last", "Materials chosen for years of use."],
                ].map(([h, p]) => stack([text("h3", h, { style: { fontSize: textSize("xl") } }), text("p", p, { style: { color: color("muted") } })], { style: { gap: space("2xs") } })),
                3,
                { overrides: { tablet: { columns: 2 }, mobile: { columns: 1 } } },
              ),
            ],
            { style: { gap: space("xl") } },
          ),
        ]),
      ], { style: { background: { type: "solid", color: color("surface") } } }),
  },
  {
    id: "cta-banner",
    name: __("Call to action · banner", "vastcr"),
    category: "cta",
    build: (i = {}) =>
      section("Call to action", [
        container([
          stack(
            [
              text("h2", i.headline ?? "Ready when you are", { style: { fontSize: textSize("3xl"), color: color("on-primary") } }),
              text("p", i.body ?? "Join thousands of happy customers today.", { style: { color: color("on-primary"), opacity: 0.85 } }),
              button(i.cta?.label ?? "Get started", i.cta?.href ?? "#", { style: { background: { type: "solid", color: color("on-primary") }, color: color("primary"), border: { width: 1.5, color: color("on-primary"), style: "solid" } } }),
            ],
            { style: { align: "center", textAlign: "center", gap: space("md") } },
          ),
        ]),
      ], { style: { background: { type: "solid", color: color("primary") } } }),
  },
  {
    id: "hero-centered",
    name: __("Hero · centred", "vastcr"),
    category: "hero",
    build: (i = {}) =>
      section("Hero", [
        container(
          [
            stack(
              [
                text("h1", i.headline ?? "Something worth showing up for", { style: { fontSize: textSize("display"), lineHeight: 1.05, textAlign: "center", maxWidth: 900 }, overrides: { mobile: { fontSize: textSize("3xl") } } }),
                text("p", i.body ?? "One sentence on the promise. Keep it short, specific and about the visitor.", { style: { fontSize: textSize("lg"), color: color("muted"), textAlign: "center", maxWidth: 640 } }),
                row([button(i.cta?.label ?? "Get started", i.cta?.href ?? "#"), button("See how it works", "#features", { variant: "outline" })], { style: { justify: "center" } }),
              ],
              { style: { align: "center", gap: space("md") } },
            ),
          ],
          { style: { maxWidth: 1040 } },
        ),
      ], { style: { paddingTop: space("4xl"), paddingBottom: space("4xl") }, overrides: { mobile: { paddingTop: space("2xl"), paddingBottom: space("2xl") } } }),
  },
  {
    id: "product-spotlight",
    name: __("Product spotlight", "vastcr"),
    category: "product",
    build: (i = {}) =>
      section("Product", [
        container([
          grid(
            [
              {
                id: newId("n"),
                type: "image",
                ...(i.imageAssetId ? { assetId: i.imageAssetId } : {}),
                alt: i.imageAlt ?? "",
                fit: "cover",
                focalX: 0.5,
                focalY: 0.5,
                style: { aspectRatio: 0.85, radius: tokenRef("radius", "lg"), background: { type: "solid", color: color("surface") } },
                bind: { source: "product", field: "image" },
              } as VFlowBlock,
              stack(
                [
                  { ...text("h2", i.headline ?? "Product name", { style: { fontSize: textSize("3xl") } }), bind: { source: "product", field: "title" } } as VFlowBlock,
                  { ...text("p", "49.00", { style: { fontSize: textSize("xl"), fontWeight: 600 } }), bind: { source: "product", field: "price" } } as VFlowBlock,
                  { ...text("p", i.body ?? "A short, sensory description of the product and who it is for.", { style: { color: color("muted") } }), bind: { source: "product", field: "shortDescription" } } as VFlowBlock,
                  { id: newId("n"), type: "icon-list", icon: "check", items: [{ id: newId("i"), text: "Free shipping over 50" }, { id: newId("i"), text: "30-day returns" }, { id: newId("i"), text: "Ships in 24 hours", icon: "truck" }] } as VFlowBlock,
                  { ...button(i.cta?.label ?? "Buy now", i.cta?.href ?? "#"), bind: { source: "product", field: "addToCartUrl" } } as VFlowBlock,
                ],
                { style: { justify: "center", gap: space("md") } },
              ),
            ],
            2,
            { style: { align: "center", gap: space("2xl") }, overrides: { mobile: { columns: 1, gap: space("lg") } } },
          ),
        ]),
      ]),
  },
  {
    id: "testimonials-3",
    name: __("Testimonials · three", "vastcr"),
    category: "social-proof",
    build: (i = {}) =>
      section("Testimonials", [
        container([
          stack(
            [
              text("h2", i.headline ?? "Loved by thousands", { style: { fontSize: textSize("3xl"), textAlign: "center" } }),
              grid(
                [
                  ["Beautifully made. It feels even better than it looks.", "Ana M."],
                  ["Fast delivery and the kindest support team I've dealt with.", "David R."],
                  ["My third order. That says it all.", "Ioana P."],
                ].map(([q, a]) => ({ id: newId("n"), type: "testimonial", quote: [{ runs: [{ text: q }] }], author: a, role: "Verified buyer", rating: 5 }) as VFlowBlock),
                3,
                { overrides: { tablet: { columns: 1 }, mobile: { columns: 1 } } },
              ),
            ],
            { style: { gap: space("xl") } },
          ),
        ]),
      ]),
  },
  {
    id: "pricing-2",
    name: __("Pricing · two plans", "vastcr"),
    category: "pricing",
    build: (i = {}) =>
      section("Pricing", [
        container(
          [
            stack(
              [
                text("h2", i.headline ?? "Simple, honest pricing", { style: { fontSize: textSize("3xl"), textAlign: "center" } }),
                {
                  id: newId("n"),
                  type: "pricing",
                  tiers: [
                    { id: newId("t"), name: "Starter", price: "19", period: "/month", features: ["Everything you need to start", "Email support"], cta: { label: "Choose Starter", href: "#" } },
                    { id: newId("t"), name: "Pro", price: "49", period: "/month", description: "Most popular", features: ["Everything in Starter", "Priority support", "Advanced reports"], highlight: true, cta: { label: "Choose Pro", href: "#" } },
                  ],
                  overrides: { mobile: { columns: 1 } },
                } as VFlowBlock,
              ],
              { style: { gap: space("xl") } },
            ),
          ],
          { style: { maxWidth: 880 } },
        ),
      ], { style: { background: { type: "solid", color: color("surface") } } }),
  },
  {
    id: "faq",
    name: __("FAQ", "vastcr"),
    category: "faq",
    build: (i = {}) =>
      section("FAQ", [
        container(
          [
            stack(
              [
                text("h2", i.headline ?? "Questions, answered", { style: { fontSize: textSize("3xl") } }),
                {
                  id: newId("n"),
                  type: "accordion",
                  allowMultiple: false,
                  faqSchema: true,
                  items: [
                    ["How long does delivery take?", "Orders ship within 24 hours and usually arrive in 2–4 working days."],
                    ["What if it doesn't fit?", "Returns are free for 30 days. We'll send a prepaid label."],
                    ["Do you ship internationally?", "Yes, to most of Europe. Shipping costs are shown at checkout."],
                  ].map(([q, a]) => ({ id: newId("q"), title: q, body: [{ runs: [{ text: a }] }] })),
                } as VFlowBlock,
              ],
              { style: { gap: space("lg") } },
            ),
          ],
          { style: { maxWidth: 760 } },
        ),
      ]),
  },
  {
    id: "newsletter",
    name: __("Newsletter signup", "vastcr"),
    category: "cta",
    build: (i = {}) =>
      section("Newsletter", [
        container(
          [
            stack(
              [
                text("h2", i.headline ?? "Get 10% off your first order", { style: { fontSize: textSize("2xl"), textAlign: "center" } }),
                text("p", i.body ?? "Join the list for early access to new drops. No spam, ever.", { style: { color: color("muted"), textAlign: "center" } }),
                { id: newId("n"), type: "form", fields: [{ id: newId("f"), kind: "email", label: "Email address", placeholder: "you@example.com", required: true }], submitLabel: i.cta?.label ?? "Subscribe", successMessage: "Thanks! Check your inbox for the code.", style: { width: "fill" } } as VFlowBlock,
              ],
              { style: { gap: space("sm"), align: "center" } },
            ),
          ],
          { style: { maxWidth: 560 } },
        ),
      ], { style: { background: { type: "solid", color: color("surface") } } }),
  },
  {
    id: "footer-simple",
    name: __("Footer · simple", "vastcr"),
    category: "footer",
    build: () =>
      section(
        "Footer",
        [
          container([
            row(
              [
                { ...text("p", "Your brand", { style: { fontWeight: 700, fontFamily: tokenRef("font", "heading") } }), bind: { source: "site", field: "name" } } as VFlowBlock,
                row([button("Shop", "/shop", { variant: "link" }), button("About", "/about", { variant: "link" }), button("Contact", "/contact", { variant: "link" })], { style: { gap: space("md") } }),
              ],
              { style: { justify: "between" } },
            ),
          ]),
        ],
        { tag: "footer", style: { paddingTop: space("xl"), paddingBottom: space("xl"), background: { type: "solid", color: color("text") }, color: color("background") } },
      ),
  },
];

export function sectionPreset(id: string): SectionPreset | undefined {
  return SECTION_PRESETS.find((p) => p.id === id);
}
