import { describe, expect, it } from "vitest";
import { createBlankPage, createBlankDocument, SECTION_PRESETS, flow, tokensFromBrand } from "@vastcr/engine/build";
import { validateDocument, documentJsonSchema, type VDocument, type VFlowBox, type VFlowNode } from "@vastcr/engine/schema";
import { applyOperations, OpError, type VOperation } from "@vastcr/engine/ops";
import { findNode, resolveNodeStyle, tokenCss, referencedAssetIds, walkDocNodes } from "@vastcr/engine/core";
import { analyzeDocument } from "@vastcr/engine/analyze";

const { section, container, stack, grid, text, button, image } = flow;

function page(): VDocument {
  const doc = createBlankPage("Launch", null, "p_page");
  doc.scenes = [
    section("Hero", [container([stack([text("h1", "Hello", { id: "h1" }), button("Buy", "/shop", { id: "cta" })], { id: "st" })], { id: "ct" })], { id: "s_hero" }),
    section("More", [container([], { id: "ct2" })], { id: "s_more" }),
  ];
  return doc;
}

/** Applies, then applies the inverse, and expects the original back. */
function roundTrip(doc: VDocument, ops: VOperation[]) {
  const { doc: after, inverse } = applyOperations(doc, ops);
  const { doc: back } = applyOperations(after, inverse);
  expect(back).toEqual(doc);
  return after;
}

