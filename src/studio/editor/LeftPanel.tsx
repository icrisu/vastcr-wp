import { useEffect, useMemo, useState } from "react";
import {
  Layers,
  PlusSquare,
  Image as ImageIcon,
  ShoppingBag,
  Sparkles,
  Type,
  Square,
  Circle,
  Minus,
  MousePointerClick,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Film,
  Crosshair,
  LayoutGrid,
  Search,
  AlertTriangle,
  AlertCircle,
  Info,
  Group,
  Shapes,
  Wand2,
  Waves,
  TextCursorInput,
  GalleryHorizontal,
  SplitSquareHorizontal,
  Globe,
  ArrowDownToLine,
} from "lucide-react";
import type { VLayer, VAsset } from "@vastcr/engine/core";
import { GLOBAL_SCENE_ID } from "@vastcr/engine/schema";
import { analyzeDocument } from "@vastcr/engine/analyze";
import type { VOperation } from "@vastcr/engine/ops";
import { useEditor, currentArtboard, currentScene, type LeftPanel as Panel } from "../store";
import { TEXT_PRESETS, EFFECT_LABELS, makeButton, makeEffect, makeGallery, makeHotspot, makeImage, makeProductCard, makeShape, makeText, makeVideo, sceneH } from "./factory";
import { Accordion, Section } from "../ui/Accordion";
import { pickMedia } from "../media";
import { api, type Product } from "../api";
import { boot } from "../bootstrap";
import { fontStack } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";

const TABS: { key: Panel; label: string; icon: typeof Layers }[] = [
  { key: "layers", label: "Layers", icon: Layers },
  { key: "add", label: "Add", icon: PlusSquare },
  { key: "ai", label: "Review", icon: Sparkles },
];

export function LeftPanel() {
  const panel = useEditor((s) => s.panel);
  const setPanel = useEditor((s) => s.setPanel);
  return (
    <aside className="st-left" aria-label="Project panels">
      <div className="st-left__tabs" role="tablist">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.key} role="tab" aria-selected={panel === t.key} className="st-tab" onClick={() => setPanel(t.key)} title={t.label}>
              <Icon />
              {panel === t.key && <span>{t.label}</span>}
            </button>
          );
        })}
      </div>
      <div className="st-scroll">
        {panel === "layers" && <LayersPanel />}
        {panel === "add" && <AddPanel />}
        {panel === "ai" && <ReviewPanel />}
      </div>
    </aside>
  );
}

export function layerIcon(l: VLayer) {
  switch (l.type) {
    case "text":
      return Type;
    case "image":
      return ImageIcon;
    case "video":
      return Film;
    case "shape":
      return Shapes;
    case "button":
      return MousePointerClick;
    case "hotspot":
      return Crosshair;
    case "product-card":
      return ShoppingBag;
    case "gallery":
      return LayoutGrid;
    case "effect":
      return Wand2;
    case "group":
      return Group;
  }
}

function LayersPanel() {
  const doc = useEditor((s) => s.doc)!;
  const scene = useEditor(currentScene)!;
  const globals = doc.globals?.layers ?? [];
  if (!scene.layers.length && !globals.length) {
    return (
      <div className="st-panel-pad">
        <p className="st-hint">This scene is empty. Use the Add tab to place text, media, shapes or products.</p>
      </div>
    );
  }
  return (
    <div className="st-panel-pad">
      {globals.length > 0 && (
        <>
          <p className="st-label" title="Shown above every scene; their motion plays once">
            <Globe size={11} /> On every scene
          </p>
          <LayerList layers={globals} scope="global" sceneId={scene.id} />
          <p className="st-label" style={{ marginTop: 12 }}>
            {scene.name}
          </p>
        </>
      )}
      <LayerList layers={scene.layers} scope="scene" sceneId={scene.id} />
      <p className="st-hint" style={{ marginTop: 12 }}>
        Drag to reorder · double-click to rename · Shift-click to multi-select
      </p>
    </div>
  );
}

