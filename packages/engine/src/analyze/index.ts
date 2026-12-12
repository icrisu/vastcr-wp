import { __, _n, sprintf } from "../i18n";
import type { VArtboard, VDocument, VFill, VLayer, VScene } from "../schema/document";
import { baseArtboard, isHiddenOn, resolveFontSize, resolveFrame, sceneHeight } from "../core/responsive";
import { walkLayers, referencedAssetIds } from "../core/tree";

/**
 * Design-quality analysis shared by Studio (AI panel) and VASTCR Cloud
 * (analyze_project). Heuristic and deterministic: every finding names the layer and
 * artboard so an agent can fix it with precise operations.
 */
export { autoFixOperations } from "./fix";
import { analyzeFlow } from "./flow";

export type Finding = {
  id: string;
  severity: "error" | "warning" | "info";
  category: "contrast" | "typography" | "layout" | "responsive" | "motion" | "accessibility" | "assets" | "content";
  message: string;
  sceneId?: string;
  layerId?: string;
  /** Flow node (page sections). */
  nodeId?: string;
  artboardId?: string;
  /** Suggested fix in plain words (agents translate it into operations). */
  fix?: string;
};

export type Report = { score: number; findings: Finding[]; stats: { scenes: number; layers: number; nodes?: number; fonts: string[]; durationMs: number } };

