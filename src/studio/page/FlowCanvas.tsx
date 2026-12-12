import { __, sprintf } from "@wordpress/i18n";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, CornerLeftUp, GripVertical, Plus, Trash2, Clapperboard } from "lucide-react";
import type { VDocument, VFlowNode, VScene } from "@vastcr/engine/core";
import { findNode, isBox } from "@vastcr/engine/core";
import { flowCss, renderFlowSection, type FlowRenderContext } from "@vastcr/engine/render";
import { useEditor, currentArtboard } from "../store";
import { boot } from "../bootstrap";
import { StageView } from "../editor/StageView";
import { DRAG_MIME, getDrag, nodeLabel, setDrag, type DragPayload, type DropTarget } from "./blocks";
import { addSection, dropPayload } from "./actions";
import { productView, usePageData } from "./data";
import { SectionLibrary } from "./SectionLibrary";

const SCOPE = "vx-pstudio";

type Rect = { x: number; y: number; w: number; h: number };
type Drop = { target: DropTarget | null; sceneIndex?: number; line: Rect; box?: Rect };

function rel(el: Element, origin: DOMRect): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
}

/** The page editor's canvas: the real renderer's HTML at the artboard width, scaled to fit, with an interaction overlay. */
export function FlowCanvas() {
  const doc = useEditor((s) => s.doc)!;
  const artboard = useEditor(currentArtboard)!;
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const dispatch = useEditor((s) => s.dispatch);
  const products = usePageData((s) => s.products);
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(1200);
  const [rootH, setRootH] = useState(800);
  const [hover, setHover] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [library, setLibrary] = useState<{ index: number; x: number; y: number } | null>(null);
  const W = artboard.width;
  const scale = Math.min(1, avail / W);

  useEffect(() => {
    const vp = viewportRef.current;
    const root = rootRef.current;
    if (!vp || !root) return;
    const ro = new ResizeObserver(() => {
      setAvail(Math.max(200, vp.clientWidth - 96));
      setRootH(root.offsetHeight);
      setTick((t) => t + 1);
    });
    ro.observe(vp);
    ro.observe(root);
    return () => ro.disconnect();
  }, []);
  // Overlay positions depend on layout: recompute after every render that may move things.
  useLayoutEffect(() => setTick((t) => t + 1), [doc, artboard.id, scale]);
  useEffect(() => {
    // Images load late and change heights.
    const root = rootRef.current;
    if (!root) return;
    const on = () => setTick((t) => t + 1);
    root.addEventListener("load", on, true);
    return () => root.removeEventListener("load", on, true);
  }, []);

  const ctx: FlowRenderContext = useMemo(
    () => ({
      doc,
      scope: SCOPE,
      product: (id: number) => productView(products.get(id)),
      site: { name: boot().siteName, tagline: "", url: boot().siteUrl },
      embed: (projectId: number) => {
        const n = [...doc.scenes].flatMap((s) => (s.flow ? collect(s.flow.children) : [])).find((x) => x.type === "embed" && x.projectId === projectId) as Extract<VFlowNode, { type: "embed" }> | undefined;
        return `<div class="st-embed-ph"><span>▶</span><b>${escape(n?.title ?? __("VASTCR project", "vastcr"))}</b><small>${escape(sprintf(__("Embedded project #%d · plays on the website", "vastcr"), projectId))}</small></div>`;
      },
    }),
    [doc, products],
  );
  const css = useMemo(() => flowCss(doc, SCOPE), [doc]);

  const origin = () => frameRef.current!.getBoundingClientRect();
  const nodeEl = (id: string) => rootRef.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;

  // ── pointer ──
  const onMove = (e: React.MouseEvent) => {
    if (editing) return;
    const el = (e.target as Element).closest("[data-node]");
    setHover(el && rootRef.current?.contains(el) ? (el as HTMLElement).dataset.node! : null);
  };
  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("a, button, summary, input, textarea, label") && !editing) e.preventDefault();
    if (editing) return;
    const el = t.closest("[data-node]") as HTMLElement | null;
    if (el && rootRef.current?.contains(el)) select([el.dataset.node!]);
    else {
      const stage = t.closest("[data-scene-wrap]") as HTMLElement | null;
      select(stage ? [stage.dataset.sceneWrap!] : []);
    }
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    const el = (e.target as Element).closest("[data-node]") as HTMLElement | null;
    if (!el) {
      const stage = (e.target as Element).closest("[data-scene-wrap]") as HTMLElement | null;
      if (stage) useEditor.getState().setMotionScene(stage.dataset.sceneWrap!);
      return;
    }
    const id = el.dataset.node!;
    const hit = findNode(doc, id);
    if (!hit) return;
    if (hit.node.type === "text" || hit.node.type === "button") startEdit(el, hit.node);
  };

  // ── inline text editing (contentEditable on the rendered element) ──
  const startEdit = (el: HTMLElement, node: VFlowNode) => {
    if (node.type !== "text" && node.type !== "button") return;
    if (node.type === "text" && node.bind) return;
    setEditing(node.id);
    select([node.id]);
    el.contentEditable = "true";
    el.spellcheck = true;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    const finish = (commit: boolean) => {
      el.contentEditable = "false";
      el.removeEventListener("blur", onBlur);
      el.removeEventListener("keydown", onKey);
      setEditing(null);
      if (!commit) {
        setTick((t) => t + 1);
        return;
      }
      if (node.type === "button") {
        const label = el.innerText.trim().slice(0, 120);
        if (label && label !== node.label) dispatch([{ op: "updateNode", nodeId: node.id, patch: { label } }], "Edit text");
        else el.textContent = node.label;
        return;
      }
      const blocks = [...el.querySelectorAll<HTMLElement>(".vx-p")].map((p) => p.innerText);
      const raw = (blocks.length ? blocks : [el.innerText]).flatMap((t) => t.split(/\n{2,}/)).map((t) => t.replace(/\n/g, " ").trim());
      const texts = raw.filter((t, i) => t || i === 0);
      const before = node.paragraphs.map((p) => p.runs.map((r) => r.text).join(""));
      if (JSON.stringify(before) === JSON.stringify(texts)) return;
      const paragraphs = texts.map((t, i) => {
        const keep = node.paragraphs[Math.min(i, node.paragraphs.length - 1)].runs[0];
        const { text: _t, href: _h, ...fmt } = keep;
        return { runs: [{ ...fmt, text: t.slice(0, 5000) }] };
      });
      dispatch([{ op: "updateNode", nodeId: node.id, patch: { paragraphs } }], "Edit text");
    };
    const onBlur = () => finish(true);
    const onKey = (ev: KeyboardEvent) => {
      ev.stopPropagation();
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(false);
        el.blur();
      }
      if (ev.key === "Enter" && (node.type === "button" || ev.metaKey || ev.ctrlKey)) {
        ev.preventDefault();
        el.blur();
      }
    };
    el.addEventListener("blur", onBlur);
    el.addEventListener("keydown", onKey);
  };

  // ── drag and drop ──
  const computeDrop = useCallback(
    (x: number, y: number, p: DragPayload): Drop | null => {
      const root = rootRef.current;
      const o = frameRef.current?.getBoundingClientRect();
      if (!root || !o) return null;
      if (p.kind === "section") {
        const wraps = [...root.querySelectorAll<HTMLElement>(":scope > [data-scene-wrap]")];
        let index = wraps.length;
        for (let i = 0; i < wraps.length; i++) {
          const r = wraps[i].getBoundingClientRect();
          if (y < r.top + r.height / 2) {
            index = i;
            break;
          }
        }
        const ref = wraps[Math.min(index, wraps.length - 1)];
        const r = ref ? rel(ref, o) : { x: 0, y: 0, w: o.width, h: 0 };
        return { target: null, sceneIndex: index, line: { x: 0, y: index < wraps.length ? r.y : r.y + r.h, w: o.width, h: 0 } };
      }
      const under = document.elementFromPoint(x, y);
      let el = under?.closest("[data-node]") as HTMLElement | null;
      if (!el || !root.contains(el)) return null;
      if (p.kind === "node") {
        const dragged = nodeEl(p.nodeId);
        if (dragged && dragged.contains(el)) return null;
      }
      const isContainer = (e: HTMLElement) => e.classList.contains("vx-flow") || e.classList.contains("vx-f-container") || e.classList.contains("vx-f-stack") || e.classList.contains("vx-f-grid");
      let container: HTMLElement;
      let ref: HTMLElement | null = null;
      if (isContainer(el)) {
        const r = el.getBoundingClientRect();
        const edge = 10;
        const nearEdge = !el.classList.contains("vx-flow") && (y - r.top < edge || r.bottom - y < edge);
        if (nearEdge) {
          ref = el;
          container = el.parentElement!.closest("[data-node]") as HTMLElement;
        } else container = el;
      } else {
        ref = el;
        container = el.parentElement!.closest("[data-node]") as HTMLElement;
      }
      if (!container) return null;
      const kids = [...container.querySelectorAll<HTMLElement>(":scope > [data-node]")];
      const cs = getComputedStyle(container);
      const axis: "x" | "y" | "grid" = cs.display.includes("grid") ? "grid" : cs.display.includes("flex") && cs.flexDirection.startsWith("row") ? "x" : "y";
      const sceneEl = container.closest(".vx-flow") as HTMLElement;
      const parentId = container.classList.contains("vx-flow") ? null : container.dataset.node!;
      const sceneId = sceneEl.dataset.scene!;
      if (!kids.length) {
        const r = rel(container, o);
        return { target: { sceneId, parentId, index: 0 }, line: { x: r.x + 8, y: r.y + r.h / 2, w: r.w - 16, h: 0 }, box: r };
      }
      if (!ref) {
        // Closest child to the pointer.
        let best = kids[0];
        let bestD = Infinity;
        for (const k of kids) {
          const r = k.getBoundingClientRect();
          const dx = Math.max(r.left - x, 0, x - r.right);
          const dy = Math.max(r.top - y, 0, y - r.bottom);
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
        ref = best;
      }
      const i = kids.indexOf(ref);
      const r = ref.getBoundingClientRect();
      const horizontal = axis === "x" || (axis === "grid" && y >= r.top && y <= r.bottom);
      const before = horizontal ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
      const rr = rel(ref, o);
      const line = horizontal ? { x: before ? rr.x - 3 : rr.x + rr.w + 3, y: rr.y, w: 0, h: rr.h } : { x: rr.x, y: before ? rr.y - 3 : rr.y + rr.h + 3, w: rr.w, h: 0 };
      return { target: { sceneId, parentId, index: before ? i : i + 1 }, line, box: rel(container, o) };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onDragOver = (e: React.DragEvent) => {
    const p = getDrag();
    if (!p) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = p.kind === "node" ? "move" : "copy";
    setDrop(computeDrop(e.clientX, e.clientY, p));
  };
  const onDrop = (e: React.DragEvent) => {
    const p = getDrag();
    e.preventDefault();
    const d = drop ?? (p ? computeDrop(e.clientX, e.clientY, p) : null);
    setDrop(null);
    setDrag(null);
    if (!p || !d) return;
    if (p.kind === "section") addSection(p.presetId, d.sceneIndex);
    else if (d.target) void dropPayload(p, d.target);
  };

  // ── overlay geometry ──
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => {
    if (!frameRef.current || !rootRef.current) return null;
    const o = origin();
    const sel = selection[0] ? nodeEl(selection[0]) ?? rootRef.current.querySelector(`[data-scene-wrap="${CSS.escape(selection[0])}"]`) : null;
    const hov = hover && hover !== selection[0] ? nodeEl(hover) : null;
    const wraps = [...rootRef.current.querySelectorAll<HTMLElement>(":scope > [data-scene-wrap]")].map((w) => rel(w, o));
    return { sel: sel ? rel(sel, o) : null, hov: hov ? rel(hov, o) : null, wraps };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, selection, hover, editing]);

  const selected = selection[0] ?? null;
  const selHit = selected ? findNode(doc, selected) : null;
  const selScene = selected && !selHit ? doc.scenes.find((s) => s.id === selected) : null;
  const hoverHit = hover ? findNode(doc, hover) : null;

  const moveSel = (dir: -1 | 1) => {
    if (selHit) {
      const to = selHit.index + dir;
      if (to < 0 || to >= selHit.siblings.length) return;
      dispatch([{ op: "moveNode", nodeId: selHit.node.id, index: to }], "Move");
    } else if (selScene) {
      const i = doc.scenes.indexOf(selScene);
      if (i + dir < 0 || i + dir >= doc.scenes.length) return;
      dispatch([{ op: "reorderScene", sceneId: selScene.id, index: i + dir }], "Move section");
    }
  };

  return (
    <main className="st-canvas st-pcanvas" aria-label={__("Page canvas", "vastcr")}>
      <div className="st-pcanvas__viewport" ref={viewportRef} onClick={(e) => e.target === e.currentTarget && select([])}>
        <div className="st-pcanvas__frame" ref={frameRef} style={{ width: W * scale, height: rootH * scale }} data-artboard={artboard.preset}>
          <div
            ref={rootRef}
            className={`vx-root vx-pres-scroll vx-page ${SCOPE}`}
            style={{ width: W, transform: `scale(${scale})`, transformOrigin: "0 0" }}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onSubmit={(e) => e.preventDefault()}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrop(null)}
          >
            <style>{css}</style>
            {doc.scenes.map((scene) =>
              scene.layout === "flow" ? <FlowSection key={scene.id} scene={scene} ctx={ctx} /> : <MotionSection key={scene.id} doc={doc} scene={scene} artboardId={artboard.id} width={W} />,
            )}
            {!doc.scenes.length && <div className="st-pempty">{__("Add a section to start.", "vastcr")}</div>}
          </div>

          {/* overlay */}
          <div className="st-pov" aria-hidden>
            {geo?.hov && (
              <div className="st-pov__box st-pov__box--hover" style={box(geo.hov)}>
                <span className="st-pov__tag">{hoverHit ? nodeLabel(hoverHit.node) : sceneName(doc, hover!)}</span>
              </div>
            )}
            {geo?.sel && !editing && (
              <div className={`st-pov__box st-pov__box--sel${selScene ? " st-pov__box--section" : ""}`} style={box(geo.sel)}>
                <div className="st-pov__bar" style={{ pointerEvents: "auto" }}>
                  {selHit && (
                    <span
                      className="st-pov__grip"
                      draggable
                      title={__("Drag to move", "vastcr")}
                      onDragStart={(e) => {
                        setDrag({ kind: "node", nodeId: selHit.node.id });
                        e.dataTransfer.setData(DRAG_MIME, "node");
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setDrop(null);
                      }}
                    >
                      <GripVertical size={13} />
                    </span>
                  )}
                  <b>{selHit ? nodeLabel(selHit.node) : selScene ? sprintf(__("Section · %s", "vastcr"), selScene.name) : ""}</b>
                  {selHit && (
                    <button title={__("Select parent (Esc)", "vastcr")} onClick={() => select([selHit.parent?.id ?? selHit.scene.id])}>
                      <CornerLeftUp size={13} />
                    </button>
                  )}
                  <button title={__("Move up (⌥↑)", "vastcr")} onClick={() => moveSel(-1)}>
                    <ArrowUp size={13} />
                  </button>
                  <button title={__("Move down (⌥↓)", "vastcr")} onClick={() => moveSel(1)}>
                    <ArrowDown size={13} />
                  </button>
                  <button
                    title={__("Duplicate (⌘D)", "vastcr")}
                    onClick={() => (selHit ? dispatch([{ op: "duplicateNode", nodeId: selHit.node.id }], "Duplicate") : selScene && dispatch([{ op: "duplicateScene", sceneId: selScene.id }], "Duplicate section"))}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    title={__("Delete (⌫)", "vastcr")}
                    onClick={() => {
                      if (selHit) dispatch([{ op: "removeNode", nodeId: selHit.node.id }], "Delete");
                      else if (selScene && doc.scenes.length > 1) dispatch([{ op: "deleteScene", sceneId: selScene.id }], "Delete section");
                      select([]);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            )}
            {drop?.box && <div className="st-pov__box st-pov__box--drop" style={box(drop.box)} />}
            {drop && <div className={`st-pov__line${drop.line.h ? " st-pov__line--v" : ""}`} style={{ left: drop.line.x, top: drop.line.y, width: drop.line.w || 3, height: drop.line.h || 3 }} />}
            {/* + between sections */}
            {geo?.wraps.map((r, i) => (
              <button
                key={i}
                className="st-pov__add"
                style={{ top: r.y + r.h, pointerEvents: "auto" }}
                title={__("Add a section here", "vastcr")}
                onClick={(e) => {
                  const fr = frameRef.current!.getBoundingClientRect();
                  setLibrary({ index: i + 1, x: e.clientX - fr.left, y: r.y + r.h });
                }}
              >
                <Plus size={14} />
              </button>
            ))}
          </div>
          {library && (
            <div className="st-pov__lib" style={{ top: library.y + 18 }} onMouseLeave={() => setLibrary(null)}>
              <SectionLibrary
                compact
                onPick={(id) => {
                  addSection(id, library.index);
                  setLibrary(null);
                }}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

const FlowSection = memo(function FlowSection({ scene, ctx }: { scene: VScene; ctx: FlowRenderContext }) {
  const html = renderFlowSection(scene, ctx);
  return <div data-scene-wrap={scene.id} className="st-pwrap" dangerouslySetInnerHTML={{ __html: html }} />;
});

function MotionSection({ doc, scene, artboardId, width }: { doc: VDocument; scene: VScene; artboardId: string; width: number }) {
  const artboard = doc.artboards.find((a) => a.id === artboardId) ?? doc.artboards[0];
  const setMotionScene = useEditor((s) => s.setMotionScene);
  return (
    <div data-scene-wrap={scene.id} className="st-pwrap st-pwrap--motion">
      <StageView doc={doc} scene={scene} artboard={artboard} time={null} width={width} />
      <button className="st-pmotion" onClick={() => setMotionScene(scene.id)}>
        <Clapperboard size={14} /> {__("Edit motion section", "vastcr")}
      </button>
    </div>
  );
}

function box(r: Rect) {
  return { left: r.x, top: r.y, width: r.w, height: r.h };
}

function sceneName(doc: VDocument, id: string) {
  const s = doc.scenes.find((x) => x.id === id);
  return s ? sprintf(__("Section · %s", "vastcr"), s.name) : "";
}

function collect(nodes: VFlowNode[]): VFlowNode[] {
  return nodes.flatMap((n) => [n, ...(isBox(n) ? collect(n.children) : [])]);
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