function LayerList({ layers, scope, sceneId }: { layers: VLayer[]; scope: "scene" | "global"; sceneId: string }) {
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const dispatch = useEditor((s) => s.dispatch);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Topmost layer first (render order is bottom → top).
  const ordered = [...layers].reverse();
  return (
    <div role="listbox" aria-label={scope === "global" ? "Global layers" : "Layers"} aria-multiselectable>
      {ordered.map((l) => {
        const Icon = layerIcon(l);
        const selected = selection.includes(l.id);
        return (
          <div
            key={l.id}
            role="option"
            aria-selected={selected}
            className="st-layer"
            data-hidden={l.hidden ? "true" : undefined}
            data-dragover={drag && over === l.id && drag !== l.id && layers.some((x) => x.id === drag) ? (layers.findIndex((x) => x.id === drag) < layers.findIndex((x) => x.id === l.id) ? "above" : "below") : undefined}
            draggable
            onDragStart={() => setDrag(l.id)}
            onDragEnd={() => (setDrag(null), setOver(null))}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(l.id);
            }}
            onDragLeave={() => setOver((o) => (o === l.id ? null : o))}
            onDrop={() => {
              if (drag && drag !== l.id && layers.some((x) => x.id === drag)) {
                const targetIndex = layers.findIndex((x) => x.id === l.id);
                dispatch([{ op: "reorderLayer", layerId: drag, index: targetIndex }], "Reorder");
              }
              setDrag(null);
              setOver(null);
            }}
            onClick={(e) => select(e.shiftKey ? (selected ? selection.filter((x) => x !== l.id) : [...selection, l.id]) : [l.id])}
            onDoubleClick={() => setRenaming(l.id)}
          >
            <span className="st-layer__icon">
              <Icon />
            </span>
            {renaming === l.id ? (
              <input
                className="st-input"
                style={{ height: 24 }}
                autoFocus
                defaultValue={l.name}
                aria-label="Layer name"
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== l.name) dispatch([{ op: "updateLayer", layerId: l.id, patch: { name: v.slice(0, 300) } }], "Rename layer");
                  setRenaming(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <span className="st-layer__name">{l.name}</span>
            )}
            <span className="st-layer__actions">
              <button
                className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm"
                aria-label={scope === "global" ? "Move to this scene only" : "Show on every scene"}
                title={scope === "global" ? "Move to this scene only" : "Show on every scene (logo, menu, call to action)"}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch([{ op: "moveLayerToScene", layerId: l.id, sceneId: scope === "global" ? sceneId : GLOBAL_SCENE_ID }], scope === "global" ? "Move to scene" : "Show on every scene");
                }}
              >
                {scope === "global" ? <ArrowDownToLine size={13} /> : <Globe size={13} />}
              </button>
              <button
                className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm"
                aria-label={l.hidden ? "Show layer" : "Hide layer"}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch([{ op: "updateLayer", layerId: l.id, patch: { hidden: !l.hidden } }], l.hidden ? "Show" : "Hide");
                }}
              >
                {l.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
              <button
                className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm"
                aria-label={l.locked ? "Unlock layer" : "Lock layer"}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch([{ op: "updateLayer", layerId: l.id, patch: { locked: !l.locked } }], l.locked ? "Unlock" : "Lock");
                }}
              >
                {l.locked ? <Lock size={13} /> : <Unlock size={13} />}
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function useInsert() {
  const doc = useEditor((s) => s.doc)!;
  const sceneId = useEditor((s) => s.sceneId);
  const artboard = useEditor(currentArtboard)!;
  const dispatch = useEditor((s) => s.dispatch);
  const select = useEditor((s) => s.select);
  const setPanel = useEditor((s) => s.setPanel);
  const scene = useEditor(currentScene)!;
  const h = sceneH(doc, sceneId, artboard);
  return {
    doc,
    artboard,
    h,
    insert(layer: VLayer, assets: VAsset[] = []) {
      const ops: VOperation[] = [...assets.filter((a) => !doc.assets[a.id]).map((a) => ({ op: "addAsset", asset: a }) as VOperation), { op: "addLayer", sceneId: scene.id, layer }];
      if (dispatch(ops, `Add ${layer.name}`)) {
        select([layer.id]);
        setPanel("layers");
      }
    },
  };
}

