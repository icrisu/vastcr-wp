import { __, sprintf } from "@wordpress/i18n";
import { create } from "zustand";
import type { VDocument, VLayer } from "@vastcr/engine/core";
import { findLayer, findNode } from "@vastcr/engine/core";
import { applyOperations, type VOperation } from "@vastcr/engine/ops";
import { api, ApiError, type ProjectFull } from "./api";

export type Mode = "design" | "animate" | "audio" | "responsive" | "preview";
export type LeftPanel = "layers" | "add" | "products" | "ai" | "sections" | "navigator" | "projects" | "design";
export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

/**
 * Accordion sections of the inspector: a layer's, then the ones shown when nothing is selected.
 * "type" is the layer's own one (Text, Image, Gradient flow...), "artboard" the scene's layout on a non-base artboard.
 */
export type InspectorSection = "type" | "layout" | "appearance" | "motion" | "scroll" | "interaction" | "link" | "a11y" | "scene" | "artboard" | "project" | "brand" | "artboards";

/** Accordion sections of the project editor's Add panel. */
export type AddGroup = "typography" | "media" | "products" | "elements" | "effects";

/** `label` is internal (never shown), so it stays untranslated. */
type HistoryEntry = { label: string; forward: VOperation[]; inverse: VOperation[]; key?: string; at: number };

type EditorState = {
  project: Omit<ProjectFull, "doc"> | null;
  doc: VDocument | null;
  revision: number;
  past: HistoryEntry[];
  future: HistoryEntry[];
  selection: string[];
  /** Animation selected on the timeline, on the one selected layer. Kept after it is deleted, so a second Delete doesn't take the layer. */
  animationId: string | null;
  /** Goes up on every selectAnimation, so selecting the same one again scrolls the inspector back to it. */
  animationFocus: number;
  /** Open section of the inspector. null = all closed, as after clicking a layer or the empty canvas. */
  inspectorSection: InspectorSection | null;
  setInspectorSection: (id: InspectorSection | null) => void;
  sceneId: string | null;
  artboardId: string | null;
  mode: Mode;
  /** The mode preview was opened from, restored on exit. */
  previewFrom: Mode;
  panel: LeftPanel;
  /** Open section of the Add panel, null = all closed. Kept here because adding an item switches to Layers, which unmounts the panel. */
  addGroup: AddGroup | null;
  setAddGroup: (g: AddGroup | null) => void;
  zoom: number | "fit";
  playhead: number;
  playing: boolean;
  /** Studio playback plays the project's audio tracks. Only for this session, never saved in the project. */
  sound: boolean;
  setSound: (on: boolean) => void;
  timelineOpen: boolean;
  editingTextId: string | null;
  saveState: SaveState;
  saveError: string | null;
  notice: { kind: "info" | "error" | "success"; text: string } | null;
  /** Page documents: a canvas (motion) section opened in the timeline editor. */
  motionSceneId: string | null;
  setMotionScene: (id: string | null) => void;

  load: (p: ProjectFull) => void;
  dispatch: (ops: VOperation[], label: string, opts?: { coalesce?: string }) => boolean;
  undo: () => void;
  redo: () => void;
  select: (ids: string[]) => void;
  selectAnimation: (layerId: string, animationId: string) => void;
  /** Selects a layer, or one of its animations, and shows the layer in the Layers panel. */
  selectFromTimeline: (layerId: string, animationId?: string) => void;
  setScene: (id: string) => void;
  setArtboard: (id: string) => void;
  setMode: (m: Mode) => void;
  exitPreview: () => void;
  setPanel: (p: LeftPanel) => void;
  setZoom: (z: number | "fit") => void;
  setPlayhead: (ms: number) => void;
  setPlaying: (p: boolean) => void;
  toggleTimeline: () => void;
  setEditingText: (id: string | null) => void;
  save: () => Promise<void>;
  publish: () => Promise<void>;
  notify: (kind: "info" | "error" | "success", text: string) => void;
};

