import { describe, expect, it } from "vitest";
import { createBlankDocument } from "@vastcr/engine/build";
import { validateDocument, documentJsonSchema, type VDocument, type VLayer } from "@vastcr/engine/schema";
import { applyOperations, OpError } from "@vastcr/engine/ops";
import { sampleLayer, ease, resolveFrame, sceneTimeline, findLayer } from "@vastcr/engine/core";

const text = (id: string, extra: Partial<VLayer> = {}): VLayer =>
  ({
    id,
    name: "Headline",
    type: "text",
    tag: "h1",
    frame: { x: 100, y: 100, w: 600, h: 120, rotation: 0, opacity: 1 },
    paragraphs: [{ runs: [{ text: "Autumn Edit" }] }],
    style: { fontFamily: "Inter", fontSize: 72, fontWeight: 700, lineHeight: 1.1, letterSpacing: 0, color: "#111111", align: "left", verticalAlign: "top", transform: "none", italic: false },
    animations: [],
    ...extra,
  }) as VLayer;

function docWithLayer(): VDocument {
  const doc = createBlankDocument("lookbook", "Test");
  const { doc: d } = applyOperations(doc, [{ op: "addLayer", sceneId: doc.scenes[0].id, layer: text("t1") }]);
  return d;
}

describe("schema", () => {
  it("blank documents of every type validate", () => {
    for (const type of ["page", "slider", "landing", "lookbook", "social", "product_ad", "video", "campaign", "interactive"] as const) {
      const res = validateDocument(createBlankDocument(type, "x"));
      expect(res.ok, type).toBe(true);
    }
  });
  it("rejects scripts in URLs and unknown fields types", () => {
    const d = docWithLayer() as unknown as { scenes: { layers: Record<string, unknown>[] }[] };
    d.scenes[0].layers[0].link = { href: "javascript:alert(1)" };
    expect(validateDocument(d).ok).toBe(false);
  });
  it("reports missing assets and duplicate ids", () => {
    const d = docWithLayer();
    const { doc } = applyOperations(d, [
      { op: "addLayer", sceneId: d.scenes[0].id, layer: { ...(text("img") as object), type: "image", assetId: "nope", fit: "cover", focalX: 0.5, focalY: 0.5 } as unknown as VLayer },
    ]);
    const res = validateDocument(doc);
    expect(res.ok).toBe(false);
    expect(res.issues.some((i) => i.message.includes("Missing asset"))).toBe(true);
  });
  it("produces a JSON schema for PHP", () => {
    const s = documentJsonSchema();
    expect(s.type).toBe("object");
    expect(JSON.stringify(s)).toContain("vastcr.doc/1");
  });
});

