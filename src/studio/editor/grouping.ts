import { __ } from "@wordpress/i18n";
import { baseArtboard, findLayer, newId, resolveFrame, type VDocument, type VFrame, type VLayer } from "@vastcr/engine/core";
import type { VOperation } from "@vastcr/engine/ops";

/**
 * Group / ungroup as plain operations (delete + add), so undo, autosave and Cloud all
 * see ordinary ops. Children of a group are positioned relative to the group's box, on
 * every artboard: frames and per-artboard overrides are converted both ways.
 */

type Box = { x: number; y: number; w: number; h: number };
const bbox = (frames: VFrame[]): Box => {
  const x = Math.min(...frames.map((f) => f.x));
  const y = Math.min(...frames.map((f) => f.y));
  return { x, y, w: Math.max(...frames.map((f) => f.x + f.w)) - x, h: Math.max(...frames.map((f) => f.y + f.h)) - y };
};
const r = (n: number) => Math.round(n * 100) / 100;

export function groupOps(doc: VDocument, ids: string[]): { ops: VOperation[]; groupId: string } | { error: string } {
  const hits = ids.map((id) => findLayer(doc, id)).filter((h): h is NonNullable<typeof h> => !!h);
  if (hits.length < 2) return { error: __("Select two or more layers to group.", "vastcr") };
  const siblings = hits[0].siblings;
  if (hits.some((h) => h.siblings !== siblings)) return { error: __("Layers in different groups or scenes can’t be grouped together.", "vastcr") };
  if (hits.some((h) => h.layer.locked)) return { error: __("Unlock the layers first.", "vastcr") };
  hits.sort((a, b) => a.index - b.index); // keep their stacking order
  const base = baseArtboard(doc);
  const g = bbox(hits.map((h) => resolveFrame(h.layer, base, base)));
  const overrides: NonNullable<VLayer["overrides"]> = {};
  const childOverride = new Map<string, NonNullable<VLayer["overrides"]>>();
  for (const ab of doc.artboards.slice(1)) {
    if (!hits.some((h) => h.layer.overrides?.[ab.id])) continue; // all scaled: relative frames scale too
    const gb = bbox(hits.map((h) => resolveFrame(h.layer, base, ab)));
    overrides[ab.id] = { x: r(gb.x), y: r(gb.y), w: r(gb.w), h: r(gb.h) };
    for (const h of hits) {
      const f = resolveFrame(h.layer, base, ab);
      const o = { ...(h.layer.overrides?.[ab.id] ?? {}), x: r(f.x - gb.x), y: r(f.y - gb.y), w: r(f.w), h: r(f.h) };
      childOverride.set(h.layer.id, { ...(childOverride.get(h.layer.id) ?? {}), [ab.id]: o });
    }
  }
  const children = hits.map((h) => {
    const c = structuredClone(h.layer) as VLayer;
    c.frame = { ...c.frame, x: r(c.frame.x - g.x), y: r(c.frame.y - g.y) };
    // Artboards where the group has no override: the child's own overrides (if any) are relative too.
    if (c.overrides) for (const [ab, o] of Object.entries(c.overrides)) if (!overrides[ab] && o.x !== undefined) c.overrides[ab] = { ...o, x: r((o.x ?? 0) - g.x * (doc.artboards.find((a) => a.id === ab)!.width / base.width)), y: r((o.y ?? 0) - g.y * (doc.artboards.find((a) => a.id === ab)!.width / base.width)) };
    const co = childOverride.get(c.id);
    if (co) c.overrides = { ...(c.overrides ?? {}), ...co };
    return c;
  });
  const groupId = newId("g");
  const group = {
    id: groupId,
    name: __("Group", "vastcr"),
    type: "group",
    frame: { x: r(g.x), y: r(g.y), w: r(g.w), h: r(g.h), rotation: 0, opacity: 1 },
    ...(Object.keys(overrides).length ? { overrides } : {}),
    animations: [],
    children,
  } as VLayer;
  const scene = hits[0].scene;
  const parentId = hits[0].parent?.id;
  const index = hits[0].index;
  return {
    groupId,
    ops: [...hits.map((h) => ({ op: "deleteLayer" as const, layerId: h.layer.id })), { op: "addLayer", sceneId: scene.id, layer: group, index, ...(parentId ? { parentId } : {}) }],
  };
}

export function ungroupOps(doc: VDocument, groupId: string): { ops: VOperation[]; childIds: string[]; lostMotion: boolean } | { error: string } {
  const hit = findLayer(doc, groupId);
  if (!hit || hit.layer.type !== "group") return { error: __("Select a group to ungroup.", "vastcr") };
  const g = hit.layer;
  if (g.locked) return { error: __("Unlock the group first.", "vastcr") };
  const base = baseArtboard(doc);
  const children = g.children.map((c) => {
    const out = structuredClone(c) as VLayer;
    out.frame = { ...out.frame, x: r(out.frame.x + g.frame.x), y: r(out.frame.y + g.frame.y), rotation: out.frame.rotation, opacity: out.frame.opacity * g.frame.opacity };
    for (const ab of doc.artboards.slice(1)) {
      const o = out.overrides?.[ab.id];
      if (!o || o.x === undefined) continue;
      const gf = resolveFrame(g, base, ab);
      out.overrides![ab.id] = { ...o, x: r((o.x ?? 0) + gf.x), y: r((o.y ?? 0) + gf.y) };
    }
    return out;
  });
  const parentId = hit.parent?.id;
  return {
    childIds: children.map((c) => c.id),
    lostMotion: (g.animations?.length ?? 0) > 0,
    ops: [{ op: "deleteLayer", layerId: g.id }, ...children.map((c, i) => ({ op: "addLayer" as const, sceneId: hit.scene.id, layer: c, index: hit.index + i, ...(parentId ? { parentId } : {}) }))],
  };
}
