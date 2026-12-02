import type { VDocument, VLayer, VScene } from "../schema/document";
import { findLayer, newId, walkLayers } from "../core/tree";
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
  const s = doc.scenes.find((x) => x.id === sceneId);
  if (!s) throw new OpError(i, `scene "${sceneId}" not found`);
  return s;
}

function layerHit(doc: VDocument, layerId: string, i: number) {
  const hit = findLayer(doc, layerId);
  if (!hit) throw new OpError(i, `layer "${layerId}" not found`);
  return hit;
}

function assertUniqueLayerIds(doc: VDocument, layer: VLayer, i: number) {
  const existing = new Set<string>();
  for (const s of doc.scenes) for (const { layer: l } of walkLayers(s.layers)) existing.add(l.id);
  for (const { layer: l } of walkLayers([layer])) if (existing.has(l.id)) throw new OpError(i, `layer id "${l.id}" already exists`);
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
        const idx = op.index === undefined ? doc.scenes.length : Math.min(op.index, doc.scenes.length);
        doc.scenes.splice(idx, 0, clone(op.scene));
        inverse.push({ op: "deleteScene", sceneId: op.scene.id });
        break;
      }
      case "updateScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        if ("id" in op.patch || "layers" in op.patch) throw new OpError(i, "use layer operations to change layers");
        inverse.push({ op: "replaceScene", sceneId: op.sceneId, scene: clone(doc.scenes[idx]) });
        doc.scenes[idx] = deepMerge(doc.scenes[idx], op.patch);
        break;
      }
      case "replaceScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        inverse.push({ op: "replaceScene", sceneId: op.sceneId, scene: clone(doc.scenes[idx]) });
        doc.scenes[idx] = clone(op.scene);
        break;
      }
      case "deleteScene": {
        const idx = doc.scenes.findIndex((s) => s.id === op.sceneId);
        if (idx < 0) throw new OpError(i, `scene "${op.sceneId}" not found`);
        if (doc.scenes.length === 1) throw new OpError(i, "a project needs at least one scene");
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
      case "setFonts": {
        inverse.push({ op: "setFonts", fonts: clone(doc.fonts) });
        doc.fonts = clone(op.fonts);
        break;
      }
    }
  });

  return { doc, inverse: inverse.reverse() };
}
