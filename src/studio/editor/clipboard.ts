import type { VAsset, VLayer } from "@vastcr/engine/core";

/**
 * Copied layers travel in their own clipboard format, which other apps ignore. The plain text
 * next to it is only ever something a person can read: never put the layer data there.
 */
export const LAYERS_MIME = "application/x-vastcr-layers+json";

type Assets = Record<string, VAsset>;

export function writeLayers(data: DataTransfer, layers: VLayer[], assets: Assets) {
  data.setData(LAYERS_MIME, JSON.stringify({ layers, assets }));
  data.setData("text/plain", layersText(layers));
}

/** The layers on the clipboard, or null when it holds anything else. */
export function readLayers(data: DataTransfer | null): { layers: VLayer[]; assets: Assets } | null {
  try {
    const parsed = JSON.parse(data?.getData(LAYERS_MIME) ?? "");
    return Array.isArray(parsed?.layers) && parsed.layers.length ? { layers: parsed.layers, assets: parsed.assets ?? {} } : null;
  } catch {
    return null;
  }
}

/** What layers read as outside the Studio: the words of text layers, the name of the others. */
export function layersText(layers: VLayer[]): string {
  return layers
    .map((l) => {
      if (l.type === "group") return layersText(l.children) || l.name;
      if (l.type === "text") return l.paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n").trim() || l.name;
      return l.name;
    })
    .join("\n");
}

const WORK_AREA = ".st-canvas, .st-time";

/**
 * True when the user highlighted interface text, so "copy" means that text. Text swept up by a
 * drag on the canvas or the timeline does not count: there, "copy" means the selected layers.
 */
export function hasHighlightedText(): boolean {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.toString().trim()) return false;
  const node = sel.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return !el?.closest(WORK_AREA);
}

/** Pressing on the canvas, the timeline or a layer row moves on from any text highlighted before. */
export function dropHighlightOnPress(e: PointerEvent) {
  if ((document.activeElement as HTMLElement | null)?.isContentEditable) return; // The text toolbar needs its selection.
  const target = e.target as Element | null;
  if (target?.closest(`${WORK_AREA}, .st-layer`) && !target.closest("input, textarea, select")) window.getSelection()?.removeAllRanges();
}
