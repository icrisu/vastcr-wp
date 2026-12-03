import type { VDocument, VLayer } from "../schema/document";
import type { VOperation } from "../ops/operations";
import { baseArtboard, resolveFrame, sceneHeight } from "../core/responsive";

/** Mobile/tablet type scale: big display type shrinks a lot, body copy barely. */
export function responsiveFontSize(baseSize: number, targetWidth: number): number {
  if (targetWidth > 900) return baseSize;
  const tablet = targetWidth > 600;
  if (baseSize <= 24) return Math.round(Math.max(15, baseSize * (tablet ? 0.95 : 0.9)) * 10) / 10;
  const k = tablet ? 0.55 : 0.32;
  return Math.round((24 + (baseSize - 24) * k) * 10) / 10;
}

function textLines(layer: Extract<VLayer, { type: "text" }>, width: number, fontPx: number): number {
  const charW = fontPx * (0.53 + Math.max(0, layer.style.letterSpacing));
  const perLine = Math.max(1, Math.floor((width - 2 * (layer.padding ?? 0)) / charW));
  return layer.paragraphs.reduce((n, p) => n + Math.max(1, Math.ceil(p.runs.map((r) => r.text).join("").length / perLine)), 0);
}

/**
 * Re-flows a scene for a narrow artboard: layers are stacked in reading order inside
 * side margins, text gets a responsive size, media keeps its aspect ratio, full-bleed
 * backgrounds stay full-bleed, and the scene height grows to fit. Returns operations
 * (undoable in Studio; the same builder backs the adapt_artboard MCP tool).
 */
