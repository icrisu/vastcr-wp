import { typeMeta } from "../projectTypes";
import { __, sprintf } from "@wordpress/i18n";
import { blockTypeLabel, valueLabel } from "../labels";
import { createInterpolateElement } from "@wordpress/element";
import { useState, type ReactNode } from "react";
import { Monitor, RotateCcw, Plus, Trash2, Wand2, Link2, Image as ImageIcon } from "lucide-react";
import type { VDocument, VFill, VFlowNode, VNodeStyle, VScene, VTokens } from "@vastcr/engine/core";
import { PRESET_LABELS, findNode, isBox, parseTokenRef, tokenRef } from "@vastcr/engine/core";
import { tokensFromBrand } from "@vastcr/engine/build";
import type { VOperation } from "@vastcr/engine/ops";
import { useEditor, currentArtboard } from "../store";
import { ColorField, Field, NumField, Seg } from "../ui/fields";
import { FONTS } from "../../shared/fonts";
import { api } from "../api";
import { pickMedia } from "../media";
import { nodeLabel, styleState } from "./blocks";
import { usePageData } from "./data";

type Target = { id: string; kind: "node"; node: VFlowNode } | { id: string; kind: "section"; scene: VScene };

function useTarget(): Target | null {
  const doc = useEditor((s) => s.doc)!;
  const id = useEditor((s) => s.selection[0] ?? null);
  if (!id) return null;
  const hit = findNode(doc, id);
  if (hit) return { id, kind: "node", node: hit.node };
  const scene = doc.scenes.find((s) => s.id === id && s.layout === "flow" && s.flow);
  return scene ? { id, kind: "section", scene } : null;
}

export function PageInspector() {
  const t = useTarget();
  const doc = useEditor((s) => s.doc)!;
  const motionScene = useEditor((s) => s.selection[0] && doc.scenes.find((x) => x.id === s.selection[0] && x.layout !== "flow"));
  return (
    <aside className="st-right" aria-label={__("Inspector", "vastcr")}>
      <div className="st-scroll">
        {t ? <TargetInspector key={t.id} t={t} /> : motionScene ? <MotionSectionInfo scene={motionScene} /> : <DesignPanel />}
      </div>
    </aside>
  );
}

function MotionSectionInfo({ scene }: { scene: VScene }) {
  const setMotionScene = useEditor((s) => s.setMotionScene);
  return (
    <div className="st-section">
      <div className="st-section__head">
        <span className="st-section__title">{__("Motion section", "vastcr")}</span>
      </div>
      <p className="st-hint" style={{ marginBottom: 12 }}>
        {sprintf(__("“%s” is a cinematic canvas section: free positioning, keyframes and scroll-linked motion.", "vastcr"), scene.name)}
      </p>
      <button className="st-btn st-btn--primary" style={{ width: "100%" }} onClick={() => setMotionScene(scene.id)}>
        {__("Edit in the motion editor", "vastcr")}
      </button>
    </div>
  );
}

// ───────────────────────── helpers ─────────────────────────

function useStyleEditor(t: Target) {
  const doc = useEditor((s) => s.doc)!;
  const artboard = useEditor(currentArtboard)!;
  const dispatch = useEditor((s) => s.dispatch);
  const target = t.kind === "node" ? t.node : t.scene.flow!;
  const st = styleState(target, doc, artboard.id);
  const set = (patch: Record<string, unknown>, coalesce?: string) =>
    dispatch([{ op: "updateNodeStyle", targetId: t.id, style: patch, ...(st.isBase ? {} : { artboardId: artboard.id }) }], "Style", coalesce ? { coalesce: `${t.id}:${coalesce}` } : undefined);
  const reset = (keys: string[]) => dispatch([{ op: "updateNodeStyle", targetId: t.id, artboardId: artboard.id, style: Object.fromEntries(keys.map((k) => [k, null])) }], "Reset override");
  return { s: st.effective, overridden: st.overridden, isBase: st.isBase, artboard, set, reset };
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="st-section">
      <div className="st-section__head">
        <span className="st-section__title">{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

/** Marks a field overridden on the current breakpoint (click the dot to reset it). */
function Ov({ k, ed, children }: { k: string | string[]; ed: ReturnType<typeof useStyleEditor>; children: ReactNode }) {
  const keys = Array.isArray(k) ? k : [k];
  const on = keys.some((x) => ed.overridden.has(x));
  return (
    <div className="st-ov" data-on={on}>
      {children}
      {on && <button className="st-ov__dot" title={sprintf(__("Overridden on %s. Click to reset", "vastcr"), ed.artboard.name)} onClick={() => ed.reset(keys)} />}
    </div>
  );
}

function tokenKeys(doc: VDocument, group: keyof VTokens): string[] {
  return Object.keys((doc.tokens?.[group] as Record<string, unknown>) ?? {});
}

/** A value from a token group, or a custom number. */
function TokenNumber({ label, value, group, onChange, min = 0, max = 400 }: { label: string; value: unknown; group: "space" | "text" | "radius"; onChange: (v: number | string | null) => void; min?: number; max?: number }) {
  const doc = useEditor((s) => s.doc)!;
  const keys = tokenKeys(doc, group);
  const ref = parseTokenRef(value);
  const resolved = ref ? Number((doc.tokens?.[group] as Record<string, number> | undefined)?.[ref.key] ?? 0) : typeof value === "number" ? value : null;
  return (
    <div className="st-tnum">
      <select className="st-select" aria-label={sprintf(__("%s token", "vastcr"), label)} value={ref ? ref.key : value === undefined ? "" : "custom"} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "custom" ? (resolved ?? 0) : tokenRef(group, e.target.value))}>
        <option value="">{__("None", "vastcr")}</option>
        {keys.map((k) => (
          <option key={k} value={k}>
            {k} · {(doc.tokens?.[group] as Record<string, number>)[k]}
          </option>
        ))}
        <option value="custom">{__("Custom", "vastcr")}</option>
      </select>
      {!ref && value !== undefined && <NumField label={label.slice(0, 1)} title={label} value={resolved ?? 0} min={min} max={max} onChange={(v) => onChange(v)} />}
    </div>
  );
}

/** Names of the colour tokens. */
const COLOR_LABELS: Record<string, string> = { primary: __("Primary", "vastcr"), "on-primary": __("On primary", "vastcr"), secondary: __("Secondary", "vastcr"), accent: __("Accent", "vastcr"), background: __("Background", "vastcr"), surface: __("Surface", "vastcr"), text: __("Text", "vastcr"), muted: __("Muted text", "vastcr"), border: __("Lines", "vastcr") };

