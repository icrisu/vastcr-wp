import type { VDocument, VLayer } from "../schema/document";
import type { VOperation } from "../ops/operations";
import { baseArtboard, resolveFrame, resolveFontSize } from "../core/responsive";
import { contrastRatio, type Finding } from "./index";
import { findLayer } from "../core/tree";

/**
 * Deterministic fixes for analyzer findings. Creative changes (copy, composition,
 * motion style) are left to the agent; this repairs objective problems.
 */
export function autoFixOperations(doc: VDocument, findings: Finding[]): { ops: VOperation[]; fixed: string[] } {
  const ops: VOperation[] = [];
  const fixed: string[] = [];
  const base = baseArtboard(doc);
  const touched = new Set<string>();

  for (const f of findings) {
    const hit = f.layerId ? findLayer(doc, f.layerId) : null;
    const layer = hit?.layer as VLayer | undefined;
    if (f.category === "contrast" && f.severity !== "info" && layer?.type === "text" && !touched.has(`c${layer.id}`)) {
      const bg = hit!.scene.background.type === "solid" ? hit!.scene.background.color : null;
      if (bg) {
        const dark = "#111111";
        const light = "#f7f5f2";
        const best = (contrastRatio(dark, bg) ?? 0) >= (contrastRatio(light, bg) ?? 0) ? dark : light;
        ops.push({ op: "updateLayer", layerId: layer.id, patch: { style: { color: best } } });
        touched.add(`c${layer.id}`);
        fixed.push(`${f.id}: text colour of “${layer.name}” → ${best}`);
      }
    }
    if (f.category === "typography" && f.message.includes("overflows") && layer?.type === "text" && f.artboardId && !touched.has(`o${layer.id}${f.artboardId}`)) {
      const ab = doc.artboards.find((a) => a.id === f.artboardId)!;
      const fr = resolveFrame(layer, base, ab);
      const m = /needs ~(\d+)px/.exec(f.message);
      const needed = m ? Number(m[1]) : fr.h * 1.3;
      ops.push({ op: "updateLayer", layerId: layer.id, artboardId: ab.id === base.id ? undefined : ab.id, patch: { frame: { h: Math.ceil(needed * 1.08) } } });
      touched.add(`o${layer.id}${f.artboardId}`);
      fixed.push(`${f.id}: grew “${layer.name}” on ${ab.name}`);
    }
    if (f.category === "responsive" && f.message.includes("only") && layer?.type === "text" && f.artboardId) {
      const ab = doc.artboards.find((a) => a.id === f.artboardId)!;
      const size = resolveFontSize(layer, layer.style.fontSize, base, ab);
      if (size < 14) {
        ops.push({ op: "updateLayer", layerId: layer.id, artboardId: ab.id, patch: { style: { fontSize: 15 } } });
        fixed.push(`${f.id}: “${layer.name}” set to 15px on ${ab.name}`);
      }
    }
    if (f.category === "layout" && f.message.includes("almost left-aligned") && layer && f.fix) {
      const m = /x=(-?\d+)/.exec(f.fix);
      if (m && !touched.has(`a${layer.id}`)) {
        ops.push({ op: "updateLayer", layerId: layer.id, patch: { frame: { x: Number(m[1]) } } });
        touched.add(`a${layer.id}`);
        fixed.push(`${f.id}: aligned “${layer.name}”`);
      }
    }
    if (f.category === "motion" && f.message.includes("ends after the scene") && hit && !touched.has(`m${hit.scene.id}`)) {
      const end = Math.max(...(hit.scene.layers.flatMap((l) => (l.animations ?? []).filter((a) => a.kind !== "loop").map((a) => a.start + a.duration)) as number[]), hit.scene.duration);
      ops.push({ op: "updateScene", sceneId: hit.scene.id, patch: { duration: Math.ceil((end + 400) / 100) * 100 } });
      touched.add(`m${hit.scene.id}`);
      fixed.push(`${f.id}: extended “${hit.scene.name}” to fit its animations`);
    }
    if (f.category === "accessibility" && layer?.type === "image" && !touched.has(`i${layer.id}`)) {
      ops.push({ op: "updateLayer", layerId: layer.id, patch: { alt: layer.name.slice(0, 300) } });
      touched.add(`i${layer.id}`);
      fixed.push(`${f.id}: alt text from layer name for “${layer.name}” (review it)`);
    }
  }
  return { ops, fixed };
}
