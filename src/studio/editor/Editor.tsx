import { __, _n, sprintf } from "@wordpress/i18n";
import { useEffect, useState } from "react";
import { api } from "../api";
import { releaseAudio } from "../audioPlayback";
import { useEditor, currentScene, selectedLayers, selectedAnimationLayer } from "../store";
import { TopBar } from "./TopBar";
import { LeftPanel } from "./LeftPanel";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { Timeline } from "./Timeline";
import { navigate } from "../App";
import { PageEditor } from "../page/PageEditor";
import type { VAsset, VLayer } from "@vastcr/engine/core";
import { dropHighlightOnPress, hasHighlightedText, readLayers, writeLayers } from "./clipboard";
import { groupSelection, ungroupSelection } from "./groupActions";
import { newId } from "@vastcr/engine/core";
import type { VOperation } from "@vastcr/engine/ops";

let clipboard: VLayer[] = [];

export function Editor({ projectId }: { projectId: number }) {
  const load = useEditor((s) => s.load);
  const doc = useEditor((s) => s.doc);
  const loadedId = useEditor((s) => s.project?.id);
  const mode = useEditor((s) => s.mode);
  const timelineOpen = useEditor((s) => s.timelineOpen);
  const notify = useEditor((s) => s.notify);
  const motionSceneId = useEditor((s) => s.motionSceneId);
  const [error, setError] = useState<string | null>(null);
  /** The store still holds the last opened project: reopening it must wait for the fresh copy, not show the old one first. */
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api
      .getProject(projectId)
      .then((p) => {
        load(p);
        setLoaded(true);
      })
      .catch((e) => setError(e.message));
  }, [projectId, load]);

  useEffect(() => releaseAudio, [projectId]);

  // Warn before leaving with unsaved changes; flush save on hide.
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      const s = useEditor.getState().saveState;
      if (s === "dirty" || s === "saving" || s === "error") {
        e.preventDefault();
        void useEditor.getState().save();
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, []);

  useKeyboard(notify);

  if (error) {
    return (
      <div className="st-loading">
        <div style={{ textAlign: "center" }}>
          <p style={{ color: "var(--st-danger)", marginBottom: 14 }}>{error}</p>
          <button className="st-btn" onClick={() => navigate("/")}>
            {__("Back to projects", "vastcr")}
          </button>
        </div>
      </div>
    );
  }
  if (!doc || !loaded || loadedId !== projectId) {
    return (
      <div className="st-loading">
        <div className="st-spinner" />
      </div>
    );
  }
  if (doc.type === "page" && !motionSceneId) return <PageEditor />;
  return (
    <div className="st-editor" data-mode={mode} style={{ gridTemplateRows: `var(--st-topbar) 1fr ${mode === "preview" ? "0" : timelineOpen ? "var(--st-timeline)" : "40px"}` }}>
      <TopBar />
      <LeftPanel />
      <Canvas />
      <Inspector />
      {mode !== "preview" && <Timeline />}
    </div>
  );
}

