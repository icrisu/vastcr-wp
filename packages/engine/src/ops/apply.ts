import type { VDocument, VFlowBox, VFlowNode, VLayer, VNodeStyle, VScene } from "../schema/document";
import { findLayer, newId, walkLayers } from "../core/tree";
import { GLOBAL_SCENE_ID } from "../schema/constants";
import { findNode, isBox, walkNodes, type NodeHit } from "../core/flow";
import type { VOperation } from "./operations";

export class OpError extends Error {
  constructor(public readonly index: number, message: string) {
    super(`Operation ${index + 1}: ${message}`);
  }
}

function clone<T>(v: T): T {
  return typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Deep merge: objects merge, arrays/primitives replace, null deletes. Returns a new object. */
export function deepMerge<T>(target: T, patch: Record<string, unknown>): T {
  const out = (isPlainObject(target) ? { ...target } : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (v === null) delete out[k];
    else if (isPlainObject(v) && isPlainObject(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = clone(v);
  }
  return out as T;
}

function sceneById(doc: VDocument, sceneId: string, i: number): VScene {
  // The global layers container is created on first use (adding or moving a layer into it).
  if (sceneId === GLOBAL_SCENE_ID) return (doc.globals ??= createGlobals(doc));
  const s = doc.scenes.find((x) => x.id === sceneId);
  if (!s) throw new OpError(i, `scene "${sceneId}" not found`);
  return s;
}

function createGlobals(doc: VDocument): VScene {
  const first = doc.scenes.find((x) => x.layout !== "flow") ?? doc.scenes[0];
  return { id: GLOBAL_SCENE_ID, name: "Global layers", duration: first.duration, background: { type: "none" }, trigger: "enter", layers: [], ...(first.heights ? { heights: { ...first.heights } } : {}) };
}

function layerHit(doc: VDocument, layerId: string, i: number) {
  const hit = findLayer(doc, layerId);
  if (!hit) throw new OpError(i, `layer "${layerId}" not found`);
  return hit;
}

/** Ids of every layer and flow node (they share one id space). */
function existingIds(doc: VDocument): Set<string> {
  const existing = new Set<string>();
  for (const s of doc.scenes) {
    for (const { layer: l } of walkLayers(s.layers)) existing.add(l.id);
    if (s.flow) for (const { node } of walkNodes(s.flow.children)) existing.add(node.id);
  }
  for (const { layer: l } of walkLayers(doc.globals?.layers ?? [])) existing.add(l.id);
  return existing;
}

function assertUniqueLayerIds(doc: VDocument, layer: VLayer, i: number) {
  const existing = existingIds(doc);
  for (const { layer: l } of walkLayers([layer])) if (existing.has(l.id)) throw new OpError(i, `layer id "${l.id}" already exists`);
}

function assertUniqueNodeIds(doc: VDocument, nodes: VFlowNode[], i: number) {
  const existing = existingIds(doc);
  for (const { node } of walkNodes(nodes)) {
    if (existing.has(node.id)) throw new OpError(i, `node id "${node.id}" already exists`);
    existing.add(node.id);
  }
}

function nodeHit(doc: VDocument, nodeId: string, i: number): NodeHit {
  const hit = findNode(doc, nodeId);
  if (!hit) throw new OpError(i, `node "${nodeId}" not found`);
  return hit;
}

function flowSceneById(doc: VDocument, sceneId: string, i: number): VScene & { flow: NonNullable<VScene["flow"]> } {
  const scene = sceneById(doc, sceneId, i);
  if (scene.layout !== "flow" || !scene.flow) throw new OpError(i, `scene "${sceneId}" is not a flow section`);
  return scene as VScene & { flow: NonNullable<VScene["flow"]> };
}

/** The children array a node can be inserted into: the section root or a box. */
function childList(doc: VDocument, scene: VScene & { flow: NonNullable<VScene["flow"]> }, parentId: string | null | undefined, i: number): VFlowNode[] {
  if (!parentId) return scene.flow.children;
  const hit = nodeHit(doc, parentId, i);
  if (hit.scene.id !== scene.id) throw new OpError(i, `parent "${parentId}" is not in scene "${scene.id}"`);
  if (!isBox(hit.node)) throw new OpError(i, `parent "${parentId}" is not a container, stack or grid`);
  return hit.node.children;
}

const MAX_FLOW_DEPTH = 8;
function depthOf(node: VFlowNode): number {
  let max = 1;
  if (isBox(node)) for (const { depth } of walkNodes(node.children, null, 2)) max = Math.max(max, depth);
  return max;
}
function assertDepth(parentDepth: number, node: VFlowNode, i: number) {
  if (parentDepth + depthOf(node) > MAX_FLOW_DEPTH) throw new OpError(i, `flow nesting is limited to ${MAX_FLOW_DEPTH} levels`);
}

function reIdNode(node: VFlowNode): VFlowNode {
  const copy = clone(node);
  (copy as { id: string }).id = newId("n");
  if (isBox(copy)) for (const { node: n } of walkNodes(copy.children)) (n as { id: string }).id = newId("n");
  return copy;
}

/** Splits a style patch between the base style and a responsive artboard's overrides. */
function stylePatchFor<T extends { style?: VNodeStyle; overrides?: Record<string, VNodeStyle> }>(doc: VDocument, target: T, style: Record<string, unknown>, artboardId: string | undefined, i: number): T {
  if (artboardId && artboardId !== doc.artboards[0].id) {
    if (!doc.artboards.some((a) => a.id === artboardId)) throw new OpError(i, `artboard "${artboardId}" not found`);
    const merged = deepMerge(target, { overrides: { [artboardId]: style } });
    // Drop empty override objects so "reset" leaves no residue.
    if (merged.overrides && Object.keys(merged.overrides[artboardId] ?? {}).length === 0) {
      delete merged.overrides[artboardId];
      if (Object.keys(merged.overrides).length === 0) delete merged.overrides;
    }
    return merged;
  }
  const merged = deepMerge(target, { style });
  if (merged.style && Object.keys(merged.style).length === 0) delete merged.style;
  return merged;
}

function reId(layer: VLayer): VLayer {
  const copy = clone(layer);
  for (const { layer: l } of walkLayers([copy])) (l as { id: string }).id = newId("l");
  return copy;
}

const FRAME_KEYS = new Set(["x", "y", "w", "h", "rotation", "opacity"]);
/** Style keys that are per-artboard when edited on a non-base artboard. */
const ARTBOARD_STYLE_KEYS = new Set(["fontSize"]);

/**
 * Applies operations to a COPY of the document. Returns the new document and the
 * inverse operations (in reverse order) for undo. Throws OpError with the failing
 * operation index; the input document is never mutated.
 */
export function applyOperations(input: VDocument, ops: VOperation[]): { doc: VDocument; inverse: VOperation[] } {
  const doc = clone(input);
  const inverse: VOperation[] = [];

  ops.forEach((op, i) => {
    switch (op.op) {
      case "addLayer": {
        const scene = sceneById(doc, op.sceneId, i);
        assertUniqueLayerIds(doc, op.layer, i);
        let list = scene.layers;
        if (op.parentId) {
          const parent = layerHit(doc, op.parentId, i).layer;
          if (parent.type !== "group") throw new OpError(i, `parent "${op.parentId}" is not a group`);
          list = parent.children;
        }
        const idx = op.index === undefined ? list.length : Math.min(op.index, list.length);
        list.splice(idx, 0, clone(op.layer));
        inverse.push({ op: "deleteLayer", layerId: op.layer.id });
        break;
      }
      case "updateLayer": {
        const hit = layerHit(doc, op.layerId, i);
        const before = clone(hit.layer);
        if ("id" in op.patch || "type" in op.patch) throw new OpError(i, "id and type cannot be changed");
        let patched: VLayer;
        if (op.artboardId && op.artboardId !== doc.artboards[0].id) {
          if (!doc.artboards.some((a) => a.id === op.artboardId)) throw new OpError(i, `artboard "${op.artboardId}" not found`);
          // Frame fields go to the artboard override; anything else is shared.
          const framePatch: Record<string, unknown> = {};
          const rest: Record<string, unknown> = {};
          const source = isPlainObject(op.patch.frame) ? (op.patch.frame as Record<string, unknown>) : {};
          for (const [k, v] of Object.entries(source)) if (FRAME_KEYS.has(k)) framePatch[k] = v;
          for (const [k, v] of Object.entries(op.patch)) if (k !== "frame") rest[k] = v;
          // style.fontSize edited on a responsive artboard becomes an artboard override.
          if (isPlainObject(rest.style)) {
            const style = { ...(rest.style as Record<string, unknown>) };
            for (const k of ARTBOARD_STYLE_KEYS) if (k in style) {
              framePatch[k] = style[k];
              delete style[k];
            }
            if (Object.keys(style).length) rest.style = style;
            else delete rest.style;
          }
          patched = deepMerge(hit.layer, rest);
          if (Object.keys(framePatch).length) {
            patched = deepMerge(patched, { overrides: { [op.artboardId]: framePatch } });
          }
        } else {
          patched = deepMerge(hit.layer, op.patch);
        }
        hit.siblings[hit.index] = patched;
        inverse.push({ op: "replaceLayer", layerId: op.layerId, layer: before });
        break;
      }
      case "replaceLayer": {
        const hit = layerHit(doc, op.layerId, i);
        if (op.layer.id !== op.layerId) throw new OpError(i, "replacement must keep the layer id");
        inverse.push({ op: "replaceLayer", layerId: op.layerId, layer: clone(hit.layer) });
        hit.siblings[hit.index] = clone(op.layer);
        break;
      }
      case "deleteLayer": {
        const hit = layerHit(doc, op.layerId, i);
        const [removed] = hit.siblings.splice(hit.index, 1);
        inverse.push({ op: "addLayer", sceneId: hit.scene.id, layer: removed, index: hit.index, ...(hit.parent ? { parentId: hit.parent.id } : {}) });
        break;
      }
      case "duplicateLayer": {
        const hit = layerHit(doc, op.layerId, i);
        const copy = reId(hit.layer);
        if (op.newId) (copy as { id: string }).id = op.newId;
        copy.name = `${hit.layer.name} copy`;
        copy.frame = { ...copy.frame, x: copy.frame.x + (op.offset?.x ?? 24), y: copy.frame.y + (op.offset?.y ?? 24) };
        assertUniqueLayerIds(doc, copy, i);
        hit.siblings.splice(hit.index + 1, 0, copy);
        inverse.push({ op: "deleteLayer", layerId: copy.id });
        break;
      }
      case "reorderLayer": {
        const hit = layerHit(doc, op.layerId, i);
        const [l] = hit.siblings.splice(hit.index, 1);
        hit.siblings.splice(Math.min(op.index, hit.siblings.length), 0, l);
        inverse.push({ op: "reorderLayer", layerId: op.layerId, index: hit.index });
        break;
      }
      case "moveLayerToScene": {
        const hit = layerHit(doc, op.layerId, i);
        const target = sceneById(doc, op.sceneId, i);
        const [l] = hit.siblings.splice(hit.index, 1);
        const idx = op.index === undefined ? target.layers.length : Math.min(op.index, target.layers.length);
        target.layers.splice(idx, 0, l);
        inverse.push({ op: "moveLayerToScene", layerId: op.layerId, sceneId: hit.scene.id, index: hit.index });
        break;
      }
      case "addScene": {
        if (doc.scenes.some((s) => s.id === op.scene.id)) throw new OpError(i, `scene id "${op.scene.id}" already exists`);
        for (const l of op.scene.layers) assertUniqueLayerIds(doc, l, i);
        if (op.scene.flow) assertUniqueNodeIds(doc, op.scene.flow.children, i);
        const idx = op.index === undefined ? doc.scenes.length : Math.min(op.index, doc.scenes.length);
        doc.scenes.splice(idx, 0, clone(op.scene));
        inverse.push({ op: "deleteScene", sceneId: op.scene.id });
        break;
      }
      case "updateScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        if ("id" in op.patch || "layers" in op.patch) throw new OpError(i, "use layer operations to change layers");
        if (isPlainObject(op.patch.flow) && "children" in op.patch.flow) throw new OpError(i, "use node operations to change flow content");
        inverse.push({ op: "replaceScene", sceneId: op.sceneId, scene: clone(doc.scenes[idx]) });
        const next = deepMerge(doc.scenes[idx], op.patch);
        if (next.layout === "flow") {
          if (next.layers.length) throw new OpError(i, "remove the scene's layers before switching it to flow layout");
          next.flow = { tag: "section", ...(next.flow ?? {}), children: next.flow?.children ?? [] };
        }
        doc.scenes[idx] = next;
        break;
      }
      case "replaceScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        if (op.scene.id !== op.sceneId) throw new OpError(i, "replacement must keep the scene id");
        inverse.push({ op: "replaceScene", sceneId: op.sceneId, scene: clone(doc.scenes[idx]) });
        doc.scenes[idx] = clone(op.scene);
        break;
      }
      case "deleteScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        if (doc.scenes.length === 1) throw new OpError(i, "a project needs at least one scene");
        // Scene-specific audio goes with its scene (restored on undo, after the scene).
        const keep = [];
        for (const t of doc.audio.tracks) {
          if (t.sceneId === op.sceneId) inverse.push({ op: "setAudioTrack", track: t });
          else keep.push(t);
        }
        doc.audio.tracks = keep;
        const [removed] = doc.scenes.splice(idx, 1);
        inverse.push({ op: "addScene", scene: removed, index: idx });
        break;
      }
      case "duplicateScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        const copy = clone(doc.scenes[idx]);
        copy.id = op.newId ?? newId("s");
        copy.name = `${copy.name} copy`;
        copy.layers = copy.layers.map(reId);
        if (copy.flow) copy.flow.children = copy.flow.children.map(reIdNode);
        doc.scenes.splice(idx + 1, 0, copy);
        inverse.push({ op: "deleteScene", sceneId: copy.id });
        break;
      }
      case "reorderScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        const [s] = doc.scenes.splice(idx, 1);
        doc.scenes.splice(Math.min(op.index, doc.scenes.length), 0, s);
        inverse.push({ op: "reorderScene", sceneId: op.sceneId, index: idx });
        break;
      }
      case "setAnimation": {
        const hit = layerHit(doc, op.layerId, i);
        inverse.push({ op: "replaceLayer", layerId: op.layerId, layer: clone(hit.layer) });
        const anims = hit.layer.animations ?? [];
        const at = anims.findIndex((a) => a.id === op.animation.id);
        if (at >= 0) anims[at] = clone(op.animation);
        else {
          if (anims.length >= 12) throw new OpError(i, "a layer can have at most 12 animations");
          anims.push(clone(op.animation));
        }
        hit.layer.animations = anims;
        break;
      }
      case "removeAnimation": {
        const hit = layerHit(doc, op.layerId, i);
        inverse.push({ op: "replaceLayer", layerId: op.layerId, layer: clone(hit.layer) });
        hit.layer.animations = (hit.layer.animations ?? []).filter((a) => a.id !== op.animationId);
        break;
      }
      case "setTracks": {
        const hit = layerHit(doc, op.layerId, i);
        const anim = (hit.layer.animations ?? []).find((a) => a.id === op.animationId);
        if (!anim) throw new OpError(i, `animation "${op.animationId}" not found`);
        inverse.push({ op: "replaceLayer", layerId: op.layerId, layer: clone(hit.layer) });
        anim.tracks = clone(op.tracks);
        break;
      }
      case "addAsset": {
        const prev = doc.assets[op.asset.id];
        doc.assets[op.asset.id] = clone(op.asset);
        inverse.push(prev ? { op: "addAsset", asset: prev } : { op: "removeAsset", assetId: op.asset.id });
        break;
      }
      case "removeAsset": {
        const prev = doc.assets[op.assetId];
        if (!prev) throw new OpError(i, `asset "${op.assetId}" not found`);
        delete doc.assets[op.assetId];
        inverse.push({ op: "addAsset", asset: prev });
        break;
      }
      case "setAudioTrack": {
        const tracks = doc.audio.tracks;
        const at = tracks.findIndex((t) => t.id === op.track.id);
        if (at >= 0) {
          inverse.push({ op: "setAudioTrack", track: clone(tracks[at]) });
          tracks[at] = clone(op.track);
        } else {
          if (tracks.length >= 16) throw new OpError(i, "at most 16 audio tracks");
          tracks.push(clone(op.track));
          inverse.push({ op: "removeAudioTrack", trackId: op.track.id });
        }
        break;
      }
      case "removeAudioTrack": {
        const at = doc.audio.tracks.findIndex((t) => t.id === op.trackId);
        if (at < 0) throw new OpError(i, `audio track "${op.trackId}" not found`);
        const [removed] = doc.audio.tracks.splice(at, 1);
        inverse.push({ op: "setAudioTrack", track: removed });
        break;
      }
      case "setArtboard": {
        const at = doc.artboards.findIndex((a) => a.id === op.artboard.id);
        if (at >= 0) {
          inverse.push({ op: "setArtboard", artboard: clone(doc.artboards[at]) });
          doc.artboards[at] = clone(op.artboard);
        } else {
          doc.artboards.push(clone(op.artboard));
          inverse.push({ op: "removeArtboard", artboardId: op.artboard.id });
        }
        break;
      }
      case "removeArtboard": {
        const at = doc.artboards.findIndex((a) => a.id === op.artboardId);
        if (at < 0) throw new OpError(i, `artboard "${op.artboardId}" not found`);
        if (at === 0) throw new OpError(i, "the base artboard cannot be removed");
        const [removed] = doc.artboards.splice(at, 1);
        inverse.push({ op: "setArtboard", artboard: removed });
        break;
      }
      case "setBrand": {
        inverse.push({ op: "setBrand", brand: doc.brand ? clone(doc.brand) : null });
        if (op.brand) doc.brand = clone(op.brand);
        else delete doc.brand;
        break;
      }
      case "updateSettings": {
        inverse.push({ op: "updateSettings", patch: clone(doc.settings) });
        doc.settings = { ...doc.settings, ...clone(op.patch) };
        break;
      }
      case "updateMeta": {
        inverse.push({ op: "updateMeta", patch: { title: doc.meta.title, description: doc.meta.description } });
        doc.meta = { ...doc.meta, ...clone(op.patch) };
        break;
      }
      case "insertNode": {
        const scene = flowSceneById(doc, op.sceneId, i);
        assertUniqueNodeIds(doc, [op.node], i);
        const list = childList(doc, scene, op.parentId, i);
        assertDepth(op.parentId ? nodeHit(doc, op.parentId, i).depth : 0, op.node, i);
        if (list.length >= 100) throw new OpError(i, "a box holds at most 100 nodes");
        const idx = op.index === undefined ? list.length : Math.min(op.index, list.length);
        list.splice(idx, 0, clone(op.node));
        inverse.push({ op: "removeNode", nodeId: op.node.id });
        break;
      }
      case "updateNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        if ("id" in op.patch || "type" in op.patch) throw new OpError(i, "id and type cannot be changed");
        if ("children" in op.patch) throw new OpError(i, "use node operations to change children");
        if ("overrides" in op.patch) throw new OpError(i, "use updateNodeStyle with an artboardId to change overrides");
        const before = clone(hit.node);
        const { style, ...rest } = op.patch;
        let next = deepMerge(hit.node, rest);
        if (isPlainObject(style)) next = stylePatchFor(doc, next, style, op.artboardId, i);
        else if (style === null) {
          if (op.artboardId && op.artboardId !== doc.artboards[0].id) {
            if (next.overrides) delete next.overrides[op.artboardId];
            if (next.overrides && !Object.keys(next.overrides).length) delete next.overrides;
          } else delete next.style;
        }
        hit.siblings[hit.index] = next;
        inverse.push({ op: "replaceNode", nodeId: op.nodeId, node: before });
        break;
      }
      case "replaceNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        if (op.node.id !== op.nodeId) throw new OpError(i, "replacement must keep the node id");
        // Descendant ids must stay unique (ignoring the subtree being replaced).
        const others = existingIds(doc);
        for (const { node } of walkNodes([hit.node])) others.delete(node.id);
        for (const { node } of walkNodes([op.node])) {
          if (others.has(node.id)) throw new OpError(i, `node id "${node.id}" already exists`);
          others.add(node.id);
        }
        inverse.push({ op: "replaceNode", nodeId: op.nodeId, node: clone(hit.node) });
        hit.siblings[hit.index] = clone(op.node);
        break;
      }
      case "removeNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        const [removed] = hit.siblings.splice(hit.index, 1);
        inverse.push({ op: "insertNode", sceneId: hit.scene.id, node: removed, index: hit.index, ...(hit.parent ? { parentId: hit.parent.id } : {}) });
        break;
      }
      case "moveNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        const scene = flowSceneById(doc, op.sceneId ?? hit.scene.id, i);
        const parentId = op.parentId === undefined ? (hit.parent?.id ?? null) : op.parentId;
        if (parentId && (parentId === op.nodeId || (isBox(hit.node) && [...walkNodes(hit.node.children)].some((h) => h.node.id === parentId)))) {
          throw new OpError(i, "a node cannot move inside itself");
        }
        const target = childList(doc, scene, parentId, i);
        assertDepth(parentId ? nodeHit(doc, parentId, i).depth : 0, hit.node, i);
        const [node] = hit.siblings.splice(hit.index, 1);
        const idx = op.index === undefined ? target.length : Math.min(op.index, target.length);
        target.splice(idx, 0, node);
        inverse.push({ op: "moveNode", nodeId: op.nodeId, sceneId: hit.scene.id, parentId: hit.parent?.id ?? null, index: hit.index });
        break;
      }
      case "duplicateNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        const copy = reIdNode(hit.node);
        if (op.newId) (copy as { id: string }).id = op.newId;
        if (copy.name) copy.name = `${copy.name} copy`;
        assertUniqueNodeIds(doc, [copy], i);
        hit.siblings.splice(hit.index + 1, 0, copy);
        inverse.push({ op: "removeNode", nodeId: copy.id });
        break;
      }
      case "wrapNodes": {
        if (!isBox(op.wrapper)) throw new OpError(i, "the wrapper must be a container, stack or grid");
        if (op.wrapper.children.length) throw new OpError(i, "the wrapper must be empty");
        const hits = op.nodeIds.map((nid) => nodeHit(doc, nid, i));
        const first = hits[0];
        const sameParent = hits.every((h) => h.siblings === first.siblings);
        const indexes = hits.map((h) => h.index).sort((a, b) => a - b);
        const contiguous = indexes.every((v, k) => k === 0 || v === indexes[k - 1] + 1);
        if (!sameParent || !contiguous || new Set(op.nodeIds).size !== op.nodeIds.length) throw new OpError(i, "only adjacent siblings can be wrapped");
        assertUniqueNodeIds(doc, [op.wrapper], i);
        const maxChildDepth = Math.max(...hits.map((h) => depthOf(h.node)));
        if (first.depth + maxChildDepth > MAX_FLOW_DEPTH) throw new OpError(i, `flow nesting is limited to ${MAX_FLOW_DEPTH} levels`);
        const wrapper = clone(op.wrapper) as VFlowBox;
        wrapper.children = first.siblings.splice(indexes[0], indexes.length);
        first.siblings.splice(indexes[0], 0, wrapper);
        inverse.push({ op: "unwrapNode", nodeId: wrapper.id });
        break;
      }
      case "unwrapNode": {
        const hit = nodeHit(doc, op.nodeId, i);
        if (!isBox(hit.node)) throw new OpError(i, `node "${op.nodeId}" is not a container, stack or grid`);
        const box = hit.node;
        const children = box.children;
        if (!children.length) throw new OpError(i, "an empty box cannot be unwrapped (remove it instead)");
        if (hit.siblings.length - 1 + children.length > 100) throw new OpError(i, "a box holds at most 100 nodes");
        hit.siblings.splice(hit.index, 1, ...children);
        inverse.push({ op: "wrapNodes", nodeIds: children.map((c) => c.id), wrapper: { ...clone(box), children: [] } });
        break;
      }
      case "updateNodeStyle": {
        const nh = findNode(doc, op.targetId);
        if (nh) {
          inverse.push({ op: "replaceNode", nodeId: op.targetId, node: clone(nh.node) });
          nh.siblings[nh.index] = stylePatchFor(doc, nh.node, op.style, op.artboardId, i);
          break;
        }
        const idx = doc.scenes.findIndex((s) => s.id === op.targetId);
        if (idx < 0) throw new OpError(i, `node or section "${op.targetId}" not found`);
        const scene = doc.scenes[idx];
        if (scene.layout !== "flow" || !scene.flow) throw new OpError(i, `scene "${op.targetId}" is not a flow section`);
        inverse.push({ op: "replaceScene", sceneId: scene.id, scene: clone(scene) });
        scene.flow = stylePatchFor(doc, scene.flow, op.style, op.artboardId, i);
        break;
      }
      case "setTokens": {
        inverse.push({ op: "setTokens", tokens: doc.tokens ? clone(doc.tokens) : null });
        if (op.tokens) doc.tokens = clone(op.tokens);
        else delete doc.tokens;
        break;
      }
      case "setFonts": {
        inverse.push({ op: "setFonts", fonts: clone(doc.fonts) });
        doc.fonts = clone(op.fonts);
        break;
      }
    }
  });

  return { doc, inverse: inverse.reverse() };
}
