import { describe, expect, it } from "vitest";
import { splitTokens, splitPlan, unitOrder, unitAnimations, layerEndTime, countUnits, PRESET_NAMES, PRESETS_BY_KIND, PRESET_LABELS, presetTracks, sampleLayer, REST_STATE, stateMatrix2D, clipBox, type LayerState, type VAnimation, type VPreset } from "@vastcr/engine/core";

const anim = (preset: VPreset, kind: VAnimation["kind"], extra: Partial<VAnimation> = {}): VAnimation =>
  ({ id: "a", kind, preset, intensity: 1, start: 0, duration: 1000, easing: "linear", ...extra }) as VAnimation;

const atRest = (s: LayerState) => {
  expect(s.x).toBeCloseTo(0, 6);
  expect(s.y).toBeCloseTo(0, 6);
  expect(s.rotate % 360).toBeCloseTo(0, 6);
  expect(s.scale).toBeCloseTo(1, 6);
  expect(s.opacity).toBeCloseTo(1, 6);
  expect(s.blur).toBeCloseTo(0, 6);
  expect(s.clip).toBeCloseTo(0, 6);
  expect(s.skewX).toBeCloseTo(0, 6);
  expect(s.rotateY).toBeCloseTo(0, 6);
};

describe("motion presets", () => {
  it("every preset has a label, belongs to a kind and expands to valid tracks", () => {
    const listed = new Set(Object.values(PRESETS_BY_KIND).flat());
    for (const p of PRESET_NAMES) {
      expect(PRESET_LABELS[p], p).toBeTruthy();
      expect(listed.has(p), `${p} is in PRESETS_BY_KIND`).toBe(true);
      const tracks = presetTracks(p, 1);
      expect(tracks.length).toBeGreaterThan(0);
      expect(tracks.length).toBeLessThanOrEqual(9);
      for (const t of tracks) for (const k of t.keyframes) expect(k.t >= 0 && k.t <= 1).toBe(true);
    }
  });

  it("entrances end at rest", () => {
    for (const p of PRESETS_BY_KIND.in) atRest(sampleLayer({ animations: [anim(p, "in")] }, 1000));
  });

  it("exits start at rest and end hidden or moved", () => {
    for (const p of PRESETS_BY_KIND.out) {
      atRest(sampleLayer({ animations: [anim(p, "out")] }, 0));
      const end = sampleLayer({ animations: [anim(p, "out")] }, 1000);
      expect(end.opacity < 0.01 || end.clip > 99, p).toBe(true);
    }
  });

  it("loops and emphasis return to rest", () => {
    for (const p of [...PRESETS_BY_KIND.loop, ...PRESETS_BY_KIND.emphasis]) {
      if (p === "kenBurns") continue; // ken burns holds its push, then restarts
      const kind = PRESETS_BY_KIND.loop.includes(p) ? "loop" : "emphasis";
      const layer = { animations: [anim(p, kind)] };
      atRest(sampleLayer(layer, 0));
      if (kind === "emphasis") atRest(sampleLayer(layer, 999.999));
    }
  });

  it("new 3D/skew properties accumulate", () => {
    expect(sampleLayer({ animations: [anim("flipIn", "in")] }, 0).rotateY).toBe(-70);
    expect(sampleLayer({ animations: [anim("skewIn", "in")] }, 0).skewX).toBe(18);
  });

  it("maskWipeDown anchors the reveal at the top", () => {
    const s = sampleLayer({ animations: [anim("maskWipeDown", "in")] }, 250);
    expect(s.clipSide).toBe("top");
    const r = clipBox(s, 100, 200);
    expect(r.y).toBe(0);
    expect(r.h).toBeCloseTo(200 * (1 - s.clip / 100));
  });
});

