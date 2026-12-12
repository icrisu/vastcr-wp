import { typeMeta } from "../projectTypes";
import { createInterpolateElement } from "@wordpress/element";
import { __, _n, sprintf, _x } from "@wordpress/i18n";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, ChevronRight, Clapperboard, Info, LayoutPanelTop, ListTree, PlusSquare, Search, ShoppingBag, Sparkles, Image as ImageIcon } from "lucide-react";
import type { VFlowNode } from "@vastcr/engine/core";
import { findNode, isBox } from "@vastcr/engine/core";
import { analyzeDocument } from "@vastcr/engine/analyze";
import { useEditor, type LeftPanel as Panel } from "../store";
import { boot } from "../bootstrap";
import { api } from "../api";
import { pickMedia } from "../media";
import { BLOCKS, GROUP_LABELS, DRAG_MIME, nodeLabel, setDrag, type DragPayload } from "./blocks";
import { addSection, dropPayload } from "./actions";
import { usePageData } from "./data";
import { SectionLibrary } from "./SectionLibrary";

const TABS: { key: Panel; label: string; icon: typeof PlusSquare }[] = [
  { key: "add", label: __("Add", "vastcr"), icon: PlusSquare },
  { key: "sections", label: __("Sections", "vastcr"), icon: LayoutPanelTop },
  { key: "navigator", label: __("Navigator", "vastcr"), icon: ListTree },
  { key: "products", label: __("Shop", "vastcr"), icon: ShoppingBag },
  { key: "projects", label: __("Projects", "vastcr"), icon: Clapperboard },
  { key: "ai", label: __("Review", "vastcr"), icon: Sparkles },
];

function dragProps(p: DragPayload) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setDrag(p);
      e.dataTransfer.setData(DRAG_MIME, p.kind);
      e.dataTransfer.effectAllowed = "copyMove";
    },
    onDragEnd: () => setDrag(null),
  };
}

export function PageLeftPanel() {
  const panel = useEditor((s) => s.panel);
  const setPanel = useEditor((s) => s.setPanel);
  const tabs = boot().woocommerce ? TABS : TABS.filter((t) => t.key !== "products");
  const active = tabs.some((t) => t.key === panel) ? panel : "add";
  return (
    <aside className="st-left" aria-label={__("Page panels", "vastcr")}>
      <div className="st-left__tabs" role="tablist">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.key} role="tab" aria-selected={active === t.key} className="st-tab" onClick={() => setPanel(t.key)} title={t.label}>
              <Icon />
              {active === t.key && <span>{t.label}</span>}
            </button>
          );
        })}
      </div>
      <div className="st-scroll">
        {active === "add" && <AddBlocks />}
        {active === "sections" && (
          <div className="st-section">
            <p className="st-hint" style={{ marginBottom: 10 }}>
              {__("Previewed in your brand. Click to add after the selection, or drag between sections.", "vastcr")}
            </p>
            <SectionLibrary
              onPick={(id) => {
                const s = useEditor.getState();
                const sel = s.selection[0];
                const hit = sel ? findNode(s.doc!, sel) : null;
                const at = hit ? s.doc!.scenes.indexOf(hit.scene) : sel ? s.doc!.scenes.findIndex((x) => x.id === sel) : -1;
                addSection(id, at >= 0 ? at + 1 : undefined);
              }}
            />
          </div>
        )}
        {active === "navigator" && <Navigator />}
        {active === "products" && <ShopPanel />}
        {active === "projects" && <ProjectsPanel />}
        {active === "ai" && <ReviewPanel />}
      </div>
    </aside>
  );
}

