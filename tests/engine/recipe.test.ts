import { describe, expect, it } from "vitest";
import { RECIPES, composeFromRecipe } from "@vastcr/engine/build";
import { validateDocument } from "@vastcr/engine/schema";
import { walkDocNodes } from "@vastcr/engine/core";

const product = { id: 12, sku: "LIN-1", title: "Linen shirt", url: "https://shop.test/p/linen", price: "49 lei", regularPrice: null, shortDescription: "Breathable linen for warm days.", image: { wpId: 7, src: "https://shop.test/linen.jpg", width: 1200, height: 1500, alt: "Linen shirt" } };

describe("recipes", () => {
  for (const r of RECIPES) {
    it(`${r.id} composes a valid document with and without a product`, () => {
      for (const products of [[product, { ...product, id: 13, image: { ...product.image, wpId: 8 } }], []]) {
        const { doc, pageProductId } = composeFromRecipe(r, { title: "Test", products, brand: { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" } } });
        const v = validateDocument(doc);
        expect(v.issues.filter((i) => i.severity === "error"), r.id).toEqual([]);
        if (r.kind === "page") {
          expect(doc.type).toBe("page");
          expect(pageProductId).toBe(products.length ? 12 : undefined);
        }
      }
    });
  }
  it("binds product fields instead of copying them (prices stay live)", () => {
    const { doc } = composeFromRecipe(RECIPES.find((r) => r.id === "page-product-launch")!, { title: "Launch", products: [product] });
    const bound = [...walkDocNodes(doc)].filter((h) => "bind" in h.node && h.node.bind?.source === "product");
    expect(bound.some((h) => h.node.type === "text" && h.node.bind?.field === "price")).toBe(true);
    const text = JSON.stringify(doc);
    expect(text).not.toContain("49 lei");
    expect(text).toContain("Linen shirt");
  });
});

describe("entries (posts and custom post types)", () => {
  const entry = (id: number, wpId: number) => ({ id, kind: "entry" as const, title: `Trip ${id}`, url: `https://site.test/trips/${id}`, price: "", shortDescription: "Ten days along the coast.", image: { wpId, src: `https://site.test/${wpId}.jpg`, width: 1600, height: 1200, alt: "" }, gallery: [{ wpId: wpId + 100, src: `https://site.test/${wpId + 100}.jpg`, width: 1600, height: 1200 }] });
  const list = [entry(31, 1), entry(32, 2), entry(33, 3), entry(34, 4)];
  const sliderOrLookbook = RECIPES.filter((r) => ["lookbook", "slider", "carousel", "hero"].includes(r.format));

  for (const r of sliderOrLookbook) {
    it(`${r.id} links entries without product bindings`, () => {
      const { doc, pageProductId } = composeFromRecipe(r, { title: "Trips", products: list });
      expect(validateDocument(doc).issues.filter((i) => i.severity === "error"), r.id).toEqual([]);
      expect(pageProductId).toBeUndefined();
      const text = JSON.stringify(doc);
      expect(text).not.toContain('"productId"');
      expect(text).not.toContain('"product-card"');
      expect(text).not.toContain('"hotspot"');
      if (r.wantsProduct) expect(text).toContain("https://site.test/trips/31");
    });
  }

  it("entries without a page of their own get no link buttons", () => {
    const local = list.map((e) => ({ ...e, url: "" }));
    for (const r of sliderOrLookbook) {
      const { doc } = composeFromRecipe(r, { title: "Menu", products: local });
      expect(validateDocument(doc).issues.filter((i) => i.severity === "error"), r.id).toEqual([]);
      type L = { type: string; href?: string; children?: L[] };
      const all = (ls: L[]): L[] => ls.flatMap((l) => [l, ...all(l.children ?? [])]);
      const buttons = doc.scenes.flatMap((sc) => all(sc.layers as unknown as L[])).filter((l) => l.type === "button");
      expect(buttons.filter((b) => !b.href), r.id).toEqual([]);
      expect(buttons.some((b) => b.href === "https://site.test/trips/31"), r.id).toBe(false);
    }
  });

  it("fills extra image slots from entry galleries", () => {
    const r = RECIPES.find((x) => x.kind === "template" && (x.wantsImages ?? 0) >= 2)!;
    const { doc } = composeFromRecipe(r, { title: "Trips", products: [entry(31, 1)] });
    expect(Object.keys(doc.assets)).toEqual(expect.arrayContaining(["wp1", "wp101"]));
  });
});
