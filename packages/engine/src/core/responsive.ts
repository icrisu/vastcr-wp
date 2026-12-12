import { __ } from "../i18n";
import type { VArtboard, VDocument, VFrame, VLayer, VScene } from "../schema/document";

/** The base artboard is the first one; others are responsive or format variants. */
export function baseArtboard(doc: Pick<VDocument, "artboards">): VArtboard {
  return doc.artboards[0];
}

export function findArtboard(doc: Pick<VDocument, "artboards">, id?: string): VArtboard {
  return (id && doc.artboards.find((a) => a.id === id)) || doc.artboards[0];
}

/**
 * Resolves a layer's frame on an artboard: explicit overrides win; otherwise the base
 * frame is scaled horizontally to the artboard width and vertically by the same factor,
 * which keeps proportions (adapt_artboard writes proper overrides for real reflows).
 */
export function resolveFrame(layer: Pick<VLayer, "frame" | "overrides">, base: VArtboard, target: VArtboard): VFrame {
  const f = layer.frame;
  const { fontSize: _fs, ...o } = layer.overrides?.[target.id] ?? {};
  if (target.id === base.id) return { ...f, ...o };
  const k = target.width / base.width;
  const scaled: VFrame = { ...f, x: f.x * k, y: f.y * k, w: f.w * k, h: f.h * k };
  return { ...scaled, ...o };
}

/**
 * Font size of a layer on an artboard: an explicit per-artboard override, else the base
 * size scaled with the artboard (same factor as frames).
 */
export function resolveFontSize(layer: Pick<VLayer, "overrides">, baseSize: number, base: VArtboard, target: VArtboard): number {
  const o = layer.overrides?.[target.id]?.fontSize;
  if (o !== undefined) return o;
  return target.id === base.id ? baseSize : baseSize * (target.width / base.width);
}

export function isHiddenOn(layer: Pick<VLayer, "hidden" | "hiddenOn">, artboardId: string): boolean {
  return Boolean(layer.hidden) || Boolean(layer.hiddenOn?.includes(artboardId));
}

/** Scene height on an artboard (sections may be taller than the artboard). */
export function sceneHeight(scene: Pick<VScene, "heights">, artboard: VArtboard): number {
  return scene.heights?.[artboard.id] ?? artboard.height;
}

/** Font size scales with the artboard unless overridden via a per-artboard style override. */
export function scaleFor(base: VArtboard, target: VArtboard): number {
  return target.width / base.width;
}

/**
 * Responsive artboards ordered from widest to narrowest breakpoint, for CSS container
 * queries: each applies when the container is ≤ its maxContainerWidth.
 */
export function responsiveBreakpoints(doc: Pick<VDocument, "artboards">): VArtboard[] {
  return doc.artboards.slice(1).filter((a) => a.maxContainerWidth).sort((a, b) => (b.maxContainerWidth ?? 0) - (a.maxContainerWidth ?? 0));
}

export const ARTBOARD_PRESETS: Record<string, { width: number; height: number; maxContainerWidth?: number; name: string }> = {
  desktop: { width: 1440, height: 810, name: __("Desktop", "vastcr") },
  tablet: { width: 834, height: 1112, maxContainerWidth: 1023, name: __("Tablet", "vastcr") },
  mobile: { width: 390, height: 780, maxContainerWidth: 599, name: __("Mobile", "vastcr") },
  square: { width: 1080, height: 1080, name: __("Square 1:1", "vastcr") },
  portrait: { width: 1080, height: 1350, name: __("Portrait 4:5", "vastcr") },
  story: { width: 1080, height: 1920, name: __("Story 9:16", "vastcr") },
  landscape: { width: 1920, height: 1080, name: __("Landscape 16:9", "vastcr") },
};