describe("entrances and exits in sequence", () => {
  // As stored by Studio: in the order they were added, not in time order.
  const seq = [
    anim("revealUp", "in", { id: "c", start: 3600 }),
    anim("fadeOut", "out", { id: "b", start: 2600, duration: 600 }),
    anim("slideUp", "in", { id: "a", start: 1500 }),
  ];
  const at = (animations: VAnimation[], t: number) => sampleLayer({ animations }, t);
  const text = (animations: VAnimation[]) => ({ id: "t", type: "text", paragraphs: [{ runs: [{ text: "abcd" }] }], animations }) as unknown as Parameters<typeof splitPlan>[0];

  it("In, Out, In shows the layer twice", () => {
    expect(at(seq, 0)).toMatchObject({ opacity: 0, clip: 0 });
    atRest(at(seq, 2550));
    expect(at(seq, 2900).opacity).toBeCloseTo(0.5);
    expect(at(seq, 3400).opacity).toBe(0);
    expect(at(seq, 3600)).toMatchObject({ opacity: 1, clip: 100 });
    expect(at(seq, 4100)).toMatchObject({ opacity: 1, clip: 50 });
    atRest(at(seq, 4600));
    atRest(at(seq, 6000));
  });

  it("a final Out hides it again, and stored order does not matter", () => {
    const four = [...seq, anim("fadeOut", "out", { id: "d", start: 5000, duration: 500 })];
    atRest(at(four, 4800));
    expect(at(four, 6000).opacity).toBe(0);
    for (const t of [0, 2000, 2900, 3400, 4100, 5200]) expect(at([...four].reverse(), t)).toEqual(at(four, t));
  });

  it("entrances without an exit between them still combine", () => {
    const two = [anim("fadeIn", "in"), anim("zoomIn", "in", { start: 500 })];
    expect(at(two, 250).opacity).toBe(0);
    expect(at(two, 750).opacity).toBeCloseTo(0.75 * 0.25);
  });

  it("loops run across appearances", () => {
    const float = anim("float", "loop");
    expect(at([...seq, float], 2500).y).toBe(-14);
    expect(at([...seq, float], 5500).y).toBe(-14);
  });

  it("letters follow whole-box motions, and stagger adds no appearances", () => {
    const l = text([anim("fadeIn", "in"), anim("fadeOut", "out", { start: 2000, split: { by: "chars", stagger: 100, order: "forward" } }), anim("fadeIn", "in", { start: 4000 })]);
    const last = { animations: splitPlan(l)!.units[3] };
    atRest(sampleLayer(l, 2000));
    expect(sampleLayer(last, 3500).opacity).toBe(0);
    atRest(sampleLayer(last, 4000));
    expect(sampleLayer(l, 4000).opacity).toBe(0);
    atRest(sampleLayer(l, 5000));

    const both = text([anim("fadeIn", "in", { split: { by: "chars", stagger: 800, order: "forward" } }), anim("fadeOut", "out", { start: 1500, split: { by: "chars", stagger: 0, order: "forward" } })]);
    expect(sampleLayer({ animations: splitPlan(both)!.units[3] }, 6000).opacity).toBe(0);
  });
});

