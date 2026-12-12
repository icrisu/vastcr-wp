import { __ } from "@wordpress/i18n";
import { useEffect, useMemo, useState } from "react";
import type { VFlowNode } from "@vastcr/engine/core";
import { findNode } from "@vastcr/engine/core";
import { useEditor } from "../store";
import { api } from "../api";
import { hasHighlightedText } from "../editor/clipboard";
import { TopBar } from "../editor/TopBar";
import { FlowCanvas } from "./FlowCanvas";
import { PageLeftPanel } from "./PageLeftPanel";
import { PageInspector } from "./PageInspector";
import { CommandPalette, type Command } from "./CommandPalette";
import { ExperimentDialog, PageSettingsDialog, SnapshotsDialog } from "./PageDialogs";
import { usePageData } from "./data";
import { cloneWithIds, insertionPoint, insertOps } from "./blocks";

export type PageDialog = "settings" | "experiment" | "snapshots" | "palette" | null;

let clipboard: VFlowNode | null = null;

/** Page editor: section library, drag and drop on the real rendered page, token-first inspector. */
export function PageEditor() {
  const [dialog, setDialog] = useState<PageDialog>(null);
  const load = usePageData((s) => s.load);
  const project = useEditor((s) => s.project);
  useEffect(() => {
    void load();
  }, [load]);
  usePageKeyboard(setDialog);

  const actions = useMemo<Command[]>(() => {
    const s = () => useEditor.getState();
    return [
      { id: "a:settings", group: __("Page", "vastcr"), label: __("Page settings · URL, SEO, layout", "vastcr"), run: () => setDialog("settings") },
      { id: "a:ab", group: __("Page", "vastcr"), label: __("A/B test", "vastcr"), run: () => setDialog("experiment") },
      { id: "a:history", group: __("Page", "vastcr"), label: __("Version history", "vastcr"), run: () => setDialog("snapshots") },
      { id: "a:publish", group: __("Page", "vastcr"), label: __("Publish", "vastcr"), run: () => void s().publish() },
      {
        id: "a:preview",
        group: __("Page", "vastcr"),
        label: __("Copy a shareable preview link", "vastcr"),
        run: async () => {
          const r = await api.previewLink(project!.id);
          await navigator.clipboard?.writeText(r.url).catch(() => undefined);
          s().notify("success", __("Preview link copied (valid 7 days).", "vastcr"));
        },
      },
      { id: "a:review", group: __("Page", "vastcr"), label: __("Review page quality", "vastcr"), run: () => s().setPanel("ai") },
      { id: "a:undo", group: __("Edit", "vastcr"), label: __("Undo", "vastcr"), hint: "⌘Z", run: () => s().undo() },
      { id: "a:redo", group: __("Edit", "vastcr"), label: __("Redo", "vastcr"), hint: "⇧⌘Z", run: () => s().redo() },
    ];
  }, [project]);

  return (
    <div className="st-editor st-editor--page" style={{ gridTemplateRows: "var(--st-topbar) 1fr 0" }}>
      <TopBar onPageDialog={setDialog} />
      <PageLeftPanel />
      <FlowCanvas />
      <PageInspector />
      {dialog === "settings" && <PageSettingsDialog onClose={() => setDialog(null)} />}
      {dialog === "experiment" && <ExperimentDialog onClose={() => setDialog(null)} />}
      {dialog === "snapshots" && <SnapshotsDialog onClose={() => setDialog(null)} />}
      {dialog === "palette" && <CommandPalette onClose={() => setDialog(null)} actions={actions} />}
    </div>
  );
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (document.querySelector(".st-dialog")) return true; // shortcuts must not act on the layers behind a dialog
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

function usePageKeyboard(setDialog: (d: PageDialog) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      if (!s.doc || s.motionSceneId) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "k") {
        e.preventDefault();
        setDialog("palette");
        return;
      }
      if (mod && k === "s") {
        e.preventDefault();
        void s.save();
        return;
      }
      if (isTyping(e)) return;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        s.redo();
        return;
      }
      const id = s.selection[0];
      if (!id) return;
      const hit = findNode(s.doc, id);
      const scene = !hit ? s.doc.scenes.find((x) => x.id === id) : null;
      if (e.key === "Escape") {
        s.select(hit ? [hit.parent?.id ?? hit.scene.id] : []);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (hit) s.dispatch([{ op: "removeNode", nodeId: id }], "Delete");
        else if (scene && s.doc.scenes.length > 1) s.dispatch([{ op: "deleteScene", sceneId: id }], "Delete section");
        s.select(hit?.parent ? [hit.parent.id] : []);
        return;
      }
      if (mod && k === "d") {
        e.preventDefault();
        if (hit) s.dispatch([{ op: "duplicateNode", nodeId: id }], "Duplicate");
        else if (scene) s.dispatch([{ op: "duplicateScene", sceneId: id }], "Duplicate section");
        return;
      }
      if (mod && k === "c" && hit) {
        if (hasHighlightedText()) return; // The browser copies the text.
        clipboard = JSON.parse(JSON.stringify(hit.node));
        s.notify("info", __("Copied", "vastcr"));
        return;
      }
      if (mod && k === "v" && clipboard) {
        e.preventDefault();
        const where = insertionPoint(s.doc, id, s.sceneId);
        const copy = cloneWithIds(clipboard);
        if (where && s.dispatch(insertOps(where, copy), "Paste")) s.select([copy.id]);
        return;
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        const d = e.key === "ArrowUp" ? -1 : 1;
        if (hit) {
          const to = hit.index + d;
          if (to >= 0 && to < hit.siblings.length) s.dispatch([{ op: "moveNode", nodeId: id, index: to }], "Move", { coalesce: `mv:${id}` });
        } else if (scene) {
          const i = s.doc.scenes.indexOf(scene);
          if (i + d >= 0 && i + d < s.doc.scenes.length) s.dispatch([{ op: "reorderScene", sceneId: id, index: i + d }], "Move section");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDialog]);
}