function TokenColor({ label, value, onChange, allowNone = true }: { label: string; value: string | undefined; onChange: (v: string | null) => void; allowNone?: boolean }) {
  const doc = useEditor((s) => s.doc)!;
  const colors = doc.tokens?.color ?? {};
  const ref = parseTokenRef(value);
  return (
    <div className="st-tcolor">
      <div className="st-swatches" role="radiogroup" aria-label={label}>
        {allowNone && <button className="st-sw st-sw--none" aria-checked={value === undefined} role="radio" title={__("Inherit", "vastcr")} onClick={() => onChange(null)} />}
        {Object.entries(colors).map(([k, c]) => (
          <button key={k} role="radio" aria-checked={ref?.key === k} className="st-sw" style={{ background: c }} title={COLOR_LABELS[k] ?? k} onClick={() => onChange(tokenRef("color", k))} />
        ))}
      </div>
      {!ref && value !== undefined && <ColorField label={label} value={value} onChange={onChange} />}
      {(ref || value === undefined) && (
        <button className="st-linkbtn" onClick={() => onChange(ref ? (colors[ref.key] ?? "#000000") : "#111111")}>
          {__("Custom colour…", "vastcr")}
        </button>
      )}
    </div>
  );
}

function Text({ label, value, onChange, multiline, placeholder }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  const [v, setV] = useState(value);
  const commit = () => v !== value && onChange(v);
  return (
    <Field label={label}>
      {multiline ? (
        <textarea className="st-textarea" rows={3} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />
      ) : (
        <input className="st-input" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      )}
    </Field>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="st-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

const plain = (paras: { runs: { text: string }[] }[]) => paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n\n");
const toParas = (t: string) => (t.trim() ? t.split(/\n{2,}/) : [""]).map((p) => ({ runs: [{ text: p.slice(0, 5000) }] }));

// ───────────────────────── target inspector ─────────────────────────

function TargetInspector({ t }: { t: Target }) {
  const doc = useEditor((s) => s.doc)!;
  const dispatch = useEditor((s) => s.dispatch);
  const ed = useStyleEditor(t);
  const node = t.kind === "node" ? t.node : null;
  const isContainer = t.kind === "section" || (node && isBox(node));
  const update = (patch: Record<string, unknown>, label = "Edit") => node && dispatch([{ op: "updateNode", nodeId: node.id, patch }], label);
  const [tab, setTab] = useState<"content" | "style" | "layout">(isContainer ? "layout" : "content");

  return (
    <>
      <div className="st-insp-head">
        <div>
          <small>{t.kind === "section" ? __("Section", "vastcr") : blockTypeLabel(node!.type)}</small>
          <b>{t.kind === "section" ? t.scene.name : nodeLabel(node!)}</b>
        </div>
      </div>
      <div className="st-bpchip" data-base={ed.isBase}>
        <Monitor size={13} />
        {ed.isBase ? (
          <span>
            {createInterpolateElement(__("Editing <b>all screens</b>", "vastcr"), { b: <b /> })}
          </span>
        ) : (
          <span>
            {createInterpolateElement(__("Editing <screen/> & smaller", "vastcr"), { screen: <b>{ed.artboard.name}</b> })}
          </span>
        )}
        {!ed.isBase && ed.overridden.size > 0 && (
          <button className="st-linkbtn" onClick={() => ed.reset([...ed.overridden])} title={__("Remove every override on this screen size", "vastcr")}>
            <RotateCcw size={11} /> {sprintf(__("Reset %d", "vastcr"), ed.overridden.size)}
          </button>
        )}
      </div>
      <div className="st-insp-tabs" role="tablist">
        {(isContainer ? (["layout", "style", "content"] as const) : (["content", "style", "layout"] as const)).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {k === "content" ? __("Content", "vastcr") : k === "style" ? __("Style", "vastcr") : __("Layout", "vastcr")}
          </button>
        ))}
      </div>

      {tab === "content" && (
        <>
          {t.kind === "section" && <SectionContent scene={t.scene} />}
          {node && <NodeContent node={node} update={update} doc={doc} />}
          {node && (node.type === "text" || node.type === "image" || isBox(node)) && (
            <Section title={__("Link", "vastcr")}>
              <LinkEditor value={node.link} onChange={(link) => update({ link: link ?? null }, "Link")} />
            </Section>
          )}
          {node && (
            <Section title={__("Entrance motion", "vastcr")}>
              <MotionEditor node={node} update={update} />
            </Section>
          )}
        </>
      )}
      {tab === "layout" && <LayoutTab t={t} ed={ed} />}
      {tab === "style" && <StyleTab t={t} ed={ed} />}
    </>
  );
}