function AddBlocks() {
  const groups = ["Basic", "Layout", "Media", "Conversion"] as const;
  return (
    <>
      {groups.map((g) => (
        <div className="st-section" key={g}>
          <div className="st-section__head">
            <span className="st-section__title">{GROUP_LABELS[g]}</span>
          </div>
          <div className="st-blocks">
            {BLOCKS.filter((b) => b.group === g).map((b) => {
              const Icon = b.icon;
              return (
                <button key={b.key} className="st-block" title={b.hint ?? sprintf(__("%s: click or drag onto the page", "vastcr"), b.name)} {...dragProps({ kind: "block", key: b.key })} onClick={() => void dropPayload({ kind: "block", key: b.key }, null)}>
                  <Icon />
                  <span>{b.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="st-section">
        <div className="st-section__head">
          <span className="st-section__title">{__("Media library", "vastcr")}</span>
        </div>
        <button
          className="st-btn"
          style={{ width: "100%" }}
          onClick={async () => {
            const assets = await pickMedia({ type: "image", multiple: true, title: __("Add images", "vastcr") });
            for (const a of assets) await dropPayload({ kind: "asset", asset: a }, null);
          }}
        >
          <ImageIcon /> {__("Add images from the library", "vastcr")}
        </button>
      </div>
    </>
  );
}

function Navigator() {
  const doc = useEditor((s) => s.doc)!;
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const setMotionScene = useEditor((s) => s.setMotionScene);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setClosed((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const row = (n: VFlowNode, depth: number): React.ReactNode => (
    <div key={n.id}>
      <div
        className="st-layer"
        role="treeitem"
        aria-selected={selection.includes(n.id)}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => select([n.id])}
        {...dragProps({ kind: "node", nodeId: n.id })}
      >
        {isBox(n) ? (
          <button className="st-tree__caret" data-open={!closed.has(n.id)} onClick={(e) => (e.stopPropagation(), toggle(n.id))} aria-label={__("Toggle", "vastcr")}>
            <ChevronRight size={12} />
          </button>
        ) : (
          <span className="st-tree__caret" />
        )}
        <span className="st-layer__name">{nodeLabel(n)}</span>
      </div>
      {isBox(n) && !closed.has(n.id) && n.children.map((c) => row(c, depth + 1))}
    </div>
  );
  return (
    <div className="st-section" role="tree" aria-label={__("Page structure", "vastcr")}>
      {doc.scenes.map((s) => (
        <div key={s.id} style={{ marginBottom: 6 }}>
          <div className="st-layer st-layer--section" aria-selected={selection.includes(s.id)} onClick={() => select([s.id])} onDoubleClick={() => s.layout !== "flow" && setMotionScene(s.id)}>
            <span className="st-tree__caret" />
            <span className="st-layer__name">
              <b>{s.name}</b> <small style={{ color: "var(--st-faint)" }}>{s.layout === "flow" ? s.flow?.tag : _x("motion", "section type", "vastcr")}</small>
            </span>
          </div>
          {s.flow?.children.map((n) => row(n, 1))}
        </div>
      ))}
    </div>
  );
}

function ShopPanel() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Awaited<ReturnType<typeof api.products>>["items"]>([]);
  const remember = usePageData((s) => s.remember);
  useEffect(() => {
    const t = setTimeout(() => {
      api
        .products({ search: q, limit: 30 })
        .then((r) => {
          setItems(r.items);
          remember(r.items);
        })
        .catch(() => setItems([]));
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, remember]);
  return (
    <div className="st-section">
      <label className="st-inline" style={{ position: "relative", marginBottom: 10 }}>
        <Search size={13} style={{ position: "absolute", left: 9, color: "var(--st-faint)" }} />
        <input className="st-input" style={{ paddingLeft: 28 }} placeholder={__("Search products", "vastcr")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={__("Search products", "vastcr")} />
      </label>
      <p className="st-hint" style={{ marginBottom: 10 }}>
        {createInterpolateElement(__("Drag a product in as a card; hold <key/> while dropping for an add-to-cart button. Prices stay live.", "vastcr"), { key: <span className="st-kbd">⌥</span> })}
      </p>
      <div className="st-plist">
        {items.map((p) => (
          <div
            key={p.id}
            className="st-pitem"
            draggable
            onDragStart={(e) => {
              setDrag({ kind: "product", productId: p.id, as: e.altKey ? "add-to-cart" : "product-card" });
              e.dataTransfer.setData(DRAG_MIME, "product");
            }}
            onDragEnd={() => setDrag(null)}
          >
            {p.image ? <img src={p.image.src} alt="" /> : <span className="st-pitem__ph" />}
            <span className="st-pitem__body">
              <b>{p.title}</b>
              <small>{p.price}</small>
            </span>
            <span className="st-pitem__actions">
              <button className="st-btn st-btn--ghost st-icon-btn--sm" title={__("Add as product card", "vastcr")} onClick={() => void dropPayload({ kind: "product", productId: p.id, as: "product-card" }, null)}>
                <PlusSquare size={13} />
              </button>
              <button className="st-btn st-btn--ghost st-icon-btn--sm" title={__("Add-to-cart button", "vastcr")} onClick={() => void dropPayload({ kind: "product", productId: p.id, as: "add-to-cart" }, null)}>
                <ShoppingBag size={13} />
              </button>
            </span>
          </div>
        ))}
        {!items.length && <p className="st-hint">{__("No products found.", "vastcr")}</p>}
      </div>
    </div>
  );
}

function ProjectsPanel() {
  const projects = usePageData((s) => s.projects);
  return (
    <div className="st-section">
      <p className="st-hint" style={{ marginBottom: 10 }}>
        {__("Embed a slider, lookbook or any VASTCR project. It renders exactly like its shortcode and updates when you republish it.", "vastcr")}
      </p>
      <div className="st-plist">
        {projects.map((p) => (
          <div key={p.id} className="st-pitem" {...dragProps({ kind: "embed", projectId: p.id, title: p.title })}>
            <span className="st-pitem__ph">
              <Clapperboard size={14} />
            </span>
            <span className="st-pitem__body">
              <b>{p.title}</b>
              <small>
                {typeMeta(p.type).name} · {p.status === "published" ? __("live", "vastcr") : __("draft, publish it to show on the site", "vastcr")}
              </small>
            </span>
            <span className="st-pitem__actions">
              <button className="st-btn st-btn--ghost st-icon-btn--sm" title={__("Embed", "vastcr")} onClick={() => void dropPayload({ kind: "embed", projectId: p.id, title: p.title }, null)}>
                <PlusSquare size={13} />
              </button>
            </span>
          </div>
        ))}
        {!projects.length && <p className="st-hint">{__("No other projects yet.", "vastcr")}</p>}
      </div>
    </div>
  );
}

function ReviewPanel() {
  const doc = useEditor((s) => s.doc)!;
  const select = useEditor((s) => s.select);
  const report = useMemo(() => analyzeDocument(doc), [doc]);
  const icon = { error: AlertCircle, warning: AlertTriangle, info: Info };
  return (
    <div className="st-section">
      <div className="st-score" data-good={report.score >= 85}>
        <b>{report.score}</b>
        <span>
          {__("Page quality", "vastcr")}
          <small>{report.findings.length ? sprintf(_n("%d suggestion", "%d suggestions", report.findings.length, "vastcr"), report.findings.length) : __("Looks great", "vastcr")}</small>
        </span>
      </div>
      {report.findings.map((f) => {
        const Icon = icon[f.severity];
        return (
          <button key={f.id} className="st-finding" data-sev={f.severity} onClick={() => f.nodeId ? select([f.nodeId]) : f.sceneId && select([f.sceneId])}>
            <Icon size={14} />
            <span>
              {f.message}
              {f.fix && <small>{f.fix}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
