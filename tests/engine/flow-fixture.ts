// A flow page using every block type, styles, overrides, tokens and bindings.
// Shared by the Vitest suite and bin/flow-parity.ts (TS ⇄ PHP parity).
import { createBlankPage, SECTION_PRESETS, flow } from "../../packages/engine/src/build/index";
import type { VDocument } from "../../packages/engine/src/schema/index";

export function flowFixture(): VDocument {
  const { section, container, grid, text, button } = flow;
  const product = { productId: 12, snapshot: { title: "Linen shirt & co", price: "49 lei", regularPrice: "69 lei", url: "https://example.test/p/linen?a=1&b=2", imageAssetId: "a1" } };
  const doc = createBlankPage("Parity page", { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } }, "p_flow");
  doc.assets.a1 = { id: "a1", kind: "image", src: "https://example.test/a.jpg", alt: "A \"quoted\" <alt>", width: 1200, height: 800 };
  doc.assets.v1 = { id: "v1", kind: "video", src: "https://example.test/a.mp4" };
  let n = 0;
  const id = (p: string) => `${p}${++n}`;
  doc.scenes = [
    ...SECTION_PRESETS.map((p, i) => {
      const s = p.build({ imageAssetId: "a1", imageAlt: "Model", headline: i === 0 ? "Fall <in> love & stay" : undefined });
      // deterministic ids
      const re = (x: { id: string; children?: unknown[] }) => {
        x.id = id("n");
        (x.children as { id: string }[] | undefined)?.forEach((c) => re(c as { id: string; children?: unknown[] }));
      };
      s.id = `s_${p.id}`;
      s.flow!.children.forEach((c) => re(c as { id: string; children?: unknown[] }));
      return s;
    }),
    section(
      "Blocks",
      [
        container(
          [
            grid(
              [
                text("h2", "Everything", { id: "b_h", style: { fontFamily: "Playfair Display", letterSpacing: -0.02, italic: true } }),
                { id: "b_txt", type: "text", tag: "p", paragraphs: [{ runs: [{ text: "Bold ", bold: true }, { text: "link", href: "/about?x=1&y=2", color: "#ff0000" }] }, { runs: [{ text: "Second's line" }] }], motion: { preset: "slideUp", duration: 600, delay: 100, easing: "easeOutCubic", intensity: 1 } },
                { id: "b_site", type: "text", tag: "p", paragraphs: [{ runs: [{ text: "fallback" }] }], bind: { source: "site", field: "name" } },
                { id: "b_img", type: "image", assetId: "a1", fit: "contain", focalX: 0.25, focalY: 0.333, link: { href: "https://example.test/x", newTab: true }, style: { aspectRatio: 1.5, radius: "var(--vx-radius-md)" } },
                { id: "b_vid", type: "video", assetId: "v1", posterAssetId: "a1", autoplay: false, muted: true, loop: false, controls: true },
                button("Buy now", "/shop", { id: "b_btn" }),
                { id: "b_card", type: "product-card", product, show: { image: true, title: true, price: true, button: true }, buttonLabel: "Shop" },
                { id: "b_gal", type: "gallery", assetIds: ["a1", "a1"], layout: "grid", columns: 2, overrides: { mobile: { columns: 1 } } },
                { id: "b_div", type: "divider", style: { border: { width: 1, color: "var(--vx-color-border)", style: "dashed" } } },
                { id: "b_sp", type: "spacer", height: "var(--vx-space-xl)" },
                { id: "b_emb", type: "embed", projectId: 42 },
                { id: "b_form", type: "form", fields: [{ id: "email", kind: "email", label: "Email", required: true, placeholder: "you@site.com" }, { id: "msg", kind: "textarea", label: "Message", required: false }, { id: "ok", kind: "checkbox", label: "I agree", required: true }], submitLabel: "Join", successMessage: "Thanks!" },
                { id: "b_acc", type: "accordion", items: [{ id: "q1", title: "Shipping?", body: [{ runs: [{ text: "Free over 50." }] }] }, { id: "q2", title: "Returns?", body: [{ runs: [{ text: "30 days." }] }] }], allowMultiple: false, faqSchema: true },
                { id: "b_cd", type: "countdown", until: "2027-01-01T00:00:00+02:00", expiredText: "Ended", show: { days: true, hours: true, minutes: true, seconds: false } },
                { id: "b_pr", type: "pricing", tiers: [{ id: "t1", name: "Basic", price: "9 €", period: "/mo", features: ["One", "Two"], cta: { label: "Buy", href: "/buy" } }, { id: "t2", name: "Pro", price: "19 €", description: "Best value", features: [], highlight: true, cta: { label: "Go pro", href: "/pro" } }] },
                { id: "b_tm", type: "testimonial", quote: [{ runs: [{ text: "Love it" }] }], author: "Ana", role: "Customer", avatarAssetId: "a1", rating: 4.5 },
                { id: "b_il", type: "icon-list", icon: "check", items: [{ id: "i1", text: "Organic cotton" }, { id: "i2", text: "Ships fast", icon: "truck" }, { id: "i3", text: "Unknown icon", icon: "nope" }] },
                { id: "b_atc", type: "add-to-cart", product, label: "Add to cart", quantity: true, showPrice: true },
              ],
              3,
              {
                id: "b_grid",
                style: { gap: 24, background: { type: "gradient", kind: "linear", angle: 90, stops: [{ color: "#ffffff", at: 0 }, { color: "#f0e6dc", at: 0.333 }] }, shadow: { x: 0, y: 4, blur: 12, spread: 0, color: "#0000001a" } },
                overrides: { tablet: { columns: 2 }, mobile: { columns: 1, hidden: false, paddingTop: 0 } },
              },
            ),
          ],
          { id: "b_ct", link: { href: "/collection" }, name: "Collection" },
        ),
      ],
      { id: "s_blocks", tag: "main", anchor: "blocks", style: { background: { type: "image", assetId: "a1", fit: "cover", focalX: 0.5, focalY: 0.2, overlay: "#00000066" }, minHeight: "screen", width: 900 } },
    ),
    section("Video hero", [], { id: "s_video", style: { background: { type: "video", assetId: "v1", posterAssetId: "a1", overlay: "#00000033" } }, overrides: { mobile: { hidden: true } } }),
  ];
  return doc;
}

export const PARITY_CTX = {
  scope: "vx-p7",
  pageId: 7,
  formAction: "https://example.test/wp-json/vastcr/v1/forms",
  site: { name: "Sakura & Co", tagline: "Fresh", url: "https://example.test/" },
  sentForm: "b_form",
};