function SectionContent({ scene }: { scene: VScene }) {
  const dispatch = useEditor((s) => s.dispatch);
  const f = scene.flow!;
  return (
    <Section title={__("Section", "vastcr")}>
      <Text label={__("Name", "vastcr")} value={scene.name} onChange={(name) => name.trim() && dispatch([{ op: "updateScene", sceneId: scene.id, patch: { name: name.trim().slice(0, 300) } }], "Rename section")} />
      <div className="st-row">
        <Field label={__("Landmark", "vastcr")}>
          <select className="st-select" value={f.tag} onChange={(e) => dispatch([{ op: "updateScene", sceneId: scene.id, patch: { flow: { tag: e.target.value } } }], "Section tag")}>
            {["section", "header", "main", "aside", "nav", "footer"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Text label={__("Anchor (#id)", "vastcr")} value={f.anchor ?? ""} placeholder="features" onChange={(v) => {
          const a = v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^[^a-z]+/, "").slice(0, 60);
          dispatch([{ op: "updateScene", sceneId: scene.id, patch: { flow: { anchor: a || null } } }], "Anchor");
        }} />
      </div>
    </Section>
  );
}

function LinkEditor({ value, onChange }: { value?: { href: string; newTab?: boolean }; onChange: (v: { href: string; newTab?: boolean } | null) => void }) {
  return (
    <>
      <Text label={__("URL", "vastcr")} value={value?.href ?? ""} placeholder="https://… or /page or #section" onChange={(href) => onChange(href.trim() ? { href: href.trim(), newTab: value?.newTab } : null)} />
      {value && <Toggle label={__("Open in a new tab", "vastcr")} checked={!!value.newTab} onChange={(newTab) => onChange({ ...value, newTab })} />}
    </>
  );
}

const PRESETS = ["fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "zoomOut", "blurIn", "revealLeft", "revealUp", "rotateIn"] as const;

function MotionEditor({ node, update }: { node: VFlowNode; update: (p: Record<string, unknown>, l?: string) => void }) {
  const m = node.motion;
  return (
    <>
      <select className="st-select" value={m?.preset ?? ""} onChange={(e) => update({ motion: e.target.value ? { preset: e.target.value, duration: m?.duration ?? 700, delay: m?.delay ?? 0, easing: m?.easing ?? "easeOutCubic", intensity: m?.intensity ?? 1 } : null }, "Motion")}>
        <option value="">{__("None", "vastcr")}</option>
        {PRESETS.map((p) => (
          <option key={p} value={p}>
            {PRESET_LABELS[p]}
          </option>
        ))}
      </select>
      {m && (
        <div className="st-row" style={{ marginTop: 8 }}>
          <NumField label="D" title={__("Duration (ms)", "vastcr")} value={m.duration} min={100} max={5000} step={50} onChange={(v, c) => c && update({ motion: { duration: v } }, "Motion")} />
          <NumField label="⏱" title={__("Delay (ms)", "vastcr")} value={m.delay} min={0} max={5000} step={50} onChange={(v, c) => c && update({ motion: { delay: v } }, "Motion")} />
        </div>
      )}
    </>
  );
}

function NodeContent({ node, update, doc }: { node: VFlowNode; update: (p: Record<string, unknown>, l?: string) => void; doc: VDocument }) {
  const products = usePageData((s) => s.products);
  const projects = usePageData((s) => s.projects);
  switch (node.type) {
    case "text":
      return (
        <Section title={__("Text", "vastcr")}>
          <div className="st-row">
            <Field label={__("Element", "vastcr")}>
              <select className="st-select" value={node.tag} onChange={(e) => update({ tag: e.target.value }, "Heading level")}>
                {["h1", "h2", "h3", "h4", "h5", "h6", "p", "blockquote", "span"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label={__("Live data", "vastcr")}>
              <select className="st-select" value={node.bind ? `${node.bind.source}.${node.bind.field}` : ""} onChange={(e) => {
                const [source, field] = e.target.value.split(".");
                update({ bind: e.target.value ? { source, field } : null }, "Binding");
              }}>
                <option value="">{__("Static text", "vastcr")}</option>
                <optgroup label={__("Page product", "vastcr")}>
                  <option value="product.title">{__("Product name", "vastcr")}</option>
                  <option value="product.price">{__("Price", "vastcr")}</option>
                  <option value="product.regularPrice">{__("Regular price", "vastcr")}</option>
                  <option value="product.shortDescription">{__("Short description", "vastcr")}</option>
                  <option value="product.sku">{__("SKU", "vastcr")}</option>
                </optgroup>
                <optgroup label={__("Site", "vastcr")}>
                  <option value="site.name">{__("Site name", "vastcr")}</option>
                  <option value="site.tagline">{__("Tagline", "vastcr")}</option>
                </optgroup>
                <optgroup label={__("Page", "vastcr")}>
                  <option value="page.title">{__("Page title", "vastcr")}</option>
                  <option value="page.excerpt">{__("Page excerpt", "vastcr")}</option>
                </optgroup>
              </select>
            </Field>
          </div>
          <Text label={node.bind ? __("Fallback text", "vastcr") : __("Text (double-click on the page to edit inline)", "vastcr")} value={plain(node.paragraphs)} multiline onChange={(v) => update({ paragraphs: toParas(v) }, "Edit text")} />
        </Section>
      );
    case "button":
      return (
        <Section title={__("Button", "vastcr")}>
          <Text label={__("Label", "vastcr")} value={node.label} onChange={(label) => label.trim() && update({ label: label.trim().slice(0, 120) }, "Button label")} />
          <Text label={__("Link", "vastcr")} value={node.href} placeholder={__("/shop, #section or https://…", "vastcr")} onChange={(href) => update({ href: href.trim() || "#" }, "Button link")} />
          <div className="st-row">
            <Field label={__("Style", "vastcr")}>
              <select className="st-select" value={node.variant} onChange={(e) => update({ variant: e.target.value }, "Button style")}>
                {["solid", "outline", "ghost", "link"].map((x) => (
                  <option key={x} value={x}>{valueLabel(x)}</option>
                ))}
              </select>
            </Field>
            <Field label={__("Live link", "vastcr")}>
              <select className="st-select" value={node.bind ? node.bind.field : ""} onChange={(e) => update({ bind: e.target.value ? { source: "product", field: e.target.value } : null }, "Binding")}>
                <option value="">{__("Static", "vastcr")}</option>
                <option value="url">{__("Product page", "vastcr")}</option>
                <option value="addToCartUrl">{__("Add to cart", "vastcr")}</option>
              </select>
            </Field>
          </div>
          <Toggle label={__("Open in a new tab", "vastcr")} checked={!!node.newTab} onChange={(newTab) => update({ newTab }, "Button")} />
        </Section>
      );
    case "image":
      return (
        <Section title={__("Image", "vastcr")}>
          {node.assetId && doc.assets[node.assetId] && <img className="st-thumb" src={doc.assets[node.assetId].src} alt="" />}
          <button className="st-btn" style={{ width: "100%", marginBottom: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "image" });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { assetId: a.id, ...(a.alt && !node.alt ? { alt: a.alt } : {}) } }], "Replace image");
          }}>
            <ImageIcon /> {__("Replace image", "vastcr")}
          </button>
          <Text label={__("Alt text", "vastcr")} value={node.alt ?? ""} placeholder={__("Describe the image", "vastcr")} onChange={(alt) => update({ alt: alt.slice(0, 500) }, "Alt text")} />
          <Toggle label={__("Decorative (hidden from screen readers)", "vastcr")} checked={!!node.a11y?.decorative} onChange={(decorative) => update({ a11y: { decorative } }, "Decorative")} />
          <Toggle label={__("Use the page product's image", "vastcr")} checked={!!node.bind} onChange={(on) => update({ bind: on ? { source: "product", field: "image" } : null }, "Binding")} />
          <div className="st-row" style={{ marginTop: 8 }}>
            <Field label={__("Fit", "vastcr")}>
              <Seg label={__("Fit", "vastcr")} value={node.fit} options={[{ value: "cover", label: __("Fill", "vastcr") }, { value: "contain", label: __("Fit", "vastcr") }]} onChange={(fit) => update({ fit }, "Fit")} />
            </Field>
            <Field label={__("Focus", "vastcr")}>
              <div className="st-row" style={{ margin: 0 }}>
                <NumField label="X" value={Math.round(node.focalX * 100)} min={0} max={100} onChange={(v, c) => c && update({ focalX: v / 100 }, "Focus")} />
                <NumField label="Y" value={Math.round(node.focalY * 100)} min={0} max={100} onChange={(v, c) => c && update({ focalY: v / 100 }, "Focus")} />
              </div>
            </Field>
          </div>
        </Section>
      );
    case "video":
      return (
        <Section title={__("Video", "vastcr")}>
          <button className="st-btn" style={{ width: "100%", marginBottom: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "video" });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { assetId: a.id } }], "Replace video");
          }}>
            {__("Replace video", "vastcr")}
          </button>
          {(["autoplay", "muted", "loop", "controls"] as const).map((k) => (
            <Toggle key={k} label={valueLabel(k)} checked={!!node[k]} onChange={(v) => update({ [k]: v }, "Video")} />
          ))}
        </Section>
      );
    case "product-card":
    case "add-to-cart": {
      const live = products.get(node.product.productId);
      return (
        <Section title={node.type === "product-card" ? __("Product card", "vastcr") : __("Add to cart", "vastcr")}>
          <p className="st-hint" style={{ marginBottom: 8 }}>
            {live ? sprintf(__("%1$s · %2$s (live)", "vastcr"), live.title, live.price) : sprintf(__("%s (saved copy)", "vastcr"), node.product.snapshot?.title ?? `#${node.product.productId}`)}
          </p>
          {node.type === "product-card" ? (
            <>
              <Text label={__("Button label", "vastcr")} value={node.buttonLabel} onChange={(buttonLabel) => update({ buttonLabel: buttonLabel.slice(0, 60) }, "Card")} />
              {(
                [
                  ["image", __("Show image", "vastcr")],
                  ["title", __("Show title", "vastcr")],
                  ["price", __("Show price", "vastcr")],
                  ["button", __("Show button", "vastcr")],
                ] as const
              ).map(([k, label]) => (
                <Toggle key={k} label={label} checked={node.show[k]} onChange={(v) => update({ show: { [k]: v } }, "Card")} />
              ))}
            </>
          ) : (
            <>
              <Text label={__("Label", "vastcr")} value={node.label} onChange={(label) => label.trim() && update({ label: label.trim().slice(0, 60) }, "Add to cart")} />
              <Toggle label={__("Quantity field", "vastcr")} checked={node.quantity} onChange={(quantity) => update({ quantity }, "Add to cart")} />
              <Toggle label={__("Show price", "vastcr")} checked={node.showPrice} onChange={(showPrice) => update({ showPrice }, "Add to cart")} />
            </>
          )}
        </Section>
      );
    }
    case "gallery":
      return (
        <Section title={__("Gallery", "vastcr")}>
          <div className="st-row">
            <Field label={__("Layout", "vastcr")}>
              <select className="st-select" value={node.layout} onChange={(e) => update({ layout: e.target.value }, "Gallery")}>
                <option value="grid">{__("Grid", "vastcr")}</option>
                <option value="masonry">{__("Masonry", "vastcr")}</option>
                <option value="strip">{__("Swipe strip", "vastcr")}</option>
              </select>
            </Field>
            <NumField label="C" title={__("Columns", "vastcr")} value={node.columns} min={1} max={8} onChange={(v, c) => c && update({ columns: v }, "Gallery")} />
          </div>
          <button className="st-btn" style={{ width: "100%" }} onClick={async () => {
            const assets = await pickMedia({ type: "image", multiple: true });
            if (assets.length) useEditor.getState().dispatch([...assets.map((asset) => ({ op: "addAsset", asset }) as VOperation), { op: "updateNode", nodeId: node.id, patch: { assetIds: [...node.assetIds, ...assets.map((a) => a.id)].slice(0, 60) } }], "Add images");
          }}>
            <Plus /> {sprintf(__("Add images (%d)", "vastcr"), node.assetIds.length)}
          </button>
        </Section>
      );
    case "spacer":
      return (
        <Section title={__("Spacer", "vastcr")}>
          <TokenNumber label={__("Height", "vastcr")} value={node.height} group="space" onChange={(v) => update({ height: v ?? 48 }, "Spacer")} />
        </Section>
      );
    case "embed":
      return (
        <Section title={__("Embedded project", "vastcr")}>
          <select className="st-select" value={node.projectId} onChange={(e) => {
            const p = projects.find((x) => x.id === Number(e.target.value));
            update({ projectId: Number(e.target.value), title: p?.title.slice(0, 300) ?? "" }, "Embed");
          }}>
            {!projects.some((p) => p.id === node.projectId) && <option value={node.projectId}>#{node.projectId}</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({typeMeta(p.type).name})
              </option>
            ))}
          </select>
          <p className="st-hint" style={{ marginTop: 8 }}>
            {__("Shows the project's published version. Edit it in its own editor and republish to update this page.", "vastcr")}
          </p>
        </Section>
      );
    case "form":
      return (
        <Section title={__("Form", "vastcr")}>
          {node.fields.map((f, i) => (
            <div key={f.id} className="st-listitem">
              <div className="st-row" style={{ gridTemplateColumns: "1fr 90px 26px" }}>
                <input className="st-input" value={f.label} aria-label={__("Field label", "vastcr")} onChange={(e) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, label: e.target.value.slice(0, 200) || __("Field", "vastcr") } : x)) }, "Form")} />
                <select className="st-select" value={f.kind} onChange={(e) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)) }, "Form")}>
                  {["email", "text", "tel", "textarea", "checkbox"].map((k) => (
                    <option key={k} value={k}>{valueLabel(k)}</option>
                  ))}
                </select>
                <button className="st-btn st-btn--ghost st-icon-btn--sm" disabled={node.fields.length < 2} aria-label={__("Remove field", "vastcr")} onClick={() => update({ fields: node.fields.filter((_, j) => j !== i) }, "Form")}>
                  <Trash2 size={13} />
                </button>
              </div>
              <Toggle label={__("Required", "vastcr")} checked={f.required} onChange={(required) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, required } : x)) }, "Form")} />
            </div>
          ))}
          <button className="st-btn st-btn--ghost" disabled={node.fields.length >= 12} onClick={() => update({ fields: [...node.fields, { id: `f${Date.now().toString(36)}`, kind: "text", label: __("Name", "vastcr"), required: false }] }, "Form")}>
            <Plus /> {__("Add field", "vastcr")}
          </button>
          <Text label={__("Button", "vastcr")} value={node.submitLabel} onChange={(submitLabel) => submitLabel.trim() && update({ submitLabel: submitLabel.slice(0, 60) }, "Form")} />
          <Text label={__("Thank-you message", "vastcr")} value={node.successMessage} onChange={(successMessage) => update({ successMessage: successMessage.slice(0, 300) }, "Form")} />
          <p className="st-hint">{__("Submissions appear under Page settings → Submissions, and can be sent to a webhook.", "vastcr")}</p>
        </Section>
      );
    case "accordion":
      return (
        <Section title={__("FAQ", "vastcr")}>
          {node.items.map((it, i) => (
            <div key={it.id} className="st-listitem">
              <input className="st-input" value={it.title} aria-label={__("Question", "vastcr")} onChange={(e) => update({ items: node.items.map((x, j) => (j === i ? { ...x, title: e.target.value.slice(0, 300) || __("Question", "vastcr") } : x)) }, "FAQ")} />
              <textarea className="st-textarea" rows={2} defaultValue={plain(it.body)} aria-label={__("Answer", "vastcr")} onBlur={(e) => update({ items: node.items.map((x, j) => (j === i ? { ...x, body: toParas(e.target.value) } : x)) }, "FAQ")} />
              <button className="st-linkbtn" disabled={node.items.length < 2} onClick={() => update({ items: node.items.filter((_, j) => j !== i) }, "FAQ")}>
                {__("Remove", "vastcr")}
              </button>
            </div>
          ))}
          <button className="st-btn st-btn--ghost" onClick={() => update({ items: [...node.items, { id: `q${Date.now().toString(36)}`, title: __("New question", "vastcr"), body: [{ runs: [{ text: __("Answer.", "vastcr") }] }] }] }, "FAQ")}>
            <Plus /> {__("Add question", "vastcr")}
          </button>
          <Toggle label={__("Several open at once", "vastcr")} checked={node.allowMultiple} onChange={(allowMultiple) => update({ allowMultiple }, "FAQ")} />
          <Toggle label={__("FAQ rich results (structured data)", "vastcr")} checked={node.faqSchema} onChange={(faqSchema) => update({ faqSchema }, "FAQ")} />
        </Section>
      );
    case "countdown":
      return (
        <Section title={__("Countdown", "vastcr")}>
          <Field label={__("Ends (your time zone)", "vastcr")}>
            <input className="st-input" type="datetime-local" defaultValue={toLocalInput(node.until)} onBlur={(e) => e.target.value && update({ until: fromLocalInput(e.target.value) }, "Countdown")} />
          </Field>
          <Text label={__("When it ends, show", "vastcr")} value={node.expiredText ?? ""} onChange={(expiredText) => update({ expiredText: expiredText.slice(0, 200) || null }, "Countdown")} />
        </Section>
      );
    case "pricing":
      return (
        <Section title={__("Pricing", "vastcr")}>
          {node.tiers.map((tier, i) => {
            const set = (p: Record<string, unknown>) => update({ tiers: node.tiers.map((x, j) => (j === i ? { ...x, ...p } : x)) }, "Pricing");
            return (
              <div key={tier.id} className="st-listitem">
                <div className="st-row">
                  <input className="st-input" value={tier.name} aria-label={__("Plan name", "vastcr")} onChange={(e) => set({ name: e.target.value.slice(0, 100) || __("Plan", "vastcr") })} />
                  <div className="st-row" style={{ margin: 0 }}>
                    <input className="st-input" value={tier.price} aria-label={__("Price", "vastcr")} onChange={(e) => set({ price: e.target.value.slice(0, 40) })} />
                    <input className="st-input" value={tier.period ?? ""} aria-label={__("Period", "vastcr")} placeholder="/mo" onChange={(e) => set({ period: e.target.value.slice(0, 40) || undefined })} />
                  </div>
                </div>
                <textarea className="st-textarea" rows={3} aria-label={__("Features, one per line", "vastcr")} defaultValue={tier.features.join("\n")} onBlur={(e) => set({ features: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20) })} />
                <div className="st-row">
                  <input className="st-input" value={tier.cta?.label ?? ""} placeholder={__("Button label", "vastcr")} aria-label={__("Button label", "vastcr")} onChange={(e) => set({ cta: e.target.value ? { label: e.target.value.slice(0, 60), href: tier.cta?.href ?? "#" } : undefined })} />
                  <input className="st-input" value={tier.cta?.href ?? ""} placeholder={__("Link", "vastcr")} aria-label={__("Button link", "vastcr")} onChange={(e) => tier.cta && set({ cta: { ...tier.cta, href: e.target.value || "#" } })} />
                </div>
                <Toggle label={__("Highlight", "vastcr")} checked={!!tier.highlight} onChange={(highlight) => set({ highlight })} />
                <button className="st-linkbtn" disabled={node.tiers.length < 2} onClick={() => update({ tiers: node.tiers.filter((_, j) => j !== i) }, "Pricing")}>
                  {__("Remove plan", "vastcr")}
                </button>
              </div>
            );
          })}
          <button className="st-btn st-btn--ghost" disabled={node.tiers.length >= 4} onClick={() => update({ tiers: [...node.tiers, { id: `t${Date.now().toString(36)}`, name: __("Plan", "vastcr"), price: "0", features: [] }] }, "Pricing")}>
            <Plus /> {__("Add plan", "vastcr")}
          </button>
        </Section>
      );
    case "testimonial":
      return (
        <Section title={__("Testimonial", "vastcr")}>
          <Text label={__("Quote", "vastcr")} value={plain(node.quote)} multiline onChange={(v) => update({ quote: toParas(v) }, "Testimonial")} />
          <div className="st-row">
            <Text label={__("Name", "vastcr")} value={node.author} onChange={(author) => update({ author: author.slice(0, 120) }, "Testimonial")} />
            <Text label={__("Role", "vastcr")} value={node.role ?? ""} onChange={(role) => update({ role: role.slice(0, 120) || null }, "Testimonial")} />
          </div>
          <NumField label="★" title={__("Rating (0 hides)", "vastcr")} value={node.rating ?? 0} min={0} max={5} step={0.5} precision={1} onChange={(v, c) => c && update({ rating: v || null }, "Testimonial")} />
          <button className="st-btn st-btn--ghost" style={{ marginTop: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "image", title: __("Choose a photo", "vastcr") });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { avatarAssetId: a.id } }], "Avatar");
          }}>
            <ImageIcon /> {node.avatarAssetId ? __("Replace photo", "vastcr") : __("Add photo", "vastcr")}
          </button>
        </Section>
      );
    case "icon-list":
      return (
        <Section title={__("Icon list", "vastcr")}>
          <Field label={__("Icon", "vastcr")}>
            <select className="st-select" value={node.icon} onChange={(e) => update({ icon: e.target.value }, "Icons")}>
              {["check", "star", "heart", "truck", "shield", "leaf", "gift", "clock", "arrow", "sparkle", "plus", "x"].map((i) => (
                <option key={i} value={i}>{valueLabel(i)}</option>
              ))}
            </select>
          </Field>
          <textarea className="st-textarea" rows={4} aria-label={__("Items, one per line", "vastcr")} defaultValue={node.items.map((i) => i.text).join("\n")} onBlur={(e) => {
            const lines = e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30);
            if (lines.length) update({ items: lines.map((text, i) => ({ id: node.items[i]?.id ?? `i${i}${Date.now().toString(36)}`, text: text.slice(0, 300), ...(node.items[i]?.icon ? { icon: node.items[i].icon } : {}) })) }, "Icon list");
          }} />
          <p className="st-hint">{__("One item per line.", "vastcr")}</p>
        </Section>
      );
    case "divider":
      return (
        <Section title={__("Divider", "vastcr")}>
          <p className="st-hint">{__("Style the line under Style → Border.", "vastcr")}</p>
        </Section>
      );
    default:
      return (
        <Section title={__("Box", "vastcr")}>
          <Text label={__("Name (Navigator)", "vastcr")} value={node.name ?? ""} onChange={(name) => update({ name: name.slice(0, 300) || null }, "Rename")} />
          <Text label={__("Anchor (#id)", "vastcr")} value={node.anchor ?? ""} onChange={(v) => {
            const a = v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^[^a-z]+/, "").slice(0, 60);
            update({ anchor: a || null }, "Anchor");
          }} />
        </Section>
      );
  }
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}
function fromLocalInput(v: string): string {
  const d = new Date(v);
  const off = -d.getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  return `${v}:00${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(Math.abs(off) % 60)}`;
}