// ── colour helpers ──
function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrastRatio(a: string, b: string): number | null {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  if (!x || !y) return null;
  const l1 = luminance(x);
  const l2 = luminance(y);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function solidColor(fill: VFill | undefined): string | null {
  if (!fill) return null;
  if (fill.type === "solid") return fill.color;
  if (fill.type === "gradient") return fill.stops[Math.floor(fill.stops.length / 2)].color;
  if ((fill.type === "image" || fill.type === "video") && fill.overlay && /^#[0-9a-f]{8}$/i.test(fill.overlay)) return fill.overlay.slice(0, 7);
  return null;
}

/** Background colour behind a point: topmost solid shape/text-background under it, else the scene. */
function backdropAt(scene: VScene, layers: VLayer[], index: number, cx: number, cy: number, base: VArtboard, ab: VArtboard): { color: string | null; overImage: boolean } {
  for (let i = index - 1; i >= 0; i--) {
    const l = layers[i];
    if (isHiddenOn(l, ab.id)) continue;
    const f = resolveFrame(l, base, ab);
    if (cx < f.x || cx > f.x + f.w || cy < f.y || cy > f.y + f.h) continue;
    if (l.type === "shape") {
      const c = solidColor(l.fill);
      if (c) return { color: c, overImage: false };
    }
    if (l.type === "text" && l.background) {
      const c = solidColor(l.background);
      if (c) return { color: c, overImage: false };
    }
    if (l.type === "image" || l.type === "video" || l.type === "gallery") return { color: null, overImage: true };
  }
  const c = solidColor(scene.background);
  return { color: c, overImage: scene.background.type === "image" || scene.background.type === "video" };
}

/** Rough text block height estimate (average glyph width ≈ 0.52em). */
function estimateTextHeight(layer: Extract<VLayer, { type: "text" }>, width: number, fontPx: number): number {
  const charW = fontPx * (0.52 + Math.max(0, layer.style.letterSpacing));
  const perLine = Math.max(1, Math.floor((width - 2 * (layer.padding ?? 0)) / charW));
  let lines = 0;
  for (const p of layer.paragraphs) {
    const text = p.runs.map((r) => r.text).join("");
    lines += Math.max(1, Math.ceil(text.length / perLine));
  }
  return lines * fontPx * layer.style.lineHeight + 2 * (layer.padding ?? 0);
}

export function analyzeDocument(doc: VDocument, opts: { now?: number } = {}): Report {
  const findings: Finding[] = [];
  const base = baseArtboard(doc);
  const fonts = new Set<string>();
  let layerCount = 0;
  let n = 0;
  const add = (f: Omit<Finding, "id">) => findings.push({ id: `f${++n}`, ...f });

  const flow = analyzeFlow(doc, add, opts.now);

  for (const scene of doc.scenes) {
    const top = scene.layers;
    for (const ab of doc.artboards) {
      const H = sceneHeight(scene, ab);
      top.forEach((layer, index) => {
        if (isHiddenOn(layer, ab.id)) return;
        const f = resolveFrame(layer, base, ab);
        const isBase = ab.id === base.id;
        // Off-canvas
        if (f.x + f.w < 0 || f.y + f.h < 0 || f.x > ab.width || f.y > H) {
          add({ severity: "warning", category: "layout", message: sprintf(__("“%1$s” is completely outside the %2$s artboard.", "vastcr"), layer.name, ab.name), sceneId: scene.id, layerId: layer.id, artboardId: ab.id, fix: __("Move it inside the artboard or hide it on this artboard.", "vastcr") });
        } else if (layer.type === "text" && (f.x < 0 || f.x + f.w > ab.width + 1)) {
          add({ severity: "warning", category: "responsive", message: sprintf(__("Text “%1$s” is cut off at the edge of the %2$s artboard.", "vastcr"), layer.name, ab.name), sceneId: scene.id, layerId: layer.id, artboardId: ab.id, fix: __("Reduce its width or font size on this artboard.", "vastcr") });
        }
        if (layer.type === "text") {
          if (isBase) fonts.add(layer.style.fontFamily);
          const fontPx = resolveFontSize(layer, layer.style.fontSize, base, ab);
          const visualPx = fontPx;
          if (ab.width <= 600 && visualPx < 13) {
            add({ severity: "warning", category: "responsive", message: sprintf(__("Text “%1$s” is only %2$spx on %3$s.", "vastcr"), layer.name, visualPx.toFixed(1), ab.name), sceneId: scene.id, layerId: layer.id, artboardId: ab.id, fix: __("Give it a mobile-specific frame (wider) or larger type for this artboard.", "vastcr") });
          }
          const est = estimateTextHeight(layer, f.w, fontPx);
          if (est > f.h * 1.15) {
            add({ severity: "warning", category: "typography", message: sprintf(__("Text in “%1$s” probably overflows its box on %2$s (needs ~%3$spx, has %4$spx).", "vastcr"), layer.name, ab.name, Math.round(est), Math.round(f.h)), sceneId: scene.id, layerId: layer.id, artboardId: ab.id, fix: __("Increase the box height or reduce the font size or copy.", "vastcr") });
          }
          if (isBase) {
            const bd = backdropAt(scene, top, index, f.x + f.w / 2, f.y + f.h / 2, base, ab);
            const ratio = bd.color ? contrastRatio(layer.style.color, bd.color) : null;
            const large = layer.style.fontSize >= 24 || (layer.style.fontSize >= 19 && layer.style.fontWeight >= 700);
            if (ratio !== null && ratio < (large ? 3 : 4.5)) {
              add({ severity: ratio < 2 ? "error" : "warning", category: "contrast", message: sprintf(__("Low contrast (%1$s:1) for “%2$s” against its background.", "vastcr"), ratio.toFixed(2), layer.name), sceneId: scene.id, layerId: layer.id, fix: sprintf(__("Use a colour with at least %s:1 contrast, or add an overlay behind it.", "vastcr"), large ? "3" : "4.5") });
            } else if (bd.overImage && !layer.background && !layer.shadow) {
              add({ severity: "info", category: "contrast", message: sprintf(__("“%s” sits directly on an image; check legibility on every crop.", "vastcr"), layer.name), sceneId: scene.id, layerId: layer.id, fix: __("Add a subtle overlay to the image or a text shadow.", "vastcr") });
            }
            const empty = layer.paragraphs.every((p) => p.runs.every((r) => !r.text.trim()));
            if (empty) add({ severity: "warning", category: "content", message: sprintf(__("Text layer “%s” is empty.", "vastcr"), layer.name), sceneId: scene.id, layerId: layer.id, fix: __("Delete it or add copy.", "vastcr") });
          }
        }
        if (isBase && layer.type === "image" && !layer.a11y?.decorative && !(layer.alt || doc.assets[layer.assetId]?.alt)) {
          add({ severity: "warning", category: "accessibility", message: sprintf(__("Image “%s” has no alternative text.", "vastcr"), layer.name), sceneId: scene.id, layerId: layer.id, fix: __("Describe the image, or mark it decorative.", "vastcr") });
        }
        if (isBase) {
          for (const a of layer.animations ?? []) {
            if (a.kind !== "loop" && a.start + a.duration > scene.duration) {
              add({ severity: "warning", category: "motion", message: sprintf(__("An animation on “%1$s” ends after the scene (%2$s ms > %3$s ms).", "vastcr"), layer.name, a.start + a.duration, scene.duration), sceneId: scene.id, layerId: layer.id, fix: __("Shorten it, start it earlier, or lengthen the scene.", "vastcr") });
            }
            if (a.kind === "in" && a.duration < 200) {
              add({ severity: "info", category: "motion", message: sprintf(__("The entrance on “%1$s” is very fast (%2$s ms).", "vastcr"), layer.name, a.duration), sceneId: scene.id, layerId: layer.id, fix: __("Premium motion usually uses 600–1200 ms entrances.", "vastcr") });
            }
          }
        }
      });
    }

    // Near-miss alignment on the base artboard (edges 1–6px apart).
    const fs = top.filter((l) => !l.hidden).map((l) => ({ l, f: resolveFrame(l, base, base) }));
    for (let i = 0; i < fs.length; i++) {
      for (let j = i + 1; j < fs.length; j++) {
        const d = Math.abs(fs[i].f.x - fs[j].f.x);
        if (d > 0.5 && d <= 6 && fs[i].l.type !== "shape" && fs[j].l.type !== "shape") {
          add({ severity: "info", category: "layout", message: sprintf(__("“%1$s” and “%2$s” are almost left-aligned (%3$spx apart).", "vastcr"), fs[i].l.name, fs[j].l.name, d.toFixed(0)), sceneId: scene.id, layerId: fs[j].l.id, fix: sprintf(__("Align both to x=%s.", "vastcr"), Math.round(fs[i].f.x)) });
        }
      }
    }

    // Inconsistent vertical rhythm between stacked text blocks.
    const texts = fs.filter((x) => x.l.type === "text").sort((a, b) => a.f.y - b.f.y);
    const gaps: number[] = [];
    for (let i = 1; i < texts.length; i++) {
      const gap = texts[i].f.y - (texts[i - 1].f.y + texts[i - 1].f.h);
      if (gap > 0 && gap < 200 && Math.abs(texts[i].f.x - texts[i - 1].f.x) < 40) gaps.push(gap);
    }
    if (gaps.length >= 2) {
      const min = Math.min(...gaps);
      const max = Math.max(...gaps);
      if (max - min > 24 && max / Math.max(1, min) > 2.2) {
        add({ severity: "info", category: "layout", message: sprintf(__("Spacing between stacked text in “%1$s” is inconsistent (%2$s–%3$spx).", "vastcr"), scene.name, Math.round(min), Math.round(max)), sceneId: scene.id, fix: __("Use a consistent spacing scale (e.g. 16 / 24 / 40px).", "vastcr") });
      }
    }

    for (const { layer } of walkLayers(scene.layers)) layerCount++;

    if (scene.layout !== "flow" && !flow.hasCta && !scene.layers.some((l) => l.type === "button" || l.type === "product-card" || l.type === "hotspot" || l.link) && doc.scenes.indexOf(scene) === doc.scenes.length - 1 && ["landing", "campaign", "lookbook", "product_ad"].includes(doc.type)) {
      add({ severity: "info", category: "content", message: __("The last scene has no call to action.", "vastcr"), sceneId: scene.id, fix: __("End with a button, product card or link.", "vastcr") });
    }
  }

  if (fonts.size > 3) {
    add({ severity: "warning", category: "typography", message: sprintf(_n("The project uses %1$d font family (%2$s).", "The project uses %1$d font families (%2$s).", fonts.size, "vastcr"), fonts.size, [...fonts].join(", ")), fix: __("Limit to one display and one text family for a premium, consistent look.", "vastcr") });
  }
  for (const id of referencedAssetIds(doc)) {
    if (!doc.assets[id]) add({ severity: "error", category: "assets", message: sprintf(__("Missing media \"%s\".", "vastcr"), id), fix: __("Replace or remove the layer that uses it.", "vastcr") });
  }

  const weights = { error: 18, warning: 6, info: 1.5 };
  const penalty = findings.reduce((s, f) => s + weights[f.severity], 0);
  const score = Math.max(0, Math.round(100 - penalty));
  const durationMs = doc.scenes.reduce((s, sc) => s + sc.duration, 0);
  return { score, findings: findings.slice(0, 120), stats: { scenes: doc.scenes.length, layers: layerCount, ...(flow.nodes ? { nodes: flow.nodes } : {}), fonts: [...fonts], durationMs } };
}
export { probBBeatsA, evaluateTest, type TestVerdict, type VariantResult } from "./abtest";
