import { describe, expect, it } from "vitest";
import { RECIPES, TEMPLATES, composeFromRecipe } from "@vastcr/engine/build";
import { validateDocument } from "@vastcr/engine/schema";
import { allLayers } from "@vastcr/engine/core";

const product = (i: number) => ({ id: 20 + i, title: `Piece ${i}`, url: `https://shop.test/p/${i}`, price: "€40", shortDescription: "Short line.", image: { wpId: 100 + i, src: `https://shop.test/${i}.jpg`, width: 1200, height: 1500, alt: `Piece ${i}` } });
const ph = "https://site.test/wp-content/plugins/vastcr/assets/templates/";

describe("code-built templates", () => {
  it("every template is registered as a recipe with gallery metadata", () => {
    for (const t of TEMPLATES) {
      const r = RECIPES.find((x) => x.id === t.id)!;
      expect(r.kind).toBe("template");
      expect(r.format).toBeTruthy();
      expect(r.keywords?.length).toBeGreaterThan(3);
    }
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
  });

  for (const t of TEMPLATES) {
    const r = RECIPES.find((x) => x.id === t.id)!;
    it(`${t.id}: valid and deterministic with products, with placeholders, and empty`, () => {
      for (const input of [{ title: "T", products: [1, 2, 3, 4, 5, 6].map(product) }, { title: "T", placeholderBase: ph }, { title: "T" }]) {
        const a = composeFromRecipe(r, input).doc;
        const b = composeFromRecipe(r, input).doc;
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        const v = validateDocument(a);
        expect(v.issues.filter((i) => i.severity === "error"), t.id).toEqual([]);
        expect(a.type).toBe(t.type);
        expect(a.scenes.length).toBeGreaterThan(0);
      }
      // Placeholders are used only when nothing else fills a slot.
      const withPh = composeFromRecipe(r, { title: "T", placeholderBase: ph }).doc;
      const withProducts = composeFromRecipe(r, { title: "T", products: [1, 2, 3].map(product), placeholderBase: ph }).doc;
      expect(Object.values(withProducts.assets).some((x) => x.src.startsWith(ph))).toBe(false);
      if (Object.keys(withPh.assets).length) expect(Object.values(withPh.assets).every((x) => x.src.startsWith(ph))).toBe(true);
    });

    if (["social", "ad", "video"].includes(t.format)) {
      it(`${t.id}: every layer has a frame on every format`, () => {
        const doc = composeFromRecipe(r, { title: "T", placeholderBase: ph }).doc;
        const others = doc.artboards.slice(1).map((a) => a.id);
        for (const { layer } of allLayers(doc)) for (const ab of others) expect(layer.overrides?.[ab]?.w, `${layer.name} on ${ab}`).toBeTruthy();
      });
    }
  }

  it("media picks come before product photos", () => {
    const r = RECIPES.find((x) => x.id === "hero-coastal")!;
    const doc = composeFromRecipe(r, { title: "T", products: [product(1)], images: [{ id: "m1", kind: "image", src: "https://site.test/m1.jpg" }] }).doc;
    const img = allLayers(doc).find(({ layer }) => layer.type === "image")!.layer as { assetId: string };
    expect(img.assetId).toBe("m1");
  });
});

describe("site brand as stored (nulls for unset fields)", () => {
  it("every recipe still composes a valid document", () => {
    const stored = { colors: { primary: "#8c6a4f" }, fonts: { heading: "Fraunces", body: "Inter" }, tone: null, logo: null } as never;
    for (const r of RECIPES) {
      const v = validateDocument(composeFromRecipe(r, { title: "T", brand: stored }).doc);
      expect(v.issues.filter((i) => i.severity === "error"), r.id).toEqual([]);
    }
  });
});