// ───────────────────────── layout & style ─────────────────────────

function LayoutTab({ t, ed }: { t: Target; ed: ReturnType<typeof useStyleEditor> }) {
  const s = ed.s;
  const type = t.kind === "section" ? "section" : t.node.type;
  const box = t.kind === "section" || type === "container" || type === "stack" || type === "grid";
  return (
    <>
      {box && (
        <Section title={__("Arrange children", "vastcr")}>
          {(type === "stack" || (type !== "grid" && s.direction)) && (
            <Ov k="direction" ed={ed}>
              <Field label={__("Direction", "vastcr")}>
                <Seg label={__("Direction", "vastcr")} value={s.direction ?? "column"} options={[{ value: "column", label: __("↓ Vertical", "vastcr") }, { value: "row", label: __("→ Horizontal", "vastcr") }]} onChange={(direction) => ed.set({ direction })} />
              </Field>
            </Ov>
          )}
          {(type === "grid" || s.columns) && (
            <Ov k="columns" ed={ed}>
              <Field label={__("Columns", "vastcr")}>
                <Seg label={__("Columns", "vastcr")} value={String(s.columns ?? 1)} options={["1", "2", "3", "4", "5", "6"].map((c) => ({ value: c, label: c }))} onChange={(c) => ed.set({ columns: Number(c) })} />
              </Field>
            </Ov>
          )}
          <Ov k="gap" ed={ed}>
            <Field label={__("Gap", "vastcr")}>
              <TokenNumber label={__("Gap", "vastcr")} value={s.gap} group="space" onChange={(gap) => ed.set({ gap })} />
            </Field>
          </Ov>
          <div className="st-row">
            <Ov k="align" ed={ed}>
              <Field label={__("Align", "vastcr")}>
                <select className="st-select" value={s.align ?? ""} onChange={(e) => ed.set({ align: e.target.value || null })}>
                  <option value="">{__("Default", "vastcr")}</option>
                  {["start", "center", "end", "stretch"].map((x) => (
                    <option key={x} value={x}>{valueLabel(x)}</option>
                  ))}
                </select>
              </Field>
            </Ov>
            <Ov k="justify" ed={ed}>
              <Field label={__("Distribute", "vastcr")}>
                <select className="st-select" value={s.justify ?? ""} onChange={(e) => ed.set({ justify: e.target.value || null })}>
                  <option value="">{__("Default", "vastcr")}</option>
                  {["start", "center", "end", "between", "around"].map((x) => (
                    <option key={x} value={x}>{valueLabel(x)}</option>
                  ))}
                </select>
              </Field>
            </Ov>
          </div>
          {type === "stack" && s.direction === "row" && (
            <Ov k="wrap" ed={ed}>
              <Toggle label={__("Wrap onto new lines", "vastcr")} checked={s.wrap ?? false} onChange={(wrap) => ed.set({ wrap })} />
            </Ov>
          )}
        </Section>
      )}
      <Section title={__("Size", "vastcr")}>
        <Ov k="width" ed={ed}>
          <Field label={__("Width", "vastcr")}>
            <Seg label={__("Width", "vastcr")} value={typeof s.width === "number" ? "px" : (s.width ?? "auto")} options={[{ value: "auto", label: __("Auto", "vastcr") }, { value: "fill", label: __("Fill", "vastcr") }, { value: "fit", label: __("Hug", "vastcr") }, { value: "px", label: __("Fixed", "vastcr") }]} onChange={(w) => ed.set({ width: w === "px" ? 480 : w === "auto" ? null : w })} />
          </Field>
          {typeof s.width === "number" && <NumField label="W" value={s.width} min={1} max={8000} onChange={(v, c) => ed.set({ width: v }, c ? undefined : "w")} />}
        </Ov>
        <div className="st-row">
          <Ov k="maxWidth" ed={ed}>
            <Field label={__("Max width", "vastcr")}>
              <NumField label="↔" title={__("Max width (px)", "vastcr")} value={typeof s.maxWidth === "number" ? s.maxWidth : 0} min={0} max={8000} step={10} onChange={(v, c) => ed.set({ maxWidth: v || null }, c ? undefined : "mw")} />
            </Field>
          </Ov>
          <Ov k="minHeight" ed={ed}>
            <Field label={__("Min height", "vastcr")}>
              <select className="st-select" value={s.minHeight === "screen" ? "screen" : s.minHeight ? "px" : ""} onChange={(e) => ed.set({ minHeight: e.target.value === "screen" ? "screen" : e.target.value === "px" ? 400 : null })}>
                <option value="">{__("Auto", "vastcr")}</option>
                <option value="screen">{__("Full screen", "vastcr")}</option>
                <option value="px">{__("Fixed", "vastcr")}</option>
              </select>
            </Field>
          </Ov>
        </div>
        {typeof s.minHeight === "number" && <NumField label="H" title={__("Min height (px)", "vastcr")} value={s.minHeight} min={0} max={8000} onChange={(v, c) => ed.set({ minHeight: v }, c ? undefined : "mh")} />}
        {type === "image" && (
          <Ov k="aspectRatio" ed={ed}>
            <Field label={__("Shape", "vastcr")}>
              <Seg label={__("Aspect ratio", "vastcr")} value={String(s.aspectRatio ?? "")} options={[{ value: "", label: __("Natural", "vastcr") }, { value: "1", label: "1:1" }, { value: "0.8", label: "4:5" }, { value: "1.5", label: "3:2" }, { value: "1.7778", label: "16:9" }]} onChange={(v) => ed.set({ aspectRatio: v ? Number(v) : null })} />
            </Field>
          </Ov>
        )}
        {t.kind === "node" && (
          <Ov k="span" ed={ed}>
            <Field label={__("Grid span", "vastcr")}>
              <NumField label="⇥" title={__("Columns spanned inside a grid", "vastcr")} value={s.span ?? 1} min={1} max={12} onChange={(v, c) => c && ed.set({ span: v > 1 ? v : null })} />
            </Field>
          </Ov>
        )}
      </Section>
      <Section title={__("Spacing", "vastcr")}>
        <div className="st-spacing">
          {(
            [
              ["paddingTop", __("padding top", "vastcr")],
              ["paddingRight", __("padding right", "vastcr")],
              ["paddingBottom", __("padding bottom", "vastcr")],
              ["paddingLeft", __("padding left", "vastcr")],
              ["marginTop", __("margin top", "vastcr")],
              ["marginBottom", __("margin bottom", "vastcr")],
            ] as const
          ).map(([k, label]) => (
            <Ov key={k} k={k} ed={ed}>
              <Field label={label}>
                <TokenNumber label={label} value={s[k]} group="space" onChange={(v) => ed.set({ [k]: v })} />
              </Field>
            </Ov>
          ))}
        </div>
      </Section>
      <Section title={__("Visibility", "vastcr")}>
        <Ov k="hidden" ed={ed}>
          <Toggle label={ed.isBase ? __("Hidden on every screen", "vastcr") : sprintf(__("Hidden on %s & smaller", "vastcr"), ed.artboard.name)} checked={!!s.hidden} onChange={(hidden) => ed.set({ hidden })} />
        </Ov>
      </Section>
    </>
  );
}