function AddPanel() {
  const { doc, artboard, h, insert } = useInsert();
  const canUpload = boot().user.canUpload;
  const open = useEditor((s) => s.addGroup);
  const setOpen = useEditor((s) => s.setAddGroup);
  return (
    <Accordion open={open} onChange={setOpen}>
      <Section id="typography" title="Typography" icon={Type}>
        {TEXT_PRESETS.map((p) => (
          <button key={p.key} className="st-textpreset" onClick={() => insert(makeText(doc, artboard, h, p.key))}>
            <span
              style={{
                fontFamily: fontStack(p.style.fontFamily, fontCategory(p.style.fontFamily)),
                fontSize: Math.min(28, Math.max(12, p.style.fontSize / 4.2)),
                fontWeight: p.style.fontWeight,
                letterSpacing: `${p.style.letterSpacing ?? 0}em`,
                textTransform: (p.style as { transform?: "uppercase" }).transform,
                fontStyle: (p.style as { italic?: boolean }).italic ? "italic" : undefined,
                lineHeight: 1.15,
                display: "block",
              }}
            >
              {p.label}
            </span>
          </button>
        ))}
      </Section>
      <Section id="media" title="Media" icon={ImageIcon}>
        <AssetsPanel />
      </Section>
      {boot().woocommerce && (
        <Section id="products" title="Woo products" icon={ShoppingBag}>
          <ProductsPanel />
        </Section>
      )}
      <Section id="elements" title="Elements" icon={Shapes}>
        <div className="st-tiles">
          <button className="st-tile" onClick={() => insert(makeShape(doc, artboard, h, "rect"))}>
            <Square /> Rectangle
          </button>
          <button className="st-tile" onClick={() => insert(makeShape(doc, artboard, h, "ellipse"))}>
            <Circle /> Ellipse
          </button>
          <button className="st-tile" onClick={() => insert(makeShape(doc, artboard, h, "line"))}>
            <Minus /> Line
          </button>
          <button className="st-tile" onClick={() => insert(makeButton(doc, artboard, h))}>
            <MousePointerClick /> Button
          </button>
          <button className="st-tile" onClick={() => insert(makeHotspot(doc, artboard, h))}>
            <Crosshair /> Hotspot
          </button>
          {canUpload && (
            <>
              <button
                className="st-tile"
                onClick={async () => {
                  const [a] = await pickMedia({ type: "image", title: "Add an image" });
                  if (a) insert(makeImage(doc, artboard, h, a), [a]);
                }}
              >
                <ImageIcon /> Image
              </button>
              <button
                className="st-tile"
                onClick={async () => {
                  const [a] = await pickMedia({ type: "video", title: "Add a video" });
                  if (a) insert(makeVideo(doc, artboard, h, a), [a]);
                }}
              >
                <Film /> Video
              </button>
              <button
                className="st-tile"
                onClick={async () => {
                  const list = await pickMedia({ type: "image", multiple: true, title: "Choose gallery images" });
                  if (list.length) insert(makeGallery(doc, artboard, h, list.slice(0, 60)), list.slice(0, 60));
                }}
              >
                <LayoutGrid /> Gallery
              </button>
            </>
          )}
        </div>
      </Section>
      <Section id="effects" title="Effects" icon={Wand2}>
        <div className="st-tiles">
          <button className="st-tile" title="Snow, dust, bokeh, confetti, rain, embers or stars" onClick={() => insert(makeEffect(doc, artboard, h, "particles"))}>
            <Sparkles /> {EFFECT_LABELS.particles}
          </button>
          <button className="st-tile" title="A slowly moving colour field" onClick={() => insert(makeEffect(doc, artboard, h, "gradientFlow"))}>
            <Waves /> {EFFECT_LABELS.gradientFlow}
          </button>
          <button className="st-tile" title="An endless line of text" onClick={() => insert(makeEffect(doc, artboard, h, "marquee"))}>
            <TextCursorInput /> {EFFECT_LABELS.marquee}
          </button>
          {canUpload && (
            <>
              <button
                className="st-tile"
                title="An endless strip of images"
                onClick={async () => {
                  const list = await pickMedia({ type: "image", multiple: true, title: "Choose filmstrip images" });
                  if (list.length) insert(makeEffect(doc, artboard, h, "filmstrip", list.slice(0, 40)), list.slice(0, 40));
                }}
              >
                <GalleryHorizontal /> {EFFECT_LABELS.filmstrip}
              </button>
              <button
                className="st-tile"
                title="Drag to compare two images"
                onClick={async () => {
                  const list = await pickMedia({ type: "image", multiple: true, title: "Choose the before and after images (2)" });
                  if (list.length >= 2) insert(makeEffect(doc, artboard, h, "beforeAfter", list.slice(0, 2)), list.slice(0, 2));
                  else if (list.length) useEditor.getState().notify("error", "Choose two images: before, then after.");
                }}
              >
                <SplitSquareHorizontal /> {EFFECT_LABELS.beforeAfter}
              </button>
            </>
          )}
        </div>
      </Section>
    </Accordion>
  );
}

