import { useEffect, useState } from "react";
import { api } from "../api";
import { useEditor, currentScene, selectedLayers } from "../store";
import { TopBar } from "./TopBar";
import { LeftPanel } from "./LeftPanel";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { Timeline } from "./Timeline";
import { navigate } from "../App";
import { PageEditor } from "../page/PageEditor";
import type { VLayer } from "@vastcr/engine/core";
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

  useEffect(() => {
    api
      .getProject(projectId)
      .then(load)
      .catch((e) => setError(e.message));
  }, [projectId, load]);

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
            Back to projects
          </button>
        </div>
      </div>
    );
  }
  if (!doc || loadedId !== projectId) {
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

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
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
        if (s.mode === "preview") s.setMode("design");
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
        s.dispatch(sel.map((l) => ({ op: "deleteLayer", layerId: l.id }) as VOperation), sel.length > 1 ? "Delete layers" : "Delete layer");
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const ids = sel.map(() => newId("l"));
        if (s.dispatch(sel.map((l, i) => ({ op: "duplicateLayer", layerId: l.id, newId: ids[i] }) as VOperation), "Duplicate")) s.select(ids);
        return;
      }
      if (mod && e.key.toLowerCase() === "c") {
        clipboard = JSON.parse(JSON.stringify(sel));
        notify("info", sel.length > 1 ? `${sel.length} layers copied` : "Layer copied");
        return;
      }
      if (mod && e.key.toLowerCase() === "v" && clipboard.length) {
        e.preventDefault();
        const pasted = clipboard.map((l) => reIdLayer(l));
        if (s.dispatch(pasted.map((l) => ({ op: "addLayer", sceneId: scene.id, layer: { ...l, frame: { ...l.frame, x: l.frame.x + 24, y: l.frame.y + 24 } } }) as VOperation), "Paste")) s.select(pasted.map((l) => l.id));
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
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notify]);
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