function StyleTab({ t, ed }: { t: Target; ed: ReturnType<typeof useStyleEditor> }) {
  const s = ed.s;
  const doc = useEditor((st) => st.doc)!;
  const bg = s.background;
  const setBg = (f: VFill | null) => ed.set({ background: f });
  return (
    <>
      <Section title={__("Background", "vastcr")}>
        <Ov k="background" ed={ed}>
          <Seg
            label={__("Background", "vastcr")}
            value={bg?.type ?? "none"}
            options={[
              { value: "none", label: __("None", "vastcr") },
              { value: "solid", label: __("Colour", "vastcr") },
              { value: "gradient", label: __("Gradient", "vastcr") },
              { value: "image", label: __("Image", "vastcr") },
            ]}
            onChange={async (v) => {
              if (v === "none") setBg(null);
              else if (v === "solid") setBg({ type: "solid", color: tokenRef("color", "surface") });
              else if (v === "gradient") setBg({ type: "gradient", kind: "linear", angle: 180, stops: [{ color: doc.tokens?.color?.surface ?? "#f5f3f0", at: 0 }, { color: doc.tokens?.color?.background ?? "#ffffff", at: 1 }] });
              else {
                const [a] = await pickMedia({ type: "image" });
                if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNodeStyle", targetId: t.id, style: { background: { type: "image", assetId: a.id, fit: "cover", focalX: 0.5, focalY: 0.5, overlay: "#00000040" } }, ...(ed.isBase ? {} : { artboardId: ed.artboard.id }) }], "Background image");
              }
            }}
          />
          <div style={{ marginTop: 8 }}>
            {bg?.type === "solid" && <TokenColor label={__("Background colour", "vastcr")} value={bg.color} allowNone={false} onChange={(c) => c && setBg({ type: "solid", color: c })} />}
            {bg?.type === "gradient" && (
              <div className="st-row">
                <ColorField label={__("From", "vastcr")} value={bg.stops[0].color} onChange={(c) => setBg({ ...bg, stops: [{ color: c, at: 0 }, bg.stops[bg.stops.length - 1]] })} />
                <ColorField label={__("To", "vastcr")} value={bg.stops[bg.stops.length - 1].color} onChange={(c) => setBg({ ...bg, stops: [bg.stops[0], { color: c, at: 1 }] })} />
              </div>
            )}
            {bg?.type === "image" && (
              <Field label={__("Darken (for legible text)", "vastcr")}>
                <input type="range" min={0} max={90} value={bg.overlay ? Math.round((parseInt(bg.overlay.slice(7, 9) || "00", 16) / 255) * 100) : 0} onChange={(e) => {
                  const a = Math.round((Number(e.target.value) / 100) * 255).toString(16).padStart(2, "0");
                  ed.set({ background: { ...bg, overlay: Number(e.target.value) ? `#000000${a}` : undefined } }, "ov");
                }} />
              </Field>
            )}
          </div>
        </Ov>
      </Section>
      <Section title={__("Typography", "vastcr")}>
        <Ov k="color" ed={ed}>
          <Field label={__("Text colour", "vastcr")}>
            <TokenColor label={__("Text colour", "vastcr")} value={s.color} onChange={(color) => ed.set({ color })} />
          </Field>
        </Ov>
        <div className="st-row">
          <Ov k="fontFamily" ed={ed}>
            <Field label={__("Font", "vastcr")}>
              <select className="st-select" value={s.fontFamily ?? ""} onChange={(e) => ed.set({ fontFamily: e.target.value || null })}>
                <option value="">{__("Inherit", "vastcr")}</option>
                <option value={tokenRef("font", "heading")}>{sprintf(__("Heading (%s)", "vastcr"), doc.tokens?.font?.heading ?? "")}</option>
                <option value={tokenRef("font", "body")}>{sprintf(__("Body (%s)", "vastcr"), doc.tokens?.font?.body ?? "")}</option>
                {FONTS.map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.family}
                  </option>
                ))}
              </select>
            </Field>
          </Ov>
          <Ov k="fontSize" ed={ed}>
            <Field label={__("Size", "vastcr")}>
              <TokenNumber label={__("Size", "vastcr")} value={s.fontSize} group="text" min={4} max={400} onChange={(fontSize) => ed.set({ fontSize })} />
            </Field>
          </Ov>
        </div>
        <div className="st-row st-row--3">
          <Ov k="fontWeight" ed={ed}>
            <Field label={__("Weight", "vastcr")}>
              <select className="st-select" value={s.fontWeight ?? ""} onChange={(e) => ed.set({ fontWeight: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{__("None", "vastcr")}</option>
                {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </Field>
          </Ov>
          <Ov k="lineHeight" ed={ed}>
            <Field label={__("Line", "vastcr")}>
              <NumField label="↕" title={__("Line height", "vastcr")} value={s.lineHeight ?? 1.5} min={0.5} max={4} step={0.05} precision={2} onChange={(v, c) => ed.set({ lineHeight: v }, c ? undefined : "lh")} />
            </Field>
          </Ov>
          <Ov k="letterSpacing" ed={ed}>
            <Field label={__("Spacing", "vastcr")}>
              <NumField label="↔" title={__("Letter spacing (em)", "vastcr")} value={s.letterSpacing ?? 0} min={-0.5} max={2} step={0.01} precision={2} onChange={(v, c) => ed.set({ letterSpacing: v }, c ? undefined : "ls")} />
            </Field>
          </Ov>
        </div>
        <div className="st-row">
          <Ov k="textAlign" ed={ed}>
            <Seg label={__("Text align", "vastcr")} value={s.textAlign ?? "left"} options={(["left", "center", "right"] as const).map((v) => ({ value: v, label: v[0].toUpperCase() }))} onChange={(textAlign) => ed.set({ textAlign })} />
          </Ov>
          <Ov k="transform" ed={ed}>
            <select className="st-select" aria-label={__("Case", "vastcr")} value={s.transform ?? "none"} onChange={(e) => ed.set({ transform: e.target.value === "none" ? null : e.target.value })}>
              <option value="none">{__("Aa", "vastcr")}</option>
              <option value="uppercase">{__("AA", "vastcr")}</option>
              <option value="lowercase">{__("aa", "vastcr")}</option>
              <option value="capitalize">{__("Title", "vastcr")}</option>
            </select>
          </Ov>
        </div>
      </Section>
      <Section title={__("Shape", "vastcr")}>
        <div className="st-row">
          <Ov k="radius" ed={ed}>
            <Field label={__("Corners", "vastcr")}>
              <TokenNumber label={__("Radius", "vastcr")} value={s.radius} group="radius" onChange={(radius) => ed.set({ radius })} />
            </Field>
          </Ov>
          <Ov k="shadow" ed={ed}>
            <Field label={__("Shadow", "vastcr")}>
              <select className="st-select" value={typeof s.shadow === "string" ? (parseTokenRef(s.shadow)?.key ?? "") : ""} onChange={(e) => ed.set({ shadow: e.target.value ? tokenRef("shadow", e.target.value) : null })}>
                <option value="">{__("None", "vastcr")}</option>
                {tokenKeys(doc, "shadow").map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Field>
          </Ov>
        </div>
        <Ov k="border" ed={ed}>
          <Toggle label={__("Border", "vastcr")} checked={!!s.border} onChange={(on) => ed.set({ border: on ? { width: 1, color: tokenRef("color", "border"), style: "solid" } : null })} />
          {s.border && (
            <div className="st-row">
              <NumField label="W" title={__("Border width", "vastcr")} value={s.border.width} min={0} max={40} onChange={(v, c) => c && ed.set({ border: { ...s.border!, width: v } })} />
              <select className="st-select" value={s.border.style ?? "solid"} onChange={(e) => ed.set({ border: { ...s.border!, style: e.target.value } })}>
                {["solid", "dashed", "dotted"].map((x) => (
                  <option key={x} value={x}>{valueLabel(x)}</option>
                ))}
              </select>
            </div>
          )}
        </Ov>
        <Ov k="opacity" ed={ed}>
          <Field label={__("Opacity", "vastcr")}>
            <input type="range" min={0} max={100} value={Math.round((s.opacity ?? 1) * 100)} onChange={(e) => ed.set({ opacity: Number(e.target.value) / 100 }, "op")} />
          </Field>
        </Ov>
      </Section>
    </>
  );
}

// ───────────────────────── page design (nothing selected) ─────────────────────────

function DesignPanel() {
  const doc = useEditor((s) => s.doc)!;
  const dispatch = useEditor((s) => s.dispatch);
  const notify = useEditor((s) => s.notify);
  const tokens = doc.tokens ?? tokensFromBrand(doc.brand);
  const set = (patch: Partial<VTokens>, coalesce?: string) => dispatch([{ op: "setTokens", tokens: { ...tokens, ...patch } }], "Design tokens", coalesce ? { coalesce: `tokens:${coalesce}` } : undefined);
  return (
    <>
      <div className="st-insp-head">
        <div>
          <small>{__("Page", "vastcr")}</small>
          <b>{__("Global design", "vastcr")}</b>
        </div>
      </div>
      <p className="st-hint" style={{ padding: "0 14px 10px" }}>
        {__("Change a token once and every section that uses it updates. Select something on the page to edit it.", "vastcr")}
      </p>
      <Section
        title={__("Colours", "vastcr")}
        right={
          <button className="st-linkbtn" title={__("Reset tokens from the site brand", "vastcr")} onClick={async () => {
            try {
              const r = await api.brand();
              dispatch([{ op: "setTokens", tokens: tokensFromBrand(r.brand) }], "Tokens from brand");
              notify("success", r.brand ? __("Design tokens updated from your brand.", "vastcr") : __("No brand saved yet, so neutral defaults are used.", "vastcr"));
            } catch (e) {
              notify("error", (e as Error).message);
            }
          }}>
            <Wand2 size={11} /> {__("From brand", "vastcr")}
          </button>
        }
      >
        <div className="st-tokens">
          {Object.entries(tokens.color ?? {}).map(([k, v]) => (
            <label key={k} className="st-token">
              <span className="st-swatch" style={{ background: v }}>
                <input type="color" value={/^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : "#000000"} onChange={(e) => set({ color: { ...tokens.color, [k]: e.target.value } }, `c:${k}`)} aria-label={COLOR_LABELS[k] ?? k} />
              </span>
              <span>{COLOR_LABELS[k] ?? k}</span>
            </label>
          ))}
        </div>
      </Section>
      <Section title={__("Fonts", "vastcr")}>
        {(["heading", "body"] as const).map((k) => (
          <Field key={k} label={k === "heading" ? __("Headings", "vastcr") : __("Body text", "vastcr")}>
            <select className="st-select" value={tokens.font?.[k] ?? "Inter"} onChange={(e) => set({ font: { ...tokens.font, [k]: e.target.value } })} style={{ fontFamily: `'${tokens.font?.[k] ?? "Inter"}'` }}>
              {FONTS.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.family}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </Section>
      <Section title={__("Type scale", "vastcr")}>
        <div className="st-tscale">
          {Object.entries(tokens.text ?? {}).map(([k, v]) => (
            <label key={k}>
              <span style={{ fontSize: Math.min(22, Math.max(10, v / 2.6)) }}>{k}</span>
              <NumField label="" title={sprintf(__("Text %s (px)", "vastcr"), k)} value={v} min={8} max={200} onChange={(n, c) => set({ text: { ...tokens.text, [k]: n } }, c ? undefined : `t:${k}`)} />
            </label>
          ))}
        </div>
      </Section>
      <Section title={__("Corners", "vastcr")}>
        <NumField label="R" title={__("Corner radius (md); sm and lg follow", "vastcr")} value={tokens.radius?.md ?? 10} min={0} max={48} onChange={(r, c) => set({ radius: { none: 0, sm: Math.round(r / 2), md: r, lg: r * 2, full: 999 } }, c ? undefined : "r")} />
      </Section>
      <Section title={__("Page", "vastcr")}>
        <p className="st-hint">
          <Link2 size={11} /> {createInterpolateElement(__("URL, SEO, layout and homepage are in <b>Page settings</b> (top bar).", "vastcr"), { b: <b /> })}
        </p>
      </Section>
    </>
  );
}

export type { VNodeStyle };