describe("stateMatrix2D", () => {
  const apply = (m: number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  it("is identity at rest", () => {
    expect(stateMatrix2D(REST_STATE, 200, 100, 1)).toEqual([1, 0, 0, 1, 0, 0].map((v) => expect.closeTo(v, 9)));
  });

  it("matches the DOMMatrix chain translate·rotate·scale around the centre", () => {
    const s: LayerState = { ...REST_STATE, x: 30, y: -10, rotate: 90, scale: 2 };
    const m = stateMatrix2D(s, 200, 100, 1);
    // The centre moves by (x, y) only.
    const [cx, cy] = apply(m, 100, 50);
    expect(cx).toBeCloseTo(130);
    expect(cy).toBeCloseTo(40);
    // A point 10px right of centre ends up 20px below it (rotate 90°, scale 2).
    const [px, py] = apply(m, 110, 50);
    expect(px).toBeCloseTo(130);
    expect(py).toBeCloseTo(60);
  });

  it("skews horizontally around the centre", () => {
    const m = stateMatrix2D({ ...REST_STATE, skewX: 45 }, 100, 100, 1);
    const [x, y] = apply(m, 50, 0); // top-centre shifts left by half the height
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
  });
});

describe("split text", () => {
  const layer = (text: string, split: VAnimation["split"], extra: Partial<VAnimation> = {}) =>
    ({
      id: "t1",
      type: "text",
      name: "t",
      tag: "h1",
      frame: { x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1 },
      paragraphs: [{ runs: [{ text }] }],
      style: {},
      animations: [anim("slideUp", "in", { split, ...extra })],
    }) as unknown as Parameters<typeof splitPlan>[0];

  it("tokenizes words and letters, keeping whitespace and emoji", () => {
    expect(splitTokens("Hi  there", "words")).toEqual([
      { text: "Hi", unit: true },
      { text: "  ", unit: false },
      { text: "there", unit: true },
    ]);
    expect(splitTokens("ab 🍓", "chars").filter((t) => t.unit).map((t) => t.text)).toEqual(["a", "b", "🍓"]);
    expect(countUnits(["New ", "season"], "chars")).toBe(9);
  });

  it("orders are permutations and random order is seeded", () => {
    for (const order of ["forward", "reverse", "center", "edges", "random"] as const) {
      const r = unitOrder(7, order, 42);
      expect(r).toHaveLength(7);
      expect(Math.min(...r)).toBe(0);
    }
    expect(unitOrder(10, "random", 1)).toEqual(unitOrder(10, "random", 1));
    expect(unitOrder(10, "random", 1)).not.toEqual(unitOrder(10, "random", 2));
    expect([...unitOrder(10, "random", 9)].sort((a, b) => a - b)).toEqual([...Array(10).keys()]);
  });

  it("staggers unit starts and leaves the layer box still", () => {
    const l = layer("Big sale", { by: "chars", stagger: 50, order: "forward" });
    const plan = splitPlan(l)!;
    expect(plan.count).toBe(7);
    expect(plan.units.map((u) => u[0].start)).toEqual([0, 50, 100, 150, 200, 250, 300]);
    expect(plan.units[0][0].split).toBeUndefined();
    atRest(sampleLayer(l, 0)); // the box itself does not move
    expect(sampleLayer({ animations: plan.units[3] }, 100).opacity).toBe(0); // not started yet
    expect(layerEndTime(l)).toBe(300 + 1000);
  });

  it("typewriter reveals letters instantly across the duration", () => {
    const l = layer("abcd", { by: "chars", stagger: 0, order: "forward", typewriter: true });
    const plan = splitPlan(l)!;
    expect(plan.units.map((u) => u[0].start)).toEqual([0, 250, 500, 750]);
    expect(sampleLayer({ animations: plan.units[1] }, 249).opacity).toBe(0);
    expect(sampleLayer({ animations: plan.units[1] }, 300).opacity).toBe(1);
    expect(layerEndTime(l)).toBe(1000);
  });

  it("non-text layers and unsplit animations have no plan", () => {
    expect(splitPlan({ ...layer("x", undefined) })).toBeNull();
    expect(splitPlan({ ...layer("x", { by: "words", stagger: 10, order: "forward" }), type: "shape" } as never)).toBeNull();
    expect(unitAnimations(anim("fadeIn", "in"), 3, "k")).toEqual([]);
  });
});

describe("canvas effects are deterministic", async () => {
  const { drawEffect } = await import("../../src/shared/effects");
  /** A 2D context that records every call and property write. */
  const recorder = () => {
    const log: string[] = [];
    const grad = { addColorStop: (o: number, c: string) => log.push(`stop ${o.toFixed(3)} ${c}`) };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k: string) => (k === "measureText" ? (s: string) => ({ width: s.length * 10 }) : k === "createRadialGradient" ? (...a: number[]) => (log.push(`rg ${a.map((v) => v.toFixed(2)).join(",")}`), grad) : (...a: unknown[]) => log.push(`${k}(${a.map((v) => (typeof v === "number" ? v.toFixed(3) : String(v))).join(",")})`)),
      set: (_t, k: string, v) => (log.push(`${k}=${typeof v === "number" ? v.toFixed(3) : typeof v === "object" ? "obj" : v}`), true),
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
  };
  const env = { color: (c: string) => c, images: new Map(), font: (f: string) => f };
  const fx = [
    { kind: "particles", preset: "confetti", density: 1, size: 1, speed: 1, wind: 0.2, colors: ["#ff0044", "#ffffff"], seed: 7 },
    { kind: "particles", preset: "snow", density: 0.5, size: 1, speed: 1, wind: 0, colors: ["#ffffff"], seed: 1 },
    { kind: "gradientFlow", colors: ["#101020", "#ff5500", "#2255ff"], speed: 1, scale: 1, seed: 3 },
    { kind: "marquee", items: ["Free shipping", "New drop"], separator: "•", speed: 80, direction: "left", style: { fontFamily: "Inter", fontSize: 32, fontWeight: 600, lineHeight: 1, letterSpacing: 0, color: "#111111", align: "left", verticalAlign: "top", transform: "uppercase", italic: false } },
  ] as const;

  for (const f of fx) {
    it(`${f.kind}${"preset" in f ? `/${f.preset}` : ""}: same t → same frame, other t → different frame`, () => {
      const layer = { id: "e", type: "effect", assetIds: [], fx: f } as never;
      const a = recorder();
      const b = recorder();
      const c = recorder();
      drawEffect(a.ctx, layer, 1234, 800, 450, 0.5, env);
      drawEffect(b.ctx, layer, 1234, 800, 450, 0.5, env);
      drawEffect(c.ctx, layer, 2234, 800, 450, 0.5, env);
      expect(a.log.length).toBeGreaterThan(3);
      expect(a.log).toEqual(b.log);
      expect(a.log).not.toEqual(c.log);
    });
  }
});