describe("flow schema", () => {
  it("blank page and every section preset validate", () => {
    const doc = createBlankPage("x");
    doc.scenes = SECTION_PRESETS.map((p) => p.build());
    const res = validateDocument(doc);
    expect(res.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(res.ok).toBe(true);
  });
  it("keeps canvas documents valid and unchanged (layout optional)", () => {
    const doc = createBlankDocument("slider", "s");
    const res = validateDocument(doc);
    expect(res.ok && res.doc.scenes[0].layout).toBeUndefined();
  });
  it("mixes canvas and flow sections in one page", () => {
    const doc = page();
    doc.scenes.splice(1, 0, createBlankDocument("landing", "c").scenes[0]);
    expect(validateDocument(doc).ok).toBe(true);
  });
  it("rejects bad token references and script URLs", () => {
    const bad = page();
    (bad.scenes[0].flow!.style as Record<string, unknown>).paddingTop = "var(--vx-color-primary)";
    expect(validateDocument(bad).ok).toBe(false);
    const bad2 = page();
    (findNode(bad2, "cta")!.node as { href: string }).href = "javascript:alert(1)";
    expect(validateDocument(bad2).ok).toBe(false);
  });
  it("flags duplicate ids across nodes and layers, and layers on flow sections", () => {
    const d = page();
    (findNode(d, "cta")!.node as { id: string }).id = "h1";
    expect(validateDocument(d).issues.some((i) => i.message.includes('Duplicate id "h1"'))).toBe(true);
    const d2 = page();
    d2.scenes[0].layers = createBlankDocument("landing", "x").scenes[0].layers.concat([{ id: "L", name: "x", type: "shape", shape: "rect", frame: { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 }, fill: { type: "none" }, animations: [] }]);
    expect(validateDocument(d2).ok).toBe(false);
  });
  it("rejects all-digit token keys (PHP would decode them as a list)", () => {
    const d = page();
    d.tokens = { space: { "0": 0, "1": 4 } };
    expect(validateDocument(d).ok).toBe(false);
  });
  it("JSON schema includes flow and tokens for the PHP validator", () => {
    const s = JSON.stringify(documentJsonSchema());
    expect(s).toContain('"flow"');
    expect(s).toContain("add-to-cart");
    expect(s).not.toContain("prefixItems");
  });
  it("collects assets used by flow nodes", () => {
    const d = page();
    const { doc } = applyOperations(d, [{ op: "insertNode", sceneId: "s_more", parentId: "ct2", node: image("a_hero", "Model") }]);
    expect(referencedAssetIds(doc).has("a_hero")).toBe(true);
    expect(validateDocument(doc).issues.some((i) => i.message.includes("Missing asset"))).toBe(true);
  });
});

describe("flow operations", () => {
  it("insert / update / remove round-trip", () => {
    const after = roundTrip(page(), [
      { op: "insertNode", sceneId: "s_hero", parentId: "st", index: 1, node: text("p", "Sub", { id: "sub" }) },
      { op: "updateNode", nodeId: "h1", patch: { paragraphs: [{ runs: [{ text: "Hi" }] }], style: { fontSize: 72 } } },
      { op: "removeNode", nodeId: "cta" },
    ]);
    const st = findNode(after, "st")!.node as VFlowBox;
    expect(st.children.map((c) => c.id)).toEqual(["h1", "sub"]);
    expect(findNode(after, "h1")!.node.style?.fontSize).toBe(72);
  });
  it("responsive style edits land in overrides and cascade wide → narrow", () => {
    const doc = page();
    const after = roundTrip(doc, [
      { op: "updateNodeStyle", targetId: "h1", style: { fontSize: 64, color: "#222222" } },
      { op: "updateNodeStyle", targetId: "h1", artboardId: "tablet", style: { fontSize: 48 } },
      { op: "updateNodeStyle", targetId: "h1", artboardId: "mobile", style: { color: "#000000" } },
    ]);
    const node = findNode(after, "h1")!.node;
    expect(node.style).toMatchObject({ fontSize: 64, color: "#222222" });
    expect(node.overrides?.tablet).toEqual({ fontSize: 48 });
    expect(resolveNodeStyle(node, after.artboards, "desktop")).toMatchObject({ fontSize: 64, color: "#222222" });
    expect(resolveNodeStyle(node, after.artboards, "tablet")).toMatchObject({ fontSize: 48, color: "#222222" });
    expect(resolveNodeStyle(node, after.artboards, "mobile")).toMatchObject({ fontSize: 48, color: "#000000" });
    // Reset the tablet override: null removes the key and the empty override.
    const { doc: reset } = applyOperations(after, [{ op: "updateNodeStyle", targetId: "h1", artboardId: "tablet", style: { fontSize: null } }]);
    expect(findNode(reset, "h1")!.node.overrides?.tablet).toBeUndefined();
  });
  it("styles sections by scene id", () => {
    const after = roundTrip(page(), [{ op: "updateNodeStyle", targetId: "s_hero", artboardId: "mobile", style: { paddingTop: 24 } }]);
    expect(after.scenes[0].flow!.overrides?.mobile).toEqual({ paddingTop: 24 });
  });
  it("moves nodes across boxes and sections, and back on undo", () => {
    const after = roundTrip(page(), [{ op: "moveNode", nodeId: "cta", sceneId: "s_more", parentId: "ct2", index: 0 }]);
    expect(findNode(after, "cta")!.scene.id).toBe("s_more");
    expect(() => applyOperations(page(), [{ op: "moveNode", nodeId: "ct", parentId: "st" }])).toThrow(/inside itself/);
  });
  it("duplicates with fresh descendant ids", () => {
    const after = roundTrip(page(), [{ op: "duplicateNode", nodeId: "ct", newId: "ct_copy" }]);
    const ids = [...walkDocNodes(after)].map((h) => h.node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("ct_copy");
  });
  it("wraps adjacent siblings and unwraps them", () => {
    const after = roundTrip(page(), [{ op: "wrapNodes", nodeIds: ["h1", "cta"], wrapper: grid([], 2, { id: "g" }) }]);
    expect((findNode(after, "g")!.node as { children: VFlowNode[] }).children.map((c) => c.id)).toEqual(["h1", "cta"]);
    const unwrapped = roundTrip(after, [{ op: "unwrapNode", nodeId: "g" }]);
    expect((findNode(unwrapped, "st")!.node as { children: VFlowNode[] }).children.map((c) => c.id)).toEqual(["h1", "cta"]);
  });
  it("rejects invalid structure edits", () => {
    const doc = page();
    const fail = (op: VOperation, re: RegExp) => {
      expect(() => applyOperations(doc, [op])).toThrow(OpError);
      expect(() => applyOperations(doc, [op])).toThrow(re);
    };
    fail({ op: "insertNode", sceneId: "s_hero", parentId: "h1", node: text("p", "x") }, /not a container/);
    fail({ op: "insertNode", sceneId: "s_hero", node: text("p", "x", { id: "cta" }) }, /already exists/);
    fail({ op: "updateNode", nodeId: "st", patch: { children: [] } }, /node operations/);
    fail({ op: "updateScene", sceneId: "s_hero", patch: { flow: { children: [] } } }, /node operations/);
    let deep: VFlowNode = text("p", "leaf");
    for (let k = 0; k < 8; k++) deep = stack([deep]);
    fail({ op: "insertNode", sceneId: "s_more", node: deep }, /nesting/);
  });
  it("tokens set and undo; duplicateScene re-ids nodes", () => {
    const doc = page();
    const after = roundTrip(doc, [
      { op: "setTokens", tokens: tokensFromBrand({ colors: { primary: "#ff3300" }, fonts: { heading: "Fraunces", body: "Inter" } }) },
      { op: "duplicateScene", sceneId: "s_hero", newId: "s_hero2" },
    ]);
    expect(after.tokens?.color?.primary).toBe("#ff3300");
    expect(validateDocument(after).ok).toBe(true);
  });
  it("converts an empty canvas scene to a flow section", () => {
    const doc = createBlankDocument("landing", "c");
    const { doc: after } = applyOperations(doc, [{ op: "updateScene", sceneId: doc.scenes[0].id, patch: { layout: "flow" } }]);
    expect(after.scenes[0].flow).toEqual({ tag: "section", children: [] });
    expect(validateDocument(after).ok).toBe(true);
  });
});

describe("tokens", () => {
  it("emits stable CSS custom properties", () => {
    const css = tokenCss({ color: { primary: "#111111", accent: "#c8a27a" }, space: { sm: 16 }, font: { heading: "Fraunces" }, shadow: { sm: { x: 0, y: 1, blur: 2, spread: 0, color: "#0000001a" } } });
    expect(css).toBe("--vx-color-accent:#c8a27a;--vx-color-primary:#111111;--vx-font-heading:Fraunces;--vx-space-sm:16px;--vx-shadow-sm:0px 1px 2px 0px #0000001a");
  });
});

describe("flow analyzer", () => {
  it("reports missing H1, dead CTAs, missing alt and low contrast through tokens", () => {
    const doc = createBlankPage("x");
    doc.assets.a1 = { id: "a1", kind: "image", src: "https://x.test/a.jpg" };
    doc.scenes = [
      section("Hero", [
        container([
          text("h2", "Title", { id: "t" }),
          text("p", "Faint", { id: "faint", style: { color: "var(--vx-color-border)" } }),
          button("Go", "#", { id: "b" }),
          image("a1", "", { id: "img" }),
        ]),
      ]),
    ];
    const r = analyzeDocument(doc, { now: Date.parse("2026-12-02T00:00:00Z") });
    const msg = r.findings.map((f) => f.message).join("\n");
    expect(msg).toMatch(/no H1/);
    expect(msg).toMatch(/doesn't link anywhere/);
    expect(msg).toMatch(/alternative text/);
    expect(r.findings.some((f) => f.category === "contrast" && f.nodeId === "faint")).toBe(true);
    expect(r.stats.nodes).toBe(5);
  });
  it("section presets are clean", () => {
    const doc = createBlankPage("x");
    doc.scenes = SECTION_PRESETS.map((p) => p.build({ cta: { label: "Shop", href: "/shop" } }));
    const r = analyzeDocument(doc);
    const serious = r.findings.filter((f) => f.severity !== "info" && f.category !== "content");
    expect(serious).toEqual([]);
  });
});
