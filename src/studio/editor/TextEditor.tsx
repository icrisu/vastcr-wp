import { __ } from "@wordpress/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bold, Italic, Underline, Link2, Unlink, RemoveFormatting, Minus, Plus, MoveHorizontal } from "lucide-react";
import type { VArtboard, VLayer } from "@vastcr/engine/core";
import { baseArtboard, resolveFontSize } from "@vastcr/engine/core";
import { useEditor } from "../store";
import { textCss, cq } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";

type TextLayer = Extract<VLayer, { type: "text" }>;
type Run = TextLayer["paragraphs"][number]["runs"][number];

/**
 * In-place rich text editing. Runs keep their own formatting (bold, italic, underline,
 * colour, link); the floating toolbar edits the selection. On commit the DOM is read
 * back into runs by comparing each text node's computed style with the layer's own,
 * so it also understands whatever spans the browser inserted while editing.
 */
export function TextEditor({ layer, artboard }: { layer: TextLayer; artboard: VArtboard }) {
  const ref = useRef<HTMLDivElement>(null);
  const dispatch = useEditor((s) => s.dispatch);
  const setEditingText = useEditor((s) => s.setEditingText);
  const saved = useRef<Range | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    document.execCommand("styleWithCSS", false, "true");
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    const remember = () => {
      const s = window.getSelection();
      if (s?.rangeCount && el.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange();
      force((n) => n + 1);
    };
    // Clicking elsewhere on the stage reselects, which unmounts this editor before the
    // browser fires blur. Commit first, in the capture phase, while the DOM is intact.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (el.contains(t) || (t instanceof Element && t.closest(".st-rtb")))) return;
      commitRef.current();
    };
    document.addEventListener("selectionchange", remember);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("selectionchange", remember);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, []);

  const done = useRef(false);
  const commit = () => {
    const el = ref.current;
    if (!el || done.current) return;
    done.current = true;
    const paragraphs = readParagraphs(el);
    const changed = JSON.stringify(paragraphs) !== JSON.stringify(layer.paragraphs);
    if (changed && paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) {
      dispatch([{ op: "updateLayer", layerId: layer.id, patch: { paragraphs } }], "Edit text");
    }
    setEditingText(null);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  const doc = useEditor((s) => s.doc)!;
  const base = baseArtboard(doc);
  const fontSize = resolveFontSize(layer, layer.style.fontSize, base, artboard) * (base.width / artboard.width);
  const Tag = layer.tag as "div";
  return (
    <>
      <Tag
        ref={ref}
        className="vx-text st-texteditor"
        contentEditable
        suppressContentEditableWarning
        data-valign={layer.style.verticalAlign}
        style={{ ...(textCss({ ...layer.style, fontSize }, base, fontCategory) as React.CSSProperties), padding: layer.padding ? cq(layer.padding, base.width) : undefined, whiteSpace: "pre-wrap", outline: "none" }}
        onBlur={(e) => {
          // Clicks on the toolbar keep editing.
          if ((e.relatedTarget as HTMLElement | null)?.closest(".st-rtb")) return;
          commit();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          const mod = e.metaKey || e.ctrlKey;
          if (e.key === "Escape") (e.target as HTMLElement).blur();
          if (e.key === "Enter" && mod) (e.target as HTMLElement).blur();
          if (mod && ["b", "i", "u"].includes(e.key.toLowerCase())) {
            e.preventDefault();
            document.execCommand({ b: "bold", i: "italic", u: "underline" }[e.key.toLowerCase()]!);
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }}
      >
        {layer.paragraphs.map((p, i) => (
          <div key={i}>
            {p.runs.length === 1 && !p.runs[0].text ? "​" : p.runs.map((r, j) => <RunSpan key={j} run={r} />)}
          </div>
        ))}
      </Tag>
      {/* After the editable element: its ref must be attached when the toolbar measures it. */}
      <Toolbar layer={layer} editor={ref} saved={saved} onLeave={commit} />
    </>
  );
}

function RunSpan({ run }: { run: Run }) {
  const style: React.CSSProperties = {
    fontWeight: run.bold ? 700 : undefined,
    fontStyle: run.italic ? "italic" : undefined,
    textDecoration: run.underline || run.href ? "underline" : undefined,
    color: run.color,
  };
  return (
    <span style={style} data-href={run.href}>
      {run.text}
    </span>
  );
}

/* ───────── toolbar ───────── */

function Toolbar({ layer, editor, saved, onLeave }: { layer: TextLayer; editor: React.RefObject<HTMLDivElement | null>; saved: React.RefObject<Range | null>; onLeave: () => void }) {
  const dispatch = useEditor((s) => s.dispatch);
  const restore = () => {
    const r = saved.current;
    if (!r) return;
    editor.current?.focus();
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  };
  const exec = (cmd: string, value?: string) => {
    restore();
    document.execCommand(cmd, false, value);
  };
  const keep = (e: React.MouseEvent) => e.preventDefault(); // don't steal the selection
  const style = (patch: Partial<TextLayer["style"]>, label: string) => dispatch([{ op: "updateLayer", layerId: layer.id, patch: { style: patch } }], label, { coalesce: `rtb-${layer.id}-${label}` });
  // Fixed above the text box (portalled out of the scaled, clipped stage).
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = editor.current?.getBoundingClientRect();
      if (r) setPos({ left: Math.max(8, Math.min(window.innerWidth - 380, r.left)), top: r.top > 56 ? r.top - 44 : r.bottom + 8 });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [editor, layer.frame, layer.style.fontSize]);
  const linkAtSelection = (() => {
    const n = saved.current?.startContainer;
    const el = n instanceof Element ? n : n?.parentElement;
    return el?.closest<HTMLElement>("[data-href],a[href]") ?? null;
  })();
  if (!pos) return null;
  return createPortal(
    <div className="st-rtb" role="toolbar" aria-label={__("Text formatting", "vastcr")} style={{ left: pos.left, top: pos.top }} onMouseDown={keep} onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" aria-label={__("Bold (⌘B)", "vastcr")} title={__("Bold (⌘B)", "vastcr")} onClick={() => exec("bold")}>
        <Bold size={14} />
      </button>
      <button type="button" aria-label={__("Italic (⌘I)", "vastcr")} title={__("Italic (⌘I)", "vastcr")} onClick={() => exec("italic")}>
        <Italic size={14} />
      </button>
      <button type="button" aria-label={__("Underline (⌘U)", "vastcr")} title={__("Underline (⌘U)", "vastcr")} onClick={() => exec("underline")}>
        <Underline size={14} />
      </button>
      <label className="st-rtb__color" title={__("Text colour of the selection", "vastcr")}>
        <span style={{ background: layer.style.color }} />
        <input
          type="color"
          aria-label={__("Text colour", "vastcr")}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => exec("foreColor", e.target.value)}
          onBlur={(e) => {
            const to = e.relatedTarget as HTMLElement | null;
            if (!to || (!editor.current?.contains(to) && !to.closest(".st-rtb"))) onLeave();
          }}
        />
      </label>
      {linkAtSelection ? (
        <button
          type="button"
          aria-label={__("Remove link", "vastcr")}
          title={__("Remove link", "vastcr")}
          onClick={() => {
            linkAtSelection.removeAttribute("data-href");
            linkAtSelection.style.textDecoration = "";
            exec("unlink");
          }}
        >
          <Unlink size={14} />
        </button>
      ) : (
        <button
          type="button"
          aria-label={__("Link", "vastcr")}
          title={__("Link the selection", "vastcr")}
          onClick={() => {
            const url = window.prompt(__("Link to (https://…, /page, #section, mailto: or tel:)", "vastcr"), "https://");
            if (!url || !/^(https?:\/\/|\/|#|mailto:|tel:)/.test(url)) return;
            exec("createLink", url);
          }}
        >
          <Link2 size={14} />
        </button>
      )}
      <button type="button" aria-label={__("Clear formatting", "vastcr")} title={__("Clear formatting", "vastcr")} onClick={() => exec("removeFormat")}>
        <RemoveFormatting size={14} />
      </button>
      <span className="st-rtb__sep" />
      <button type="button" aria-label={__("Smaller text", "vastcr")} title={__("Smaller (whole layer)", "vastcr")} onClick={() => style({ fontSize: Math.max(4, Math.round(layer.style.fontSize * 0.92)) }, "Font size")}>
        <Minus size={13} />
      </button>
      <span className="st-rtb__val" title={__("Font size (px)", "vastcr")}>{Math.round(layer.style.fontSize)}</span>
      <button type="button" aria-label={__("Larger text", "vastcr")} title={__("Larger (whole layer)", "vastcr")} onClick={() => style({ fontSize: Math.min(800, Math.round(layer.style.fontSize * 1.08) + 1) }, "Font size")}>
        <Plus size={13} />
      </button>
      <button
        type="button"
        aria-label={__("Letter spacing", "vastcr")}
        title={__("Letter spacing: tighter / wider (Shift-click: tighter)", "vastcr")}
        onClick={(e) => style({ letterSpacing: Math.round(Math.min(2, Math.max(-0.5, layer.style.letterSpacing + (e.shiftKey ? -0.01 : 0.01))) * 1000) / 1000 }, "Letter spacing")}
      >
        <MoveHorizontal size={13} />
      </button>
    </div>,
    editor.current?.closest(".vastcr-app") ?? document.body,
  );
}

/* ───────── DOM → runs ───────── */

function toHex(rgb: string): string | undefined {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(rgb);
  if (!m) return undefined;
  const h = (n: string) => Number(n).toString(16).padStart(2, "0");
  const a = m[4] !== undefined && Number(m[4]) < 1 ? h(String(Math.round(Number(m[4]) * 255))) : "";
  return `#${h(m[1])}${h(m[2])}${h(m[3])}${a}`;
}

const sameFormat = (a: Run, b: Run) => !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && a.color === b.color && a.href === b.href;

/** Reads the edited DOM back into paragraphs of runs. */
export function readParagraphs(root: HTMLElement): TextLayer["paragraphs"] {
  const rootCs = getComputedStyle(root);
  const rootWeight = parseInt(rootCs.fontWeight, 10) || 400;
  const rootItalic = rootCs.fontStyle === "italic";
  const rootColor = toHex(rootCs.color);
  const formatOf = (el: HTMLElement): Omit<Run, "text"> => {
    const cs = getComputedStyle(el);
    const w = parseInt(cs.fontWeight, 10) || 400;
    let underline = false;
    let href: string | undefined;
    for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) {
      if (n.tagName === "U" || /underline/.test(n.style.textDecoration || n.style.textDecorationLine)) underline = true;
      href ??= n.getAttribute("data-href") ?? (n.tagName === "A" ? n.getAttribute("href") ?? undefined : undefined);
    }
    const color = toHex(cs.color);
    const run: Omit<Run, "text"> = {};
    if (w >= 600 && rootWeight < 600) run.bold = true;
    if (cs.fontStyle === "italic" && !rootItalic) run.italic = true;
    if (underline && !href) run.underline = true;
    if (color && color !== rootColor) run.color = color;
    if (href && /^(https?:\/\/|\/|#|mailto:|tel:)/.test(href)) run.href = href;
    return run;
  };

  const push = (line: Run[], run: Run) => {
    const last = line[line.length - 1];
    if (last && sameFormat(last, run)) last.text += run.text;
    else line.push(run);
  };
  /** Lines of a node: <br> and nested blocks break lines; a block's trailing <br> is only a placeholder. */
  const collect = (node: Node, lines: Run[][]) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/\u200b/g, "");
      if (text) push(lines[lines.length - 1], { text, ...formatOf(node.parentElement ?? root) });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === "BR") {
      if (node.nextSibling || !node.parentElement || !/^(DIV|P)$/.test(node.parentElement.tagName)) lines.push([]);
      return;
    }
    const block = /^(DIV|P)$/.test(node.tagName);
    if (block && lines[lines.length - 1].length) lines.push([]);
    node.childNodes.forEach((c) => collect(c, lines));
  };
  const paragraphs: Run[][] = [];
  let loose: Run[][] | null = null; // text typed straight into the root (before any block)
  root.childNodes.forEach((child) => {
    const isBlock = child instanceof HTMLElement && /^(DIV|P)$/.test(child.tagName);
    const lines: Run[][] = [[]];
    collect(child, lines);
    if (isBlock) {
      if (loose) paragraphs.push(...loose);
      loose = null;
      paragraphs.push(...lines);
    } else if (!loose) loose = lines;
    else {
      lines[0].forEach((r) => push(loose![loose!.length - 1], r));
      loose.push(...lines.slice(1));
    }
  });
  if (loose) paragraphs.push(...(loose as Run[][]));
  if (!paragraphs.length) paragraphs.push([]);
  return paragraphs.map((runs) => ({ runs: runs.length ? runs : [{ text: "" }] }));
}
