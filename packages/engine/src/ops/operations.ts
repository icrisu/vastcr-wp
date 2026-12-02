import { z } from "zod";
import { Animation, Artboard, Asset, AudioTrack, Brand, Layer, Scene, Settings, Track } from "../schema/document";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/**
 * Typed, serialisable editing operations. Studio's undo stack, VASTCR Cloud's MCP
 * tools and template application all go through these — one implementation.
 * Patches are deep-merged objects (arrays are replaced, null deletes a key).
 */
export const Operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addLayer"), sceneId: id, layer: Layer, index: z.number().int().min(0).optional(), parentId: id.optional() }),
  z.object({ op: z.literal("updateLayer"), layerId: id, patch: z.record(z.string(), z.unknown()), artboardId: id.optional() }),
  z.object({ op: z.literal("replaceLayer"), layerId: id, layer: Layer }),
  z.object({ op: z.literal("deleteLayer"), layerId: id }),
  z.object({ op: z.literal("duplicateLayer"), layerId: id, newId: id.optional(), offset: z.object({ x: z.number(), y: z.number() }).optional() }),
  z.object({ op: z.literal("reorderLayer"), layerId: id, index: z.number().int().min(0) }),
  z.object({ op: z.literal("moveLayerToScene"), layerId: id, sceneId: id, index: z.number().int().min(0).optional() }),
  z.object({ op: z.literal("addScene"), scene: Scene, index: z.number().int().min(0).optional() }),
  z.object({ op: z.literal("updateScene"), sceneId: id, patch: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal("replaceScene"), sceneId: id, scene: Scene }),
  z.object({ op: z.literal("deleteScene"), sceneId: id }),
  z.object({ op: z.literal("duplicateScene"), sceneId: id, newId: id.optional() }),
  z.object({ op: z.literal("reorderScene"), sceneId: id, index: z.number().int().min(0) }),
  z.object({ op: z.literal("setAnimation"), layerId: id, animation: Animation }),
  z.object({ op: z.literal("removeAnimation"), layerId: id, animationId: id }),
  z.object({ op: z.literal("setTracks"), layerId: id, animationId: id, tracks: z.array(Track).max(7) }),
  z.object({ op: z.literal("addAsset"), asset: Asset }),
  z.object({ op: z.literal("removeAsset"), assetId: id }),
  z.object({ op: z.literal("setAudioTrack"), track: AudioTrack }),
  z.object({ op: z.literal("removeAudioTrack"), trackId: id }),
  z.object({ op: z.literal("setArtboard"), artboard: Artboard }),
  z.object({ op: z.literal("removeArtboard"), artboardId: id }),
  z.object({ op: z.literal("setBrand"), brand: Brand.nullable() }),
  z.object({ op: z.literal("updateSettings"), patch: Settings.partial() }),
  z.object({ op: z.literal("updateMeta"), patch: z.object({ title: z.string().min(1).max(200).optional(), description: z.string().max(1000).optional() }) }),
  z.object({ op: z.literal("setFonts"), fonts: z.array(z.object({ family: z.string().max(120), source: z.enum(["system", "google", "local"]), weights: z.array(z.number().int()).max(9).optional() })).max(10) }),
]);

export type VOperation = z.infer<typeof Operation>;
export const OperationList = z.array(Operation).min(1).max(500);