describe("operations", () => {
  it("applies and inverts a batch exactly", () => {
    const before = docWithLayer();
    const { doc, inverse } = applyOperations(before, [
      { op: "updateLayer", layerId: "t1", patch: { frame: { x: 200 }, style: { color: "#ff0000" } } },
      { op: "duplicateLayer", layerId: "t1", newId: "t2" },
      { op: "setAnimation", layerId: "t2", animation: { id: "a1", kind: "in", preset: "slideUp", intensity: 1, start: 0, duration: 800, easing: "easeOutCubic" } },
      { op: "reorderLayer", layerId: "t2", index: 0 },
    ]);
    expect(findLayer(doc, "t1")!.layer.frame.x).toBe(200);
    expect(doc.scenes[0].layers[0].id).toBe("t2");
    const { doc: restored } = applyOperations(doc, inverse);
    expect(restored).toEqual(before);
    expect(before.scenes[0].layers).toHaveLength(1); // input untouched
  });
  it("writes artboard-specific frames as overrides", () => {
    const d = docWithLayer();
    const { doc } = applyOperations(d, [{ op: "updateLayer", layerId: "t1", artboardId: "mobile", patch: { frame: { x: 20, w: 350 } } }]);
    const l = findLayer(doc, "t1")!.layer;
    expect(l.frame.x).toBe(100);
    expect(l.overrides?.mobile).toEqual({ x: 20, w: 350 });
  });
  it("fails atomically with the operation index", () => {
    const d = docWithLayer();
    expect(() => applyOperations(d, [{ op: "deleteLayer", layerId: "t1" }, { op: "deleteLayer", layerId: "t1" }])).toThrow(OpError);
  });
  it("refuses prototype pollution keys", () => {
    const d = docWithLayer();
    const { doc } = applyOperations(d, [{ op: "updateLayer", layerId: "t1", patch: JSON.parse('{"__proto__":{"polluted":1}}') }]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(validateDocument(doc).ok).toBe(true);
  });
});

describe("timeline", () => {
  const layer = { animations: [{ id: "a", kind: "in" as const, preset: "slideUp" as const, intensity: 1, start: 200, duration: 1000, easing: "linear" as const }] };
  it("holds the first frame before an entrance and rests after it", () => {
    expect(sampleLayer(layer, 0).opacity).toBe(0);
    expect(sampleLayer(layer, 0).y).toBe(80);
    expect(sampleLayer(layer, 5000)).toMatchObject({ opacity: 1, y: 0 });
  });
  it("is monotonic for an ease-out curve", () => {
    let prev = -1;
    for (let x = 0; x <= 1; x += 0.05) {
      const v = ease("easeOutCubic", x);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it("scales frames to other artboards unless overridden", () => {
    const doc = createBlankDocument("landing", "x");
    const [desktop, , mobile] = doc.artboards;
    const f = resolveFrame({ frame: { x: 144, y: 100, w: 720, h: 200, rotation: 0, opacity: 1 } }, desktop, mobile);
    expect(f.w).toBeCloseTo(720 * (390 / 1440));
    expect(resolveFrame({ frame: { x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1 }, overrides: { mobile: { w: 300 } } }, desktop, mobile).w).toBe(300);
  });
  it("lays scenes on the project timeline", () => {
    const doc = createBlankDocument("video", "x");
    expect(sceneTimeline(doc).total).toBe(5000);
  });
});

import { analyzeDocument, contrastRatio } from "@vastcr/engine/analyze";
describe("analyze", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
  it("flags low contrast and missing alt", () => {
    const d = docWithLayer();
    const { doc } = applyOperations(d, [{ op: "updateLayer", layerId: "t1", patch: { style: { color: "#f4f4f4" } } }]);
    const r = analyzeDocument(doc);
    expect(r.findings.some((f) => f.category === "contrast" && f.layerId === "t1")).toBe(true);
    expect(r.score).toBeLessThan(100);
  });
});

import { resolveFontSize } from "@vastcr/engine/core";
describe("responsive type", () => {
  it("scales font size with the artboard and honours overrides", () => {
    const d = docWithLayer();
    const [desktop, , mobile] = d.artboards;
    const l = findLayer(d, "t1")!.layer;
    expect(resolveFontSize(l, 72, desktop, mobile)).toBeCloseTo(72 * (390 / 1440));
    const { doc } = applyOperations(d, [{ op: "updateLayer", layerId: "t1", artboardId: "mobile", patch: { style: { fontSize: 40 } } }]);
    const l2 = findLayer(doc, "t1")!.layer;
    expect(l2.overrides?.mobile?.fontSize).toBe(40);
    expect((l2 as { style: { fontSize: number } }).style.fontSize).toBe(72);
    expect(resolveFontSize(l2, 72, desktop, mobile)).toBe(40);
    expect(validateDocument(doc).ok).toBe(true);
  });
});

import { adaptSceneToArtboard, responsiveFontSize } from "@vastcr/engine/build";
describe("adapt to artboard", () => {
  it("stacks layers inside margins with mobile type and grows the scene", () => {
    const d = docWithLayer();
    const { doc } = applyOperations(d, [{ op: "addLayer", sceneId: d.scenes[0].id, layer: text("t2", { frame: { x: 100, y: 260, w: 600, h: 60, rotation: 0, opacity: 1 } } as Partial<VLayer>) }]);
    const ops = adaptSceneToArtboard(doc, doc.scenes[0].id, "mobile");
    const { doc: out } = applyOperations(doc, ops);
    const a = findLayer(out, "t1")!.layer;
    const b = findLayer(out, "t2")!.layer;
    expect(a.overrides!.mobile!.x).toBe(b.overrides!.mobile!.x);
    expect(b.overrides!.mobile!.y!).toBeGreaterThan(a.overrides!.mobile!.y! + a.overrides!.mobile!.h!);
    expect(a.overrides!.mobile!.fontSize).toBe(responsiveFontSize(72, 390));
    expect(validateDocument(out).ok).toBe(true);
  });
});

import { buildLookbook } from "@vastcr/engine/build";
import { analyzeDocument as analyze2 } from "@vastcr/engine/analyze";
describe("lookbook generator", () => {
  const products = Array.from({ length: 6 }, (_, i) => ({
    id: 100 + i,
    title: `Piece ${i + 1}`,
    url: `https://shop.test/p/${i}`,
    price: "€120",
    image: { wpId: 500 + i, src: `https://shop.test/img/${i}.jpg`, width: 1200, height: 1500, alt: `Piece ${i + 1}` },
  }));
  it("produces a valid, well-scored lookbook", () => {
    const doc = buildLookbook({ title: "Autumn Edit", products });
    const v = validateDocument(doc);
    expect(v.ok, JSON.stringify(v.issues)).toBe(true);
    expect(doc.scenes.length).toBe(6);
    const report = analyze2(doc);
    const errors = report.findings.filter((f) => f.severity === "error");
    expect(errors).toEqual([]);
    expect(report.score).toBeGreaterThanOrEqual(70);
  });
  it("keeps products without a photo (placeholder art) and previews stand-ins without products", () => {
    const noPhoto = products.map((p, i) => (i % 2 ? { ...p, image: null } : p));
    const doc = buildLookbook({ title: "Mixed", products: noPhoto, placeholderBase: "https://site.test/ph/" });
    expect(validateDocument(doc).ok).toBe(true);
    expect(doc.scenes.length).toBe(6);
    expect(Object.keys(doc.assets).some((k) => k.startsWith("ph"))).toBe(true);
    const sample = buildLookbook({ title: "Sample", products: [], placeholderBase: "https://site.test/ph/" });
    expect(validateDocument(sample).ok).toBe(true);
    expect(sample.scenes.length).toBeGreaterThan(1);
    expect(JSON.stringify(sample)).not.toContain('"productId"');
  });
  for (const mood of ["light", "dark", "shop"] as const) {
    it(`${mood}: one scene per product, same motion, photo side alternating, no closing grid`, () => {
      const nine = Array.from({ length: 9 }, (_, i) => ({ ...products[i % 6], id: 200 + i, title: `Look ${i + 1}`, image: { ...products[i % 6].image, wpId: 600 + i } }));
      const doc = buildLookbook({ title: "Nine", products: nine, mood });
      expect(validateDocument(doc).ok).toBe(true);
      expect(doc.scenes.length).toBe(9);
      expect(analyze2(doc).findings.filter((f) => f.severity === "error")).toEqual([]);
      const motion = (s: (typeof doc.scenes)[number]) => s.layers.map((l) => [l.type, l.animations.map((a) => [a.kind, a.preset, a.start, a.duration])]);
      const photos = doc.scenes.map((s) => s.layers.find((l) => l.type === "image")!.frame);
      doc.scenes.forEach((s, i) => {
        expect(motion(s)).toEqual(motion(doc.scenes[0]));
        expect(photos[i].x).toBe(photos[i % 2].x);
        // Only the product slider shows its live price in a card, one per slide; never a grid.
        expect(s.layers.filter((l) => l.type === "product-card").length).toBe(mood === "shop" ? 1 : 0);
      });
      expect(photos[0].x).toBeLessThan(photos[1].x);
    });
  }
});

describe("deleteScene", () => {
  it("removes the scene's own audio and restores it on undo", () => {
    const base = createBlankDocument("lookbook", "Test");
    const a = base.scenes[0].id;
    const { doc: two } = applyOperations(base, [{ op: "addScene", scene: { ...base.scenes[0], id: "s-b", name: "B", layers: [] } }]);
    const track = (id: string, sceneId?: string) => ({ id, name: id, kind: "music", assetId: "as1", start: 0, offset: 0, volume: 0.8, fadeIn: 0, fadeOut: 0, loop: false, ...(sceneId ? { sceneId } : {}) });
    const { doc: withAudio } = applyOperations(two, [
      { op: "setAudioTrack", track: track("all") },
      { op: "setAudioTrack", track: track("b", "s-b") },
      { op: "setAudioTrack", track: track("a", a) },
    ] as never);
    const { doc, inverse } = applyOperations(withAudio, [{ op: "deleteScene", sceneId: "s-b" }]);
    expect(doc.scenes.map((s) => s.id)).toEqual([a]);
    expect(doc.audio.tracks.map((t) => t.id)).toEqual(["all", "a"]);
    const { doc: restored } = applyOperations(doc, inverse);
    expect(restored.scenes.map((s) => s.id)).toEqual([a, "s-b"]);
    expect(restored.audio.tracks.map((t) => t.id).sort()).toEqual(["a", "all", "b"]);
  });
});