const COALESCE_MS = 800;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** The save request in flight. Kept apart from saveState, which an edit made meanwhile turns to "dirty". */
let saving: Promise<void> | null = null;

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  doc: null,
  revision: 0,
  past: [],
  future: [],
  selection: [],
  animationId: null,
  animationFocus: 0,
  inspectorSection: null,
  setInspectorSection: (id) => set({ inspectorSection: id }),
  sceneId: null,
  artboardId: null,
  mode: "design",
  previewFrom: "design",
  panel: "layers",
  addGroup: null,
  setAddGroup: (g) => set({ addGroup: g }),
  zoom: "fit",
  playhead: 0,
  playing: false,
  sound: true,
  setSound: (on) => set({ sound: on }),
  timelineOpen: true,
  editingTextId: null,
  saveState: "saved",
  saveError: null,
  notice: null,
  motionSceneId: null,
  setMotionScene: (id) => set({ motionSceneId: id, sceneId: id ?? get().sceneId, selection: [], mode: "design", panel: id ? "layers" : "add" }),

  load: (p) => {
    const { doc, ...project } = p;
    set({
      project,
      doc,
      revision: p.revision,
      past: [],
      future: [],
      selection: [],
      motionSceneId: null,
      // Every project opens in Design, not in the mode the previous one was left in.
      mode: "design",
      previewFrom: "design",
      panel: doc.type === "page" ? "add" : "layers",
      sceneId: doc.scenes[0]?.id ?? null,
      artboardId: doc.artboards[0]?.id ?? null,
      playhead: 0,
      playing: false,
      saveState: "saved",
      saveError: null,
    });
  },

  dispatch: (ops, label, opts) => {
    const { doc, past } = get();
    if (!doc || !ops.length) return false;
    try {
      const { doc: next, inverse } = applyOperations(doc, ops);
      const last = past[past.length - 1];
      const now = Date.now();
      let nextPast: HistoryEntry[];
      if (opts?.coalesce && last && last.key === opts.coalesce && now - last.at < COALESCE_MS) {
        // Continuous gesture (drag, slider): keep the first inverse, extend forward.
        nextPast = [...past.slice(0, -1), { ...last, forward: [...last.forward, ...ops], at: now }];
      } else {
        nextPast = [...past, { label, forward: ops, inverse, key: opts?.coalesce, at: now }].slice(-200);
      }
      // Keep selection valid after deletes.
      const selection = get().selection.filter((id) => exists(next, id));
      set({ doc: next, past: nextPast, future: [], selection, saveState: "dirty" });
      scheduleSave(get);
      return true;
    } catch (err) {
      get().notify("error", err instanceof Error ? err.message : String(err));
      return false;
    }
  },

  undo: () => {
    const { doc, past, future } = get();
    const entry = past[past.length - 1];
    if (!doc || !entry) return;
    // Recompute the inverse of the coalesced forward ops against the earliest state.
    const { doc: prev } = applyOperations(doc, entry.inverse);
    set({ doc: prev, past: past.slice(0, -1), future: [...future, entry], saveState: "dirty", selection: get().selection.filter((id) => exists(prev, id)) });
    scheduleSave(get);
  },

  redo: () => {
    const { doc, past, future } = get();
    const entry = future[future.length - 1];
    if (!doc || !entry) return;
    const { doc: next, inverse } = applyOperations(doc, entry.forward);
    set({ doc: next, past: [...past, { ...entry, inverse }], future: future.slice(0, -1), saveState: "dirty" });
    scheduleSave(get);
  },

  // Clicking a layer, even the selected one, or outside any layer closes the inspector sections. Dragging a selected layer on the canvas doesn't select again.
  select: (ids) => set({ selection: ids, animationId: null, editingTextId: null, inspectorSection: null }),
  selectAnimation: (layerId, animationId) => set((s) => ({ selection: [layerId], animationId, animationFocus: s.animationFocus + 1, editingTextId: null, inspectorSection: "motion" })),
  selectFromTimeline: (layerId, animationId) => {
    if (animationId) get().selectAnimation(layerId, animationId);
    else get().select([layerId]);
    set({ panel: "layers" });
  },
  setScene: (id) => set({ sceneId: id, selection: [], playhead: 0, editingTextId: null }),
  setArtboard: (id) => set({ artboardId: id }),
  setMode: (m) => set((s) => ({ mode: m, playing: false, editingTextId: null, ...(m === "preview" ? { selection: [], previewFrom: s.mode === "preview" ? s.previewFrom : s.mode } : {}), ...(m === "animate" ? { inspectorSection: "motion" as const } : {}) })),
  exitPreview: () => get().setMode(get().previewFrom),
  setPanel: (p) => set({ panel: p }),
  setZoom: (z) => set({ zoom: z }),
  setPlayhead: (ms) => set({ playhead: Math.max(0, ms) }),
  setPlaying: (p) => set({ playing: p }),
  toggleTimeline: () => set((s) => ({ timelineOpen: !s.timelineOpen })),
  setEditingText: (id) => set({ editingTextId: id }),

  save: async () => {
    // One request at a time: each save needs the revision returned by the one before it.
    if (saving) {
      while (saving) await saving;
      if (get().saveState !== "dirty") return;
    }
    const { project, doc, revision, saveState } = get();
    if (!project || !doc || saveState === "conflict") return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    set({ saveState: "saving" });
    const request = async () => {
      try {
        const res = await api.saveProject(project.id, doc, revision);
        const now = get();
        if (now.project?.id !== project.id) return; // Another project was opened meanwhile.
        const stillSame = now.doc === doc;
        set({ revision: res.revision, saveState: stillSame ? "saved" : "dirty", saveError: null, project: { ...now.project, revision: res.revision, hasUnpublished: now.project.publishedRevision !== null } });
        if (!stillSame) scheduleSave(get);
      } catch (err) {
        if (get().project?.id !== project.id) return;
        if (err instanceof ApiError && err.status === 409) {
          set({ saveState: "conflict", saveError: err.message });
        } else {
          set({ saveState: "error", saveError: err instanceof Error ? err.message : __("Save failed", "vastcr") });
          scheduleSave(get, 5000);
        }
      }
    };
    saving = request().finally(() => {
      saving = null;
    });
    await saving;
  },

  publish: async () => {
    const { project } = get();
    if (!project) return;
    await get().save();
    if (get().saveState !== "saved") return;
    try {
      const res = await api.publishProject(project.id);
      set({ project: { ...project, status: "published", publishedRevision: res.publishedRevision, hasUnpublished: false } });
      get().notify("success", project.isPage ? __("Published. Your page is live.", "vastcr") : sprintf(__("Published. Embed it with the VASTCR block or %s", "vastcr"), res.shortcode));
    } catch (err) {
      get().notify("error", err instanceof Error ? err.message : __("Publish failed", "vastcr"));
    }
  },

  notify: (kind, text) => {
    set({ notice: { kind, text } });
    setTimeout(() => {
      if (get().notice?.text === text) set({ notice: null });
    }, kind === "error" ? 6000 : 3500);
  },
}));