describe("global layers", async () => {
  const { createBlankDocument } = await import("@vastcr/engine/build");
  const { applyOperations } = await import("@vastcr/engine/ops");
  const { validateDocument } = await import("@vastcr/engine/schema");
  const { findLayer, referencedAssetIds, GLOBAL_SCENE_ID } = await import("@vastcr/engine/core").then(async (c) => ({ ...c, GLOBAL_SCENE_ID: (await import("@vastcr/engine/schema")).GLOBAL_SCENE_ID }));
  const logo = { id: "logo", name: "Logo", type: "image", assetId: "a1", fit: "contain", focalX: 0.5, focalY: 0.5, frame: { x: 40, y: 30, w: 120, h: 40, rotation: 0, opacity: 1 }, animations: [] } as never;

  it("addLayer to the global container creates it, and undo removes the layer", () => {
    const doc = createBlankDocument("slider", "G");
    doc.assets.a1 = { id: "a1", kind: "image", src: "https://example.com/l.png" } as never;
    const { doc: d, inverse } = applyOperations(doc, [{ op: "addLayer", sceneId: GLOBAL_SCENE_ID, layer: logo }]);
    expect(d.globals?.layers.map((l) => l.id)).toEqual(["logo"]);
    expect(findLayer(d, "logo")?.scene.id).toBe(GLOBAL_SCENE_ID);
    expect(referencedAssetIds(d).has("a1")).toBe(true);
    expect(validateDocument(d).ok).toBe(true);
    const back = applyOperations(d, inverse).doc;
    expect(back.globals?.layers ?? []).toEqual([]);
  });

  it("layers move between a scene and the global container", () => {
    const doc = createBlankDocument("slider", "G");
    doc.assets.a1 = { id: "a1", kind: "image", src: "https://example.com/l.png" } as never;
    const s0 = doc.scenes[0].id;
    let d = applyOperations(doc, [{ op: "addLayer", sceneId: s0, layer: logo }]).doc;
    d = applyOperations(d, [{ op: "moveLayerToScene", layerId: "logo", sceneId: GLOBAL_SCENE_ID }]).doc;
    expect(d.scenes[0].layers).toHaveLength(0);
    expect(d.globals?.layers[0].id).toBe("logo");
  });

  it("duplicate ids between a scene and globals are rejected", () => {
    const doc = createBlankDocument("slider", "G");
    doc.assets.a1 = { id: "a1", kind: "image", src: "https://example.com/l.png" } as never;
    const d = applyOperations(doc, [{ op: "addLayer", sceneId: GLOBAL_SCENE_ID, layer: logo }]).doc;
    d.scenes[0].layers.push(structuredClone(d.globals!.layers[0]));
    expect(validateDocument(d).ok).toBe(false);
  });
});
