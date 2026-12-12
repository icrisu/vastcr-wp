import { __ } from "@wordpress/i18n";
import { useEditor, selectedLayers } from "../store";
import { groupOps, ungroupOps } from "./grouping";

type Notify = (k: "info" | "error" | "success", t: string) => void;

export function groupSelection(notify: Notify) {
  const s = useEditor.getState();
  const res = groupOps(s.doc!, s.selection);
  if ("error" in res) return notify("error", res.error);
  if (s.dispatch(res.ops, "Group")) s.select([res.groupId]);
}

export function ungroupSelection(notify: Notify) {
  const s = useEditor.getState();
  const sel = selectedLayers(s);
  if (sel.length !== 1) return notify("error", __("Select a group to ungroup.", "vastcr"));
  const res = ungroupOps(s.doc!, sel[0].id);
  if ("error" in res) return notify("error", res.error);
  if (s.dispatch(res.ops, "Ungroup")) {
    s.select(res.childIds);
    if (res.lostMotion) notify("info", __("The group’s own animation was removed; its layers keep theirs.", "vastcr"));
  }
}