export function adaptSceneToArtboard(doc: VDocument, sceneId: string, artboardId: string): VOperation[] {
  const base = baseArtboard(doc);
  const ab = doc.artboards.find((a) => a.id === artboardId);
  const scene = doc.scenes.find((s) => s.id === sceneId);
  if (!ab || !scene || ab.id === base.id) return [];
  const baseH = sceneHeight(scene, base);
  const W = ab.width;
  const margin = Math.round(W * (W <= 600 ? 0.07 : 0.08));
  const cw = W - 2 * margin;
  const ops: VOperation[] = [];
  const visible = scene.layers.filter((l) => !l.hidden);
  const coverArea = (l: VLayer) => (l.frame.w * l.frame.h) / (base.width * baseH);
  const isBackdrop = (l: VLayer) => (l.type === "image" || l.type === "video" || l.type === "shape" || l.type === "effect") && coverArea(l) > 0.6;

  // Decorative shapes (panels, rules) only make sense in the original composition.
  const decorative = visible.filter((l) => l.type === "shape" && !isBackdrop(l));
  for (const l of decorative) {
    const hidden = new Set(l.hiddenOn ?? []);
    hidden.add(ab.id);
    ops.push({ op: "updateLayer", layerId: l.id, patch: { hiddenOn: [...hidden] } });
  }
  const flow = visible.filter((l) => !isBackdrop(l) && l.type !== "hotspot" && !decorative.includes(l)).sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);
  let y = Math.round(W * 0.16);
  let prev: VLayer | null = null;

  const cols = W <= 600 ? 2 : 3;
  for (let idx = 0; idx < flow.length; idx++) {
    const l = flow[idx];
    // Runs of product cards become a grid.
    if (l.type === "product-card") {
      const run: VLayer[] = [];
      while (idx < flow.length && flow[idx].type === "product-card") run.push(flow[idx++]);
      idx--;
      const g = Math.round(W * 0.04);
      const cardW = Math.floor((cw - g * (cols - 1)) / cols);
      const ratio = l.frame.h / Math.max(1, l.frame.w);
      const cardH = Math.round(cardW * Math.min(ratio, 1.6));
      y += prev ? Math.round(W * 0.08) : 0;
      run.forEach((card, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const fontSize = responsiveFontSize((card as { style?: { fontSize?: number } }).style?.fontSize ?? 16, W);
        ops.push({ op: "updateLayer", layerId: card.id, artboardId: ab.id, patch: { frame: { x: margin + c * (cardW + g), y: y + r * (cardH + g), w: cardW, h: cardH, rotation: 0 }, style: { fontSize: Math.max(13, fontSize - 2) } } });
      });
      y += Math.ceil(run.length / cols) * (cardH + g) - g;
      prev = run[run.length - 1];
      continue;
    }
    const gap = !prev ? 0 : prev.type === "text" && l.type === "text" ? Math.round(W * 0.05) : Math.round(W * 0.08);
    y += gap;
    const centered = Math.abs(l.frame.x + l.frame.w / 2 - base.width / 2) < base.width * 0.06;
    if (l.type === "text") {
      const fontSize = responsiveFontSize(l.style.fontSize, W);
      const lines = textLines(l, cw, fontSize);
      const h = Math.ceil(lines * fontSize * l.style.lineHeight + 2 * (l.padding ?? 0) + fontSize * 0.15);
      ops.push({ op: "updateLayer", layerId: l.id, artboardId: ab.id, patch: { frame: { x: margin, y, w: cw, h, rotation: 0 }, style: { fontSize } } });
      y += h;
    } else if (l.type === "button") {
      const fontSize = responsiveFontSize(l.style?.fontSize ?? 18, W);
      const h = Math.round(Math.max(48, fontSize * 3));
      const w = Math.min(cw, Math.round(Math.max(l.frame.w * (W / base.width) * 1.6, fontSize * l.label.length * 0.62 + 2 * fontSize * 1.6)));
      ops.push({ op: "updateLayer", layerId: l.id, artboardId: ab.id, patch: { frame: { x: centered ? Math.round((W - w) / 2) : margin, y, w, h, rotation: 0 }, style: { fontSize } } });
      y += h;
    } else if (l.type === "effect" && (l.fx.kind === "marquee" || l.fx.kind === "filmstrip")) {
      // Edge-to-edge strips stay edge to edge and keep a readable height.
      const h = Math.round(l.frame.h * Math.max(0.45, (W / base.width) * 1.8));
      ops.push({ op: "updateLayer", layerId: l.id, artboardId: ab.id, patch: { frame: { x: 0, y, w: W, h, rotation: 0 } } });
      y += h;
    } else {
      const ratio = l.frame.w / Math.max(1, l.frame.h);
      // A group keeps its own proportions; a small group (a drawn product, a badge) is not blown up to full width.
      const w = l.type === "group" ? Math.min(cw, Math.round(Math.max(l.frame.w * (W / base.width) * 1.6, cw * 0.55))) : cw;
      const h = Math.round(w / ratio);
      const x = l.type === "group" && centered ? Math.round((W - w) / 2) : margin;
      ops.push({ op: "updateLayer", layerId: l.id, artboardId: ab.id, patch: { frame: { x, y, w, h, rotation: 0 } } });
      if (l.type === "group") scaleChildren(l, w / l.frame.w, ab.id, ops);
      y += h;
    }
    prev = l;
  }
  const height = Math.max(ab.height, y + Math.round(W * 0.16));

  for (const l of visible.filter(isBackdrop)) {
    const f = resolveFrame(l, base, base);
    // Full-bleed stays full-bleed across the new height.
    const fullBleed = f.x <= 1 && f.y <= 1 && f.w >= base.width - 1;
    if (fullBleed) ops.push({ op: "updateLayer", layerId: l.id, artboardId: ab.id, patch: { frame: { x: 0, y: 0, w: W, h: height, rotation: 0 } } });
  }
  // Hotspots follow the image they sit on (keep their relative position on it).
  for (const h of visible.filter((l) => l.type === "hotspot")) {
    const host = visible.find((l) => (l.type === "image" || l.type === "video") && h.frame.x >= l.frame.x && h.frame.x <= l.frame.x + l.frame.w && h.frame.y >= l.frame.y && h.frame.y <= l.frame.y + l.frame.h);
    const hostOp = host && (ops.find((o) => o.op === "updateLayer" && o.layerId === host.id) as Extract<VOperation, { op: "updateLayer" }> | undefined);
    if (host && hostOp) {
      const nf = (hostOp.patch.frame ?? {}) as { x: number; y: number; w: number; h: number };
      const rx = (h.frame.x - host.frame.x) / host.frame.w;
      const ry = (h.frame.y - host.frame.y) / host.frame.h;
      ops.push({ op: "updateLayer", layerId: h.id, artboardId: ab.id, patch: { frame: { x: Math.round(nf.x + rx * nf.w), y: Math.round(nf.y + ry * nf.h), w: 26, h: 26 } } });
    }
  }
  ops.push({ op: "updateScene", sceneId: scene.id, patch: { heights: { [ab.id]: height } } });
  return ops;
}

/**
 * Children of a group are positioned in the group's box in base units; when the group is
 * resized on an artboard, give every child (and its text) the same scale so the block
 * looks like a smaller copy of itself.
 */
function scaleChildren(g: Extract<VLayer, { type: "group" }>, s: number, abId: string, ops: VOperation[]) {
  for (const c of g.children) {
    const r = (n: number) => Math.round(n * s * 10) / 10;
    const patch: Record<string, unknown> = { frame: { x: r(c.frame.x), y: r(c.frame.y), w: r(c.frame.w), h: r(c.frame.h) } };
    const size = c.type === "text" ? c.style.fontSize : c.type === "button" || c.type === "product-card" ? (c.style?.fontSize ?? 16) : null;
    if (size !== null) patch.style = { fontSize: Math.max(10, Math.round(size * s * 10) / 10) };
    ops.push({ op: "updateLayer", layerId: c.id, artboardId: abId, patch });
    if (c.type === "group") scaleChildren(c, s, abId, ops);
  }
}
