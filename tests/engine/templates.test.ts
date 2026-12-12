import { describe, expect, it } from "vitest";
import { RECIPES, TEMPLATES, composeFromRecipe } from "@vastcr/engine/build";
import { validateDocument } from "@vastcr/engine/schema";
import { allLayers, layerEndTime, motionSequence, sampleLayer, splitPlan } from "@vastcr/engine/core";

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

describe("motion ends on a complete frame", () => {
  // Reduced motion and no-JS visitors see the resting frame, and a hovered slide stays on its last one.
  const inputs = [{ title: "T", products: [1, 2, 3, 4, 5, 6].map(product) }, { title: "T", placeholderBase: ph }];
  for (const r of RECIPES.filter((x) => x.kind !== "page")) {
    it(`${r.id}: exits are always followed by an entrance and nothing to read or click leaves`, () => {
      for (const input of inputs) {
        const { doc } = composeFromRecipe(r, input);
        for (const scene of doc.scenes) {
          const layers = allLayers({ ...doc, scenes: [scene] }).map((h) => h.layer);
          for (const l of layers) {
            const name = `${scene.name} / ${l.name}`;
            const seq = motionSequence(l.animations);
            if (seq.length) expect(seq[seq.length - 1].kind, name).toBe("in");
            if (["button", "hotspot", "product-card"].includes(l.type)) expect(seq.filter((a) => a.kind === "out"), name).toEqual([]);
            expect(layerEndTime(l), name).toBeLessThanOrEqual(scene.duration);
            const once = (animations: typeof l.animations) => animations.filter((a) => a.kind !== "loop");
            const states = [sampleLayer({ animations: once(l.animations) }, scene.duration), ...(splitPlan(l)?.units ?? []).map((u) => sampleLayer({ animations: once(u) }, scene.duration))];
            for (const s of states) {
              expect(s.opacity, name).toBeCloseTo(1);
              expect(s.clip, name).toBeCloseTo(0);
              if (seq.some((a) => a.kind === "out")) expect(s.scale, name).toBeCloseTo(1);
            }
          }
          // One two-beat layer per scene at most.
          expect(layers.filter((l) => l.animations.some((a) => a.kind === "out")).length, scene.name).toBeLessThanOrEqual(1);
        }
      }
    });
  }

  it("split exits finish before the second entrance begins", () => {
    for (const r of RECIPES.filter((x) => x.kind !== "page")) {
      for (const { layer } of allLayers(composeFromRecipe(r, inputs[1]).doc)) {
        const seq = motionSequence(layer.animations);
        seq.forEach((a, i) => {
          if (!i) return;
          const before = layerEndTime({ ...layer, animations: [seq[i - 1]] });
          if (a.kind !== seq[i - 1].kind) expect(before, `${r.id} / ${layer.name}`).toBeLessThanOrEqual(a.start);
        });
      }
    }
  });
});
