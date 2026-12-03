import type { VDocument, VLayer, VScene } from "../schema/document";
import { walkNodes } from "./flow";

/** Depth-first walk over every layer of a scene (groups included). */
export function* walkLayers(layers: VLayer[], parent: VLayer | null = null): Generator<{ layer: VLayer; parent: VLayer | null; siblings: VLayer[]; index: number }> {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    yield { layer, parent, siblings: layers, index: i };
    if (layer.type === "group") yield* walkLayers(layer.children, layer);
  }
}

type DocScenes = Pick<VDocument, "scenes"> & Partial<Pick<VDocument, "globals">>;

/** Canvas scenes plus the global layers container (if any). */
export function layerScenes(doc: DocScenes): VScene[] {
  return doc.globals ? [...doc.scenes, doc.globals] : doc.scenes;
}

export function findLayer(doc: DocScenes, layerId: string): { scene: VScene; layer: VLayer; siblings: VLayer[]; index: number; parent: VLayer | null } | null {
  for (const scene of layerScenes(doc)) {
    for (const hit of walkLayers(scene.layers)) {
      if (hit.layer.id === layerId) return { scene, ...hit };
    }
  }
  return null;
}

export function allLayers(doc: DocScenes): { scene: VScene; layer: VLayer }[] {
  const out: { scene: VScene; layer: VLayer }[] = [];
  for (const scene of layerScenes(doc)) for (const { layer } of walkLayers(scene.layers)) out.push({ scene, layer });
  return out;
}

/** Asset ids referenced anywhere in the document. */
export function referencedAssetIds(doc: VDocument): Set<string> {
  const ids = new Set<string>();
  const fill = (f: unknown) => {
    const x = f as { type?: string; assetId?: string; posterAssetId?: string } | undefined;
    if (x?.assetId) ids.add(x.assetId);
    if (x?.posterAssetId) ids.add(x.posterAssetId);
  };
  for (const scene of layerScenes(doc)) {
    fill(scene.background);
    for (const { layer } of walkLayers(scene.layers)) {
      if (layer.type === "image" || layer.type === "video") ids.add(layer.assetId);
      if (layer.type === "video" && layer.posterAssetId) ids.add(layer.posterAssetId);
      if (layer.type === "gallery" || layer.type === "effect") layer.assetIds.forEach((a) => ids.add(a));
      if (layer.type === "text") fill(layer.background);
      if (layer.type === "shape") fill(layer.fill);
      if ((layer.type === "product-card" || layer.type === "hotspot") && layer.product?.snapshot?.imageAssetId) ids.add(layer.product.snapshot.imageAssetId);
    }
    if (scene.flow) {
      fill(scene.flow.style?.background);
      for (const o of Object.values(scene.flow.overrides ?? {})) fill(o.background);
      for (const { node } of walkNodes(scene.flow.children)) {
        fill(node.style?.background);
        for (const o of Object.values(node.overrides ?? {})) fill(o.background);
        if ((node.type === "image" || node.type === "video") && node.assetId) ids.add(node.assetId);
        if (node.type === "video" && node.posterAssetId) ids.add(node.posterAssetId);
        if (node.type === "gallery") node.assetIds.forEach((a) => ids.add(a));
        if (node.type === "testimonial" && node.avatarAssetId) ids.add(node.avatarAssetId);
        if ((node.type === "product-card" || node.type === "add-to-cart") && node.product.snapshot?.imageAssetId) ids.add(node.product.snapshot.imageAssetId);
        if (node.type === "pricing") for (const t of node.tiers) if (t.product?.snapshot?.imageAssetId) ids.add(t.product.snapshot.imageAssetId);
      }
    }
  }
  for (const t of doc.audio?.tracks ?? []) ids.add(t.assetId);
  if (doc.brand?.logoAssetId) ids.add(doc.brand.logoAssetId);
  if (doc.settings?.export?.music?.assetId) ids.add(doc.settings.export.music.assetId);
  return ids;
}

let counter = 0;
/** Short, URL-safe unique id (not crypto). */
export function newId(prefix = "l"): string {
  counter = (counter + 1) % 1679616;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36).slice(-5)}${counter.toString(36)}${rand}`.slice(0, 40);
}