/** A selectable id: canvas layer, flow node or flow section (scene). */
function exists(doc: VDocument, id: string): boolean {
  return !!findLayer(doc, id) || !!findNode(doc, id) || doc.scenes.some((s) => s.id === id && s.layout === "flow");
}

/** Replaces the whole document (restore a revision) as one undoable step. */
export function replaceDocOps(from: VDocument, to: VDocument): VOperation[] {
  const ops: VOperation[] = [];
  const fromIds = new Set(from.scenes.map((s) => s.id));
  const toIds = new Set(to.scenes.map((s) => s.id));
  for (const a of Object.values(to.assets)) ops.push({ op: "addAsset", asset: a });
  // Add or replace first (never scene-less), then delete, then order.
  for (const s of to.scenes) ops.push(fromIds.has(s.id) ? { op: "replaceScene", sceneId: s.id, scene: s } : { op: "addScene", scene: s });
  for (const s of from.scenes) if (!toIds.has(s.id)) ops.push({ op: "deleteScene", sceneId: s.id });
  to.scenes.forEach((s, i) => ops.push({ op: "reorderScene", sceneId: s.id, index: i }));
  ops.push({ op: "setTokens", tokens: to.tokens ?? null }, { op: "updateSettings", patch: to.settings }, { op: "setFonts", fonts: to.fonts });
  return ops;
}

function scheduleSave(get: () => EditorState, delay = 1200) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void get().save(), delay);
}

/** Convenience selectors. */
export function useDoc() {
  return useEditor((s) => s.doc);
}
export function currentScene(s: Pick<EditorState, "doc" | "sceneId">) {
  return s.doc?.scenes.find((x) => x.id === s.sceneId) ?? s.doc?.scenes[0] ?? null;
}
export function currentArtboard(s: Pick<EditorState, "doc" | "artboardId">) {
  return s.doc?.artboards.find((a) => a.id === s.artboardId) ?? s.doc?.artboards[0] ?? null;
}
export function selectedLayers(s: Pick<EditorState, "doc" | "selection">): VLayer[] {
  if (!s.doc) return [];
  return s.selection.map((id) => findLayer(s.doc!, id)?.layer).filter(Boolean) as VLayer[];
}
/** The selected layer holding the animation selected on the timeline, or null (none selected, or just deleted). */
export function selectedAnimationLayer(s: Pick<EditorState, "doc" | "selection" | "animationId">): VLayer | null {
  if (!s.animationId) return null;
  return selectedLayers(s).find((l) => l.animations?.some((a) => a.id === s.animationId)) ?? null;
}
