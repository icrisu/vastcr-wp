import { useEffect, useRef } from "react";
import type { VArtboard, VLayer } from "@vastcr/engine/core";
import { baseArtboard, resolveFontSize } from "@vastcr/engine/core";
import { useEditor } from "../store";
import { textCss, cq } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";

type TextLayer = Extract<VLayer, { type: "text" }>;

/**
 * In-place text editing. Paragraph structure is preserved (one line per paragraph);
 * run-level formatting of an edited paragraph collapses to its first run's style.
 */
export function TextEditor({ layer, artboard }: { layer: TextLayer; artboard: VArtboard }) {
  const ref = useRef<HTMLDivElement>(null);
  const dispatch = useEditor((s) => s.dispatch);
  const setEditingText = useEditor((s) => s.setEditingText);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, []);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const lines = el.innerText.replace(/\n$/, "").split("\n");
    const paragraphs = lines.map((text, i) => {
      const src = layer.paragraphs[i] ?? layer.paragraphs[layer.paragraphs.length - 1];
      const first = src.runs[0];
      if (src.runs.map((r) => r.text).join("") === text) return src;
      return { runs: [{ ...first, text }] };
    });
    const changed = JSON.stringify(paragraphs) !== JSON.stringify(layer.paragraphs);
    if (changed && paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) {
      dispatch([{ op: "updateLayer", layerId: layer.id, patch: { paragraphs } }], "Edit text");
    }
    setEditingText(null);
  };

  const doc = useEditor((s) => s.doc)!;
  const base = baseArtboard(doc);
  const fontSize = resolveFontSize(layer, layer.style.fontSize, base, artboard) * (base.width / artboard.width);
  const Tag = layer.tag as "div";
  return (
    <Tag
      ref={ref}
      className="vx-text st-texteditor"
      contentEditable
      suppressContentEditableWarning
      data-valign={layer.style.verticalAlign}
      style={{ ...(textCss({ ...layer.style, fontSize }, base, fontCategory) as React.CSSProperties), padding: layer.padding ? cq(layer.padding, base.width) : undefined, whiteSpace: "pre-wrap", outline: "none" }}
      onBlur={commit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.target as HTMLElement).blur();
      }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }}
    >
      {layer.paragraphs.map((p, i) => (
        <div key={i}>{p.runs.map((r) => r.text).join("") || "​"}</div>
      ))}
    </Tag>
  );
}
