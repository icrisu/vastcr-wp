import { z } from "zod";
import { Document, Layer, Animation, Scene, AudioTrack, Asset, Artboard, Brand, Settings, FlowNode, FlowSection, Tokens, NodeStyle, type VDocument } from "./document";
import { walkLayers, referencedAssetIds } from "../core/tree";
import { walkNodes } from "../core/flow";
import { GLOBAL_SCENE_ID } from "./constants";

export * from "./document";
export * from "./constants";

export type ValidationIssue = { path: string; message: string; severity: "error" | "warning" };

/** Structural (schema) + semantic validation. Errors block saving; warnings don't. */
export function validateDocument(input: unknown): { ok: true; doc: VDocument; issues: ValidationIssue[] } | { ok: false; issues: ValidationIssue[] } {
  const parsed = Document.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 50).map((i) => ({ path: i.path.join("."), message: i.message, severity: "error" as const })),
    };
  }
  const doc = parsed.data;
  const issues: ValidationIssue[] = [];
  const ids = new Set<string>();
  const dup = (id: string, path: string) => {
    if (ids.has(id)) issues.push({ path, message: `Duplicate id "${id}"`, severity: "error" });
    ids.add(id);
  };
  doc.artboards.forEach((a, i) => dup(a.id, `artboards.${i}`));
  const artboardIds = new Set(doc.artboards.map((a) => a.id));
  doc.scenes.forEach((s, si) => {
    dup(s.id, `scenes.${si}`);
    if (s.layout === "flow") {
      if (!s.flow) issues.push({ path: `scenes.${si}.flow`, message: "A flow section needs flow content", severity: "error" });
      if (s.layers.length) issues.push({ path: `scenes.${si}.layers`, message: "A flow section cannot have canvas layers", severity: "error" });
    } else if (s.flow) {
      issues.push({ path: `scenes.${si}.flow`, message: "Flow content on a canvas scene is ignored", severity: "warning" });
    }
    if (s.flow) {
      for (const ab of Object.keys(s.flow.overrides ?? {})) if (!artboardIds.has(ab)) issues.push({ path: `scenes.${si}.flow.overrides.${ab}`, message: `Override for unknown artboard "${ab}"`, severity: "warning" });
      for (const { node, depth } of walkNodes(s.flow.children)) {
        dup(node.id, `scenes.${si}.flow.${node.id}`);
        if (depth > 8) issues.push({ path: `scenes.${si}.flow.${node.id}`, message: "Flow nesting is limited to 8 levels", severity: "error" });
        for (const ab of Object.keys(node.overrides ?? {})) if (!artboardIds.has(ab)) issues.push({ path: `scenes.${si}.flow.${node.id}.overrides.${ab}`, message: `Override for unknown artboard "${ab}"`, severity: "warning" });
      }
    }
    for (const { layer } of walkLayers(s.layers)) {
      dup(layer.id, `scenes.${si}.layers.${layer.id}`);
      for (const a of layer.animations ?? []) {
        if (a.kind !== "loop" && a.start + a.duration > s.duration + 1) {
          issues.push({ path: `scenes.${si}.layers.${layer.id}.animations.${a.id}`, message: `Animation ends after the scene (${a.start + a.duration} ms > ${s.duration} ms)`, severity: "warning" });
        }
      }
      if (layer.overrides) {
        for (const ab of Object.keys(layer.overrides)) {
          if (!doc.artboards.some((a) => a.id === ab)) issues.push({ path: `layers.${layer.id}.overrides.${ab}`, message: `Override for unknown artboard "${ab}"`, severity: "warning" });
        }
      }
    }
  });
  if (doc.globals) {
    if (doc.globals.id !== GLOBAL_SCENE_ID) issues.push({ path: "globals.id", message: `The global layers container must have the id "${GLOBAL_SCENE_ID}"`, severity: "error" });
    if (doc.globals.layout === "flow") issues.push({ path: "globals.layout", message: "Global layers are canvas layers", severity: "error" });
    dup(doc.globals.id, "globals");
    for (const { layer } of walkLayers(doc.globals.layers)) dup(layer.id, `globals.layers.${layer.id}`);
  }
  for (const assetId of referencedAssetIds(doc)) {
    if (!doc.assets[assetId]) issues.push({ path: `assets.${assetId}`, message: `Missing asset "${assetId}"`, severity: "error" });
  }
  for (const [key, a] of Object.entries(doc.assets)) if (a.id !== key) issues.push({ path: `assets.${key}`, message: "Asset key must equal its id", severity: "error" });
  const errors = issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, issues };
  return { ok: true, doc, issues };
}

/** JSON Schema (draft 2020-12) of the document — consumed by the PHP validator and MCP docs. */
export function documentJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(Document, { target: "draft-2020-12", unrepresentable: "any", io: "input" }) as Record<string, unknown>;
}

export const Schemas = { Document, Layer, Animation, Scene, AudioTrack, Asset, Artboard, Brand, Settings, FlowNode, FlowSection, Tokens, NodeStyle };