function isTyping(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  if (document.querySelector(".st-dialog")) return true; // shortcuts must not act on the layers behind a dialog
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

function useKeyboard(notify: (k: "info" | "error" | "success", t: string) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      if (!s.doc) return;
      if (s.doc.type === "page" && !s.motionSceneId) return; // The page editor has its own shortcuts.
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void s.save();
        return;
      }
      if (isTyping(e)) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
        return;
      }
      const sel = selectedLayers(s);
      const scene = currentScene(s);
      if (e.key === " " && s.mode !== "design") {
        e.preventDefault();
        s.setPlaying(!s.playing);
        return;
      }
      if (e.key === "Escape") {
        if (s.mode === "preview") s.exitPreview();
        else s.select([]);
        return;
      }
      if (!scene) return;
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        s.select(scene.layers.map((l) => l.id));
        return;
      }
      if (!sel.length) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (s.animationId) {
          // A timeline bar is selected: delete that animation, never its layer.
          const layer = selectedAnimationLayer(s);
          if (layer?.locked) notify("info", __("Unlock the layer to delete its animation.", "vastcr"));
          else if (layer) s.dispatch([{ op: "removeAnimation", layerId: layer.id, animationId: s.animationId }], "Remove animation");
          return;
        }
        s.dispatch(sel.map((l) => ({ op: "deleteLayer", layerId: l.id }) as VOperation), sel.length > 1 ? "Delete layers" : "Delete layer");
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const ids = sel.map(() => newId("l"));
        if (s.dispatch(sel.map((l, i) => ({ op: "duplicateLayer", layerId: l.id, newId: ids[i] }) as VOperation), "Duplicate")) s.select(ids);
        return;
      }
      if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection(notify);
        else groupSelection(notify);
        return;
      }
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const ab = s.artboardId && s.artboardId !== s.doc.artboards[0].id ? s.artboardId : undefined;
        s.dispatch(
          sel.filter((l) => !l.locked).map((l) => {
            const f = (ab && l.overrides?.[ab]) || l.frame;
            return { op: "updateLayer", layerId: l.id, artboardId: ab, patch: { frame: { x: (f.x ?? l.frame.x) + dx, y: (f.y ?? l.frame.y) + dy } } } as VOperation;
          }),
          "Nudge",
          { coalesce: "nudge" },
        );
      }
    };
    // Copy/paste go through the system clipboard (the layers with their assets), so
    // layers paste between projects and tabs; the in-memory copy covers blocked clipboards.
    const onCopy = (e: ClipboardEvent) => {
      const s = useEditor.getState();
      if (!s.doc || isTyping(e) || (s.doc.type === "page" && !s.motionSceneId)) return;
      if (hasHighlightedText()) return; // The browser copies the text.
      const sel = selectedLayers(s);
      if (!sel.length) return;
      clipboard = JSON.parse(JSON.stringify(sel));
      const assets = Object.fromEntries([...layerAssetIds(sel)].filter((id) => s.doc!.assets[id]).map((id) => [id, s.doc!.assets[id]]));
      if (e.clipboardData) writeLayers(e.clipboardData, sel, assets);
      e.preventDefault();
      notify("info", sprintf(_n("%d layer copied", "%d layers copied", sel.length, "vastcr"), sel.length));
    };
    const onPaste = (e: ClipboardEvent) => {
      const s = useEditor.getState();
      const scene = currentScene(s);
      if (!s.doc || !scene || isTyping(e) || (s.doc.type === "page" && !s.motionSceneId)) return;
      // Nothing of ours on the system clipboard: fall back to the in-memory copy.
      const { layers, assets } = readLayers(e.clipboardData) ?? { layers: clipboard, assets: {} as Record<string, VAsset> };
      if (!layers.length) return;
      e.preventDefault();
      const pasted = layers.map((l) => reIdLayer(l));
      const missing = Object.values(assets).filter((a) => !s.doc!.assets[a.id]);
      const ops = [...missing.map((asset) => ({ op: "addAsset", asset }) as VOperation), ...pasted.map((l) => ({ op: "addLayer", sceneId: scene.id, layer: { ...l, frame: { ...l.frame, x: l.frame.x + 24, y: l.frame.y + 24 } } }) as VOperation)];
      if (s.dispatch(ops, "Paste")) s.select(pasted.map((l) => l.id));
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    document.addEventListener("pointerdown", dropHighlightOnPress, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("pointerdown", dropHighlightOnPress, true);
    };
  }, [notify]);
}

/** Every asset a set of layers references (any depth: groups, fills, galleries, effects). */
function layerAssetIds(layers: VLayer[]): Set<string> {
  const ids = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (/^(assetId|posterAssetId|imageAssetId)$/.test(k) && typeof x === "string") ids.add(x);
      else if (k === "assetIds" && Array.isArray(x)) x.forEach((a) => typeof a === "string" && ids.add(a));
      else walk(x);
    }
  };
  walk(layers);
  return ids;
}



function reIdLayer(l: VLayer): VLayer {
  const copy = JSON.parse(JSON.stringify(l)) as VLayer;
  const walk = (x: VLayer) => {
    (x as { id: string }).id = newId("l");
    if (x.type === "group") x.children.forEach(walk);
  };
  walk(copy);
  return copy;
}
