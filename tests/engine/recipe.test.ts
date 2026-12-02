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