/** Media used in the project, in the Add panel. */
function AssetsPanel() {
  const { doc, artboard, h, insert } = useInsert();
  const assets = Object.values(doc.assets).filter((a) => a.kind === "image" || a.kind === "video");
  return (
    <>
      {boot().user.canUpload && (
        <button
          className="st-btn st-btn--primary"
          style={{ width: "100%", marginBottom: 12 }}
          onClick={async () => {
            const picked = await pickMedia({ multiple: true, title: "Add media to the project" });
            for (const a of picked) insert(a.kind === "video" ? makeVideo(doc, artboard, h, a) : makeImage(doc, artboard, h, a), [a]);
          }}
        >
          <ImageIcon /> Add from Media Library
        </button>
      )}
      {assets.length === 0 ? (
        <p className="st-hint">Media used in this project appears here. Everything stays in your WordPress Media Library.</p>
      ) : (
        <div className="st-thumbs">
          {assets.map((a) => (
            <button key={a.id} className="st-thumb" title="Add to scene" onClick={() => insert(a.kind === "video" ? makeVideo(doc, artboard, h, a) : makeImage(doc, artboard, h, a))}>
              {a.kind === "video" ? <video src={a.src} muted /> : <img src={a.src} alt={a.alt ?? ""} loading="lazy" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Live WooCommerce products, in the Add panel. */
function ProductsPanel() {
  const { doc, artboard, h, insert } = useInsert();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Product[] | null>(null);
  const notify = useEditor((s) => s.notify);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .products({ search: q, limit: 24 })
        .then((r) => alive && setItems(r.items))
        .catch((e) => notify("error", e.message));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, notify]);
  return (
    <>
      <label className="st-inline" style={{ position: "relative", marginBottom: 10 }}>
        <Search size={13} style={{ position: "absolute", left: 9, color: "var(--st-faint)" }} />
        <input className="st-input" style={{ paddingLeft: 28 }} placeholder="Search products" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {items === null ? (
        <div className="st-spinner" style={{ margin: "20px auto" }} />
      ) : items.length === 0 ? (
        <p className="st-hint">No published products found.</p>
      ) : (
        <div className="st-thumbs">
          {items.map((p) => (
            <ProductThumb key={p.id} p={p} onCard={() => { const { layer, asset } = makeProductCard(doc, artboard, h, p); insert(layer, asset ? [asset] : []); }} onHotspot={() => insert(makeHotspot(doc, artboard, h, p))} />
          ))}
        </div>
      )}
      <p className="st-hint" style={{ marginTop: 12 }}>
        Product cards and hotspots always show the live price and link on your site.
      </p>
    </>
  );
}

function ProductThumb({ p, onCard, onHotspot }: { p: Product; onCard: () => void; onHotspot: () => void }) {
  const [menu, setMenu] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <button className="st-thumb" style={{ width: "100%" }} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={`Insert ${p.title}`}>
        {p.image ? <img src={p.image.src} alt="" loading="lazy" /> : null}
        <span className="st-thumb__label">
          <b>{p.title}</b>
          {p.price}
        </span>
      </button>
      {menu && (
        <div style={{ position: "absolute", inset: 6, display: "flex", flexDirection: "column", justifyContent: "center", gap: 6, background: "rgba(11,11,16,.86)", borderRadius: 8, padding: 8 }}>
          <button className="st-btn" onClick={onCard}>
            Product card
          </button>
          <button className="st-btn" onClick={onHotspot}>
            Hotspot
          </button>
        </div>
      )}
    </div>
  );
}

function ReviewPanel() {
  const doc = useEditor((s) => s.doc)!;
  const select = useEditor((s) => s.select);
  const setScene = useEditor((s) => s.setScene);
  const setArtboard = useEditor((s) => s.setArtboard);
  const report = useMemo(() => analyzeDocument(doc), [doc]);
  const cloud = boot().cloud;
  const sevIcon = { error: AlertCircle, warning: AlertTriangle, info: Info };
  return (
    <div className="st-panel-pad">
      <div className="st-ai-card">
        <div className="st-inline" style={{ justifyContent: "space-between" }}>
          <span className="st-section__title">Design score</span>
          <span style={{ fontSize: 22, fontWeight: 750, color: report.score >= 85 ? "var(--st-success)" : report.score >= 65 ? "var(--st-warning)" : "var(--st-danger)" }}>{report.score}</span>
        </div>
        <p className="st-hint" style={{ marginTop: 4 }}>
          Checks contrast, typography, layout, responsive behaviour, motion timing, accessibility and media.
        </p>
      </div>
      {report.findings.length === 0 ? (
        <p className="st-hint">No issues found. Looks polished.</p>
      ) : (
        report.findings.map((f) => {
          const Icon = sevIcon[f.severity];
          return (
            <div
              key={f.id}
              className="st-issue"
              data-sev={f.severity}
              role="button"
              tabIndex={0}
              style={{ cursor: f.layerId ? "pointer" : undefined }}
              onClick={() => {
                if (f.sceneId) setScene(f.sceneId);
                if (f.artboardId) setArtboard(f.artboardId);
                if (f.layerId) setTimeout(() => select([f.layerId!]), 0);
              }}
            >
              <Icon />
              <div>
                <div>{f.message}</div>
                {f.fix && <div className="st-hint">{f.fix}</div>}
              </div>
            </div>
          );
        })
      )}
      <div className="st-ai-card" style={{ marginTop: 14 }}>
        <span className="st-section__title">AI Creative Director</span>
        {cloud.connected ? (
          <>
            <p className="st-hint" style={{ margin: "6px 0 8px" }}>
              In Claude or ChatGPT (with VASTCR connected), ask for example:
            </p>
            <div className="st-copybox">“Improve the visual hierarchy of the VASTCR project “{doc.meta.title}” and make the motion more cinematic.”</div>
          </>
        ) : (
          <p className="st-hint" style={{ marginTop: 6 }}>
            Connect this site to VASTCR Cloud in Settings to let Claude or ChatGPT refine this project with you.
          </p>
        )}
      </div>
    </div>
  );
}
