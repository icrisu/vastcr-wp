import { __ } from "@wordpress/i18n";
import type { VAsset, VFlowNode, VScene } from "@vastcr/engine/core";
import { findNode, newId } from "@vastcr/engine/core";
import { sectionPreset } from "@vastcr/engine/build";
import type { VOperation } from "@vastcr/engine/ops";
import { useEditor } from "../store";
import { pickMedia, productImageAsset } from "../media";
import { BLOCKS, insertOps, insertionPoint, type DragPayload, type DropTarget } from "./blocks";
import { usePageData } from "./data";

/** Re-ids a preset scene so it can be added many times. */
function freshScene(scene: VScene): VScene {
  const s = JSON.parse(JSON.stringify(scene)) as VScene;
  s.id = newId("s");
  const walk = (nodes: VFlowNode[]) =>
    nodes.forEach((n) => {
      (n as { id: string }).id = newId("n");
      if ("children" in n) walk(n.children);
    });
  if (s.flow) walk(s.flow.children);
  return s;
}

/** Adds a section preset at a page position (scene index). */
export function addSection(presetId: string, index?: number): string | null {
  const preset = sectionPreset(presetId);
  const s = useEditor.getState();
  if (!preset || !s.doc) return null;
  const scene = freshScene(preset.build());
  if (s.dispatch([{ op: "addScene", scene, index: index ?? s.doc.scenes.length }], `Add ${preset.name}`)) {
    s.select([scene.id]);
    return scene.id;
  }
  return null;
}

/** Turns a drag payload into a node (picking media when needed) and inserts it. */
export async function dropPayload(p: DragPayload, target: DropTarget | null): Promise<void> {
  const s = useEditor.getState();
  const doc = s.doc;
  if (!doc) return;
  const where = target ?? insertionPoint(doc, s.selection[0] ?? null, s.sceneId);
  if (!where) {
    s.notify("info", __("Add a section first, then drop blocks into it.", "vastcr"));
    return;
  }
  let node: VFlowNode | null = null;
  let assets: VAsset[] = [];
  let label = "Insert";
  switch (p.kind) {
    case "node": {
      const hit = findNode(doc, p.nodeId);
      if (!hit) return;
      // moveNode indexes are final positions: account for the removal in the same list.
      const sameList = hit.scene.id === where.sceneId && (hit.parent?.id ?? null) === where.parentId;
      const index = sameList && where.index > hit.index ? where.index - 1 : where.index;
      if (sameList && index === hit.index) return;
      s.dispatch([{ op: "moveNode", nodeId: p.nodeId, sceneId: where.sceneId, parentId: where.parentId, index }], "Move");
      return;
    }
    case "block": {
      const def = BLOCKS.find((b) => b.key === p.key);
      if (!def) return;
      label = `Add ${def.name.toLowerCase()}`;
      if (def.media) {
        assets = await pickMedia({ type: def.media === "gallery" ? "image" : def.media, multiple: def.media === "gallery", title: def.media === "gallery" ? __("Choose images", "vastcr") : def.media === "video" ? __("Choose a video", "vastcr") : __("Choose an image", "vastcr") });
        if (!assets.length) return;
      }
      node = def.make({ assets });
      break;
    }
    case "product": {
      const prod = usePageData.getState().products.get(p.productId);
      if (!prod) return;
      const img = prod.image ? productImageAsset(prod.image) : null;
      if (img) assets = [img];
      const ref = { productId: prod.id, ...(prod.sku ? { sku: prod.sku } : {}), snapshot: { title: prod.title.slice(0, 300), price: prod.price, ...(prod.regularPrice ? { regularPrice: prod.regularPrice } : {}), url: prod.url, ...(img ? { imageAssetId: img.id } : {}) } };
      node =
        p.as === "product-card"
          ? { id: newId("n"), type: "product-card", product: ref, show: { image: true, title: true, price: true, button: true }, buttonLabel: __("Shop now", "vastcr") }
          : { id: newId("n"), type: "add-to-cart", product: ref, label: __("Add to cart", "vastcr"), quantity: false, showPrice: true };
      label = p.as === "product-card" ? "Add product" : "Add to cart button";
      break;
    }
    case "embed":
      node = { id: newId("n"), type: "embed", projectId: p.projectId, title: p.title.slice(0, 300) };
      label = "Embed project";
      break;
    case "asset":
      assets = [p.asset];
      node = { id: newId("n"), type: "image", assetId: p.asset.id, alt: p.asset.alt ?? "", fit: "cover", focalX: 0.5, focalY: 0.5 };
      break;
    case "section":
      return;
  }
  if (!node) return;
  const ops: VOperation[] = insertOps(where, node, assets.filter((a) => !doc.assets[a.id]));
  if (s.dispatch(ops, label)) s.select([node.id]);
}
