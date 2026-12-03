import { describe, expect, it } from "vitest";
import { createBlankDocument } from "@vastcr/engine/build";
import { applyOperations } from "@vastcr/engine/ops";
import { validateDocument } from "@vastcr/engine/schema";
import { baseArtboard, findLayer, resolveFrame, type VLayer } from "@vastcr/engine/core";
import { groupOps, ungroupOps } from "../../src/studio/editor/grouping";

const rect = (id: string, x: number, y: number, extra: Partial<VLayer> = {}) => ({ id, name: id, type: "shape", shape: "rect", fill: { type: "solid", color: "#000000" }, frame: { x, y, w: 100, h: 50, rotation: 0, opacity: 1 }, animations: [], ...extra }) as VLayer;

function setup() {
  const doc = createBlankDocument("landing", "G");
  const s = doc.scenes[0].id;
  return applyOperations(doc, [
    { op: "addLayer", sceneId: s, layer: rect("a", 100, 100) },
    { op: "addLayer", sceneId: s, layer: rect("b", 300, 200, { overrides: { [doc.artboards[1].id]: { x: 20, y: 400 } } } as never) },
    { op: "addLayer", sceneId: s, layer: rect("c", 600, 600) },
  ]).doc;
}

/** Where a layer ends up on an artboard, adding its group's offset. */
function absolute(doc: ReturnType<typeof setup>, id: string, abIndex: number) {
  const base = baseArtboard(doc);
  const ab = doc.artboards[abIndex];
  const hit = findLayer(doc, id)!;
  const f = resolveFrame(hit.layer, base, ab);
  if (!hit.parent) return { x: f.x, y: f.y };
  const g = resolveFrame(hit.parent, base, ab);
  return { x: g.x + f.x, y: g.y + f.y };
}

describe("group / ungroup", () => {
  it("keeps every layer where it was on every artboard, and round-trips", () => {
    const doc = setup();
    const before = ["a", "b"].flatMap((id) => doc.artboards.map((_, i) => absolute(doc, id, i)));
    const res = groupOps(doc, ["b", "a"]);
    if ("error" in res) throw new Error(res.error);
    const grouped = applyOperations(doc, res.ops).doc;
    expect(validateDocument(grouped).ok).toBe(true);
    const g = findLayer(grouped, res.groupId)!.layer;
    expect(g.type === "group" && g.children.map((c) => c.id)).toEqual(["a", "b"]);
    const during = ["a", "b"].flatMap((id) => grouped.artboards.map((_, i) => absolute(grouped, id, i)));
    during.forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x, 1);
      expect(p.y).toBeCloseTo(before[i].y, 1);
    });
    const un = ungroupOps(grouped, res.groupId);
    if ("error" in un) throw new Error(un.error);
    const back = applyOperations(grouped, un.ops).doc;
    const after = ["a", "b"].flatMap((id) => back.artboards.map((_, i) => absolute(back, id, i)));
    after.forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x, 1);
      expect(p.y).toBeCloseTo(before[i].y, 1);
    });
  });

  it("refuses single layers", () => {
    expect("error" in groupOps(setup(), ["a"])).toBe(true);
  });
});
