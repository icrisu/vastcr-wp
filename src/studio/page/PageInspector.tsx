import { useState, type ReactNode } from "react";
import { Monitor, RotateCcw, Plus, Trash2, Wand2, Link2, Image as ImageIcon } from "lucide-react";
import type { VDocument, VFill, VFlowNode, VNodeStyle, VScene, VTokens } from "@vastcr/engine/core";
import { findNode, isBox, parseTokenRef, tokenRef } from "@vastcr/engine/core";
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
    <aside className="st-right" aria-label="Inspector">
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
        <span className="st-section__title">Motion section</span>
      </div>
      <p className="st-hint" style={{ marginBottom: 12 }}>
        “{scene.name}” is a cinematic canvas section: free positioning, keyframes and scroll-linked motion.
      </p>
      <button className="st-btn st-btn--primary" style={{ width: "100%" }} onClick={() => setMotionScene(scene.id)}>
        Edit in the motion editor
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
      {on && <button className="st-ov__dot" title={`Overridden on ${ed.artboard.name}. Click to reset`} onClick={() => ed.reset(keys)} />}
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
      <select className="st-select" aria-label={`${label} token`} value={ref ? ref.key : value === undefined ? "" : "custom"} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "custom" ? (resolved ?? 0) : tokenRef(group, e.target.value))}>
        <option value="">None</option>
        {keys.map((k) => (
          <option key={k} value={k}>
            {k} · {(doc.tokens?.[group] as Record<string, number>)[k]}
          </option>
        ))}
        <option value="custom">Custom</option>
      </select>
      {!ref && value !== undefined && <NumField label={label.slice(0, 1)} title={label} value={resolved ?? 0} min={min} max={max} onChange={(v) => onChange(v)} />}
    </div>
  );
}

function TokenColor({ label, value, onChange, allowNone = true }: { label: string; value: string | undefined; onChange: (v: string | null) => void; allowNone?: boolean }) {
  const doc = useEditor((s) => s.doc)!;
  const colors = doc.tokens?.color ?? {};
  const ref = parseTokenRef(value);
  return (
    <div className="st-tcolor">
      <div className="st-swatches" role="radiogroup" aria-label={label}>
        {allowNone && <button className="st-sw st-sw--none" aria-checked={value === undefined} role="radio" title="Inherit" onClick={() => onChange(null)} />}
        {Object.entries(colors).map(([k, c]) => (
          <button key={k} role="radio" aria-checked={ref?.key === k} className="st-sw" style={{ background: c }} title={k} onClick={() => onChange(tokenRef("color", k))} />
        ))}
      </div>
      {!ref && value !== undefined && <ColorField label={label} value={value} onChange={onChange} />}
      {(ref || value === undefined) && (
        <button className="st-linkbtn" onClick={() => onChange(ref ? (colors[ref.key] ?? "#000000") : "#111111")}>
          Custom colour…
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
          <small>{t.kind === "section" ? "Section" : node!.type.replace(/-/g, " ")}</small>
          <b>{t.kind === "section" ? t.scene.name : nodeLabel(node!)}</b>
        </div>
      </div>
      <div className="st-bpchip" data-base={ed.isBase}>
        <Monitor size={13} />
        {ed.isBase ? (
          <span>
            Editing <b>all screens</b>
          </span>
        ) : (
          <span>
            Editing <b>{ed.artboard.name}</b> &amp; smaller
          </span>
        )}
        {!ed.isBase && ed.overridden.size > 0 && (
          <button className="st-linkbtn" onClick={() => ed.reset([...ed.overridden])} title="Remove every override on this screen size">
            <RotateCcw size={11} /> Reset {ed.overridden.size}
          </button>
        )}
      </div>
      <div className="st-insp-tabs" role="tablist">
        {(isContainer ? (["layout", "style", "content"] as const) : (["content", "style", "layout"] as const)).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>

      {tab === "content" && (
        <>
          {t.kind === "section" && <SectionContent scene={t.scene} />}
          {node && <NodeContent node={node} update={update} doc={doc} />}
          {node && (node.type === "text" || node.type === "image" || isBox(node)) && (
            <Section title="Link">
              <LinkEditor value={node.link} onChange={(link) => update({ link: link ?? null }, "Link")} />
            </Section>
          )}
          {node && (
            <Section title="Entrance motion">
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
    <Section title="Section">
      <Text label="Name" value={scene.name} onChange={(name) => name.trim() && dispatch([{ op: "updateScene", sceneId: scene.id, patch: { name: name.trim().slice(0, 300) } }], "Rename section")} />
      <div className="st-row">
        <Field label="Landmark">
          <select className="st-select" value={f.tag} onChange={(e) => dispatch([{ op: "updateScene", sceneId: scene.id, patch: { flow: { tag: e.target.value } } }], "Section tag")}>
            {["section", "header", "main", "aside", "nav", "footer"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Text label="Anchor (#id)" value={f.anchor ?? ""} placeholder="features" onChange={(v) => {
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
      <Text label="URL" value={value?.href ?? ""} placeholder="https://… or /page or #section" onChange={(href) => onChange(href.trim() ? { href: href.trim(), newTab: value?.newTab } : null)} />
      {value && <Toggle label="Open in a new tab" checked={!!value.newTab} onChange={(newTab) => onChange({ ...value, newTab })} />}
    </>
  );
}

const PRESETS = ["fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "zoomOut", "blurIn", "revealLeft", "revealUp", "rotateIn"] as const;

function MotionEditor({ node, update }: { node: VFlowNode; update: (p: Record<string, unknown>, l?: string) => void }) {
  const m = node.motion;
  return (
    <>
      <select className="st-select" value={m?.preset ?? ""} onChange={(e) => update({ motion: e.target.value ? { preset: e.target.value, duration: m?.duration ?? 700, delay: m?.delay ?? 0, easing: m?.easing ?? "easeOutCubic", intensity: m?.intensity ?? 1 } : null }, "Motion")}>
        <option value="">None</option>
        {PRESETS.map((p) => (
          <option key={p} value={p}>
            {p.replace(/([A-Z])/g, " $1").toLowerCase()}
          </option>
        ))}
      </select>
      {m && (
        <div className="st-row" style={{ marginTop: 8 }}>
          <NumField label="D" title="Duration (ms)" value={m.duration} min={100} max={5000} step={50} onChange={(v, c) => c && update({ motion: { duration: v } }, "Motion")} />
          <NumField label="⏱" title="Delay (ms)" value={m.delay} min={0} max={5000} step={50} onChange={(v, c) => c && update({ motion: { delay: v } }, "Motion")} />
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
        <Section title="Text">
          <div className="st-row">
            <Field label="Element">
              <select className="st-select" value={node.tag} onChange={(e) => update({ tag: e.target.value }, "Heading level")}>
                {["h1", "h2", "h3", "h4", "h5", "h6", "p", "blockquote", "span"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Live data">
              <select className="st-select" value={node.bind ? `${node.bind.source}.${node.bind.field}` : ""} onChange={(e) => {
                const [source, field] = e.target.value.split(".");
                update({ bind: e.target.value ? { source, field } : null }, "Binding");
              }}>
                <option value="">Static text</option>
                <optgroup label="Page product">
                  <option value="product.title">Product name</option>
                  <option value="product.price">Price</option>
                  <option value="product.regularPrice">Regular price</option>
                  <option value="product.shortDescription">Short description</option>
                  <option value="product.sku">SKU</option>
                </optgroup>
                <optgroup label="Site">
                  <option value="site.name">Site name</option>
                  <option value="site.tagline">Tagline</option>
                </optgroup>
                <optgroup label="Page">
                  <option value="page.title">Page title</option>
                  <option value="page.excerpt">Page excerpt</option>
                </optgroup>
              </select>
            </Field>
          </div>
          <Text label={node.bind ? "Fallback text" : "Text (double-click on the page to edit inline)"} value={plain(node.paragraphs)} multiline onChange={(v) => update({ paragraphs: toParas(v) }, "Edit text")} />
        </Section>
      );
    case "button":
      return (
        <Section title="Button">
          <Text label="Label" value={node.label} onChange={(label) => label.trim() && update({ label: label.trim().slice(0, 120) }, "Button label")} />
          <Text label="Link" value={node.href} placeholder="/shop, #section or https://…" onChange={(href) => update({ href: href.trim() || "#" }, "Button link")} />
          <div className="st-row">
            <Field label="Style">
              <select className="st-select" value={node.variant} onChange={(e) => update({ variant: e.target.value }, "Button style")}>
                {["solid", "outline", "ghost", "link"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Live link">
              <select className="st-select" value={node.bind ? node.bind.field : ""} onChange={(e) => update({ bind: e.target.value ? { source: "product", field: e.target.value } : null }, "Binding")}>
                <option value="">Static</option>
                <option value="url">Product page</option>
                <option value="addToCartUrl">Add to cart</option>
              </select>
            </Field>
          </div>
          <Toggle label="Open in a new tab" checked={!!node.newTab} onChange={(newTab) => update({ newTab }, "Button")} />
        </Section>
      );
    case "image":
      return (
        <Section title="Image">
          {node.assetId && doc.assets[node.assetId] && <img className="st-thumb" src={doc.assets[node.assetId].src} alt="" />}
          <button className="st-btn" style={{ width: "100%", marginBottom: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "image" });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { assetId: a.id, ...(a.alt && !node.alt ? { alt: a.alt } : {}) } }], "Replace image");
          }}>
            <ImageIcon /> Replace image
          </button>
          <Text label="Alt text" value={node.alt ?? ""} placeholder="Describe the image" onChange={(alt) => update({ alt: alt.slice(0, 500) }, "Alt text")} />
          <Toggle label="Decorative (hidden from screen readers)" checked={!!node.a11y?.decorative} onChange={(decorative) => update({ a11y: { decorative } }, "Decorative")} />
          <Toggle label="Use the page product's image" checked={!!node.bind} onChange={(on) => update({ bind: on ? { source: "product", field: "image" } : null }, "Binding")} />
          <div className="st-row" style={{ marginTop: 8 }}>
            <Field label="Fit">
              <Seg label="Fit" value={node.fit} options={[{ value: "cover", label: "Fill" }, { value: "contain", label: "Fit" }]} onChange={(fit) => update({ fit }, "Fit")} />
            </Field>
            <Field label="Focus">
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
        <Section title="Video">
          <button className="st-btn" style={{ width: "100%", marginBottom: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "video" });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { assetId: a.id } }], "Replace video");
          }}>
            Replace video
          </button>
          {(["autoplay", "muted", "loop", "controls"] as const).map((k) => (
            <Toggle key={k} label={k[0].toUpperCase() + k.slice(1)} checked={!!node[k]} onChange={(v) => update({ [k]: v }, "Video")} />
          ))}
        </Section>
      );
    case "product-card":
    case "add-to-cart": {
      const live = products.get(node.product.productId);
      return (
        <Section title={node.type === "product-card" ? "Product card" : "Add to cart"}>
          <p className="st-hint" style={{ marginBottom: 8 }}>
            {live ? `${live.title} · ${live.price} (live)` : `${node.product.snapshot?.title ?? `#${node.product.productId}`} (saved copy)`}
          </p>
          {node.type === "product-card" ? (
            <>
              <Text label="Button label" value={node.buttonLabel} onChange={(buttonLabel) => update({ buttonLabel: buttonLabel.slice(0, 60) }, "Card")} />
              {(["image", "title", "price", "button"] as const).map((k) => (
                <Toggle key={k} label={`Show ${k}`} checked={node.show[k]} onChange={(v) => update({ show: { [k]: v } }, "Card")} />
              ))}
            </>
          ) : (
            <>
              <Text label="Label" value={node.label} onChange={(label) => label.trim() && update({ label: label.trim().slice(0, 60) }, "Add to cart")} />
              <Toggle label="Quantity field" checked={node.quantity} onChange={(quantity) => update({ quantity }, "Add to cart")} />
              <Toggle label="Show price" checked={node.showPrice} onChange={(showPrice) => update({ showPrice }, "Add to cart")} />
            </>
          )}
        </Section>
      );
    }
    case "gallery":
      return (
        <Section title="Gallery">
          <div className="st-row">
            <Field label="Layout">
              <select className="st-select" value={node.layout} onChange={(e) => update({ layout: e.target.value }, "Gallery")}>
                <option value="grid">Grid</option>
                <option value="masonry">Masonry</option>
                <option value="strip">Swipe strip</option>
              </select>
            </Field>
            <NumField label="C" title="Columns" value={node.columns} min={1} max={8} onChange={(v, c) => c && update({ columns: v }, "Gallery")} />
          </div>
          <button className="st-btn" style={{ width: "100%" }} onClick={async () => {
            const assets = await pickMedia({ type: "image", multiple: true });
            if (assets.length) useEditor.getState().dispatch([...assets.map((asset) => ({ op: "addAsset", asset }) as VOperation), { op: "updateNode", nodeId: node.id, patch: { assetIds: [...node.assetIds, ...assets.map((a) => a.id)].slice(0, 60) } }], "Add images");
          }}>
            <Plus /> Add images ({node.assetIds.length})
          </button>
        </Section>
      );
    case "spacer":
      return (
        <Section title="Spacer">
          <TokenNumber label="Height" value={node.height} group="space" onChange={(v) => update({ height: v ?? 48 }, "Spacer")} />
        </Section>
      );
    case "embed":
      return (
        <Section title="Embedded project">
          <select className="st-select" value={node.projectId} onChange={(e) => {
            const p = projects.find((x) => x.id === Number(e.target.value));
            update({ projectId: Number(e.target.value), title: p?.title.slice(0, 300) ?? "" }, "Embed");
          }}>
            {!projects.some((p) => p.id === node.projectId) && <option value={node.projectId}>#{node.projectId}</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.type})
              </option>
            ))}
          </select>
          <p className="st-hint" style={{ marginTop: 8 }}>
            Shows the project's published version. Edit it in its own editor and republish to update this page.
          </p>
        </Section>
      );
    case "form":
      return (
        <Section title="Form">
          {node.fields.map((f, i) => (
            <div key={f.id} className="st-listitem">
              <div className="st-row" style={{ gridTemplateColumns: "1fr 90px 26px" }}>
                <input className="st-input" value={f.label} aria-label="Field label" onChange={(e) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, label: e.target.value.slice(0, 200) || "Field" } : x)) }, "Form")} />
                <select className="st-select" value={f.kind} onChange={(e) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)) }, "Form")}>
                  {["email", "text", "tel", "textarea", "checkbox"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <button className="st-btn st-btn--ghost st-icon-btn--sm" disabled={node.fields.length < 2} aria-label="Remove field" onClick={() => update({ fields: node.fields.filter((_, j) => j !== i) }, "Form")}>
                  <Trash2 size={13} />
                </button>
              </div>
              <Toggle label="Required" checked={f.required} onChange={(required) => update({ fields: node.fields.map((x, j) => (j === i ? { ...x, required } : x)) }, "Form")} />
            </div>
          ))}
          <button className="st-btn st-btn--ghost" disabled={node.fields.length >= 12} onClick={() => update({ fields: [...node.fields, { id: `f${Date.now().toString(36)}`, kind: "text", label: "Name", required: false }] }, "Form")}>
            <Plus /> Add field
          </button>
          <Text label="Button" value={node.submitLabel} onChange={(submitLabel) => submitLabel.trim() && update({ submitLabel: submitLabel.slice(0, 60) }, "Form")} />
          <Text label="Thank-you message" value={node.successMessage} onChange={(successMessage) => update({ successMessage: successMessage.slice(0, 300) }, "Form")} />
          <p className="st-hint">Submissions appear under Page settings → Submissions, and can be sent to a webhook.</p>
        </Section>
      );
    case "accordion":
      return (
        <Section title="FAQ">
          {node.items.map((it, i) => (
            <div key={it.id} className="st-listitem">
              <input className="st-input" value={it.title} aria-label="Question" onChange={(e) => update({ items: node.items.map((x, j) => (j === i ? { ...x, title: e.target.value.slice(0, 300) || "Question" } : x)) }, "FAQ")} />
              <textarea className="st-textarea" rows={2} defaultValue={plain(it.body)} aria-label="Answer" onBlur={(e) => update({ items: node.items.map((x, j) => (j === i ? { ...x, body: toParas(e.target.value) } : x)) }, "FAQ")} />
              <button className="st-linkbtn" disabled={node.items.length < 2} onClick={() => update({ items: node.items.filter((_, j) => j !== i) }, "FAQ")}>
                Remove
              </button>
            </div>
          ))}
          <button className="st-btn st-btn--ghost" onClick={() => update({ items: [...node.items, { id: `q${Date.now().toString(36)}`, title: "New question", body: [{ runs: [{ text: "Answer." }] }] }] }, "FAQ")}>
            <Plus /> Add question
          </button>
          <Toggle label="Several open at once" checked={node.allowMultiple} onChange={(allowMultiple) => update({ allowMultiple }, "FAQ")} />
          <Toggle label="FAQ rich results (structured data)" checked={node.faqSchema} onChange={(faqSchema) => update({ faqSchema }, "FAQ")} />
        </Section>
      );
    case "countdown":
      return (
        <Section title="Countdown">
          <Field label="Ends (your time zone)">
            <input className="st-input" type="datetime-local" defaultValue={toLocalInput(node.until)} onBlur={(e) => e.target.value && update({ until: fromLocalInput(e.target.value) }, "Countdown")} />
          </Field>
          <Text label="When it ends, show" value={node.expiredText ?? ""} onChange={(expiredText) => update({ expiredText: expiredText.slice(0, 200) || null }, "Countdown")} />
        </Section>
      );
    case "pricing":
      return (
        <Section title="Pricing">
          {node.tiers.map((tier, i) => {
            const set = (p: Record<string, unknown>) => update({ tiers: node.tiers.map((x, j) => (j === i ? { ...x, ...p } : x)) }, "Pricing");
            return (
              <div key={tier.id} className="st-listitem">
                <div className="st-row">
                  <input className="st-input" value={tier.name} aria-label="Plan name" onChange={(e) => set({ name: e.target.value.slice(0, 100) || "Plan" })} />
                  <div className="st-row" style={{ margin: 0 }}>
                    <input className="st-input" value={tier.price} aria-label="Price" onChange={(e) => set({ price: e.target.value.slice(0, 40) })} />
                    <input className="st-input" value={tier.period ?? ""} aria-label="Period" placeholder="/mo" onChange={(e) => set({ period: e.target.value.slice(0, 40) || undefined })} />
                  </div>
                </div>
                <textarea className="st-textarea" rows={3} aria-label="Features, one per line" defaultValue={tier.features.join("\n")} onBlur={(e) => set({ features: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20) })} />
                <div className="st-row">
                  <input className="st-input" value={tier.cta?.label ?? ""} placeholder="Button label" aria-label="Button label" onChange={(e) => set({ cta: e.target.value ? { label: e.target.value.slice(0, 60), href: tier.cta?.href ?? "#" } : undefined })} />
                  <input className="st-input" value={tier.cta?.href ?? ""} placeholder="Link" aria-label="Button link" onChange={(e) => tier.cta && set({ cta: { ...tier.cta, href: e.target.value || "#" } })} />
                </div>
                <Toggle label="Highlight" checked={!!tier.highlight} onChange={(highlight) => set({ highlight })} />
                <button className="st-linkbtn" disabled={node.tiers.length < 2} onClick={() => update({ tiers: node.tiers.filter((_, j) => j !== i) }, "Pricing")}>
                  Remove plan
                </button>
              </div>
            );
          })}
          <button className="st-btn st-btn--ghost" disabled={node.tiers.length >= 4} onClick={() => update({ tiers: [...node.tiers, { id: `t${Date.now().toString(36)}`, name: "Plan", price: "0", features: [] }] }, "Pricing")}>
            <Plus /> Add plan
          </button>
        </Section>
      );
    case "testimonial":
      return (
        <Section title="Testimonial">
          <Text label="Quote" value={plain(node.quote)} multiline onChange={(v) => update({ quote: toParas(v) }, "Testimonial")} />
          <div className="st-row">
            <Text label="Name" value={node.author} onChange={(author) => update({ author: author.slice(0, 120) }, "Testimonial")} />
            <Text label="Role" value={node.role ?? ""} onChange={(role) => update({ role: role.slice(0, 120) || null }, "Testimonial")} />
          </div>
          <NumField label="★" title="Rating (0 hides)" value={node.rating ?? 0} min={0} max={5} step={0.5} precision={1} onChange={(v, c) => c && update({ rating: v || null }, "Testimonial")} />
          <button className="st-btn st-btn--ghost" style={{ marginTop: 8 }} onClick={async () => {
            const [a] = await pickMedia({ type: "image", title: "Choose a photo" });
            if (a) useEditor.getState().dispatch([{ op: "addAsset", asset: a }, { op: "updateNode", nodeId: node.id, patch: { avatarAssetId: a.id } }], "Avatar");
          }}>
            <ImageIcon /> {node.avatarAssetId ? "Replace photo" : "Add photo"}
          </button>
        </Section>
      );
    case "icon-list":
      return (
        <Section title="Icon list">
          <Field label="Icon">
            <select className="st-select" value={node.icon} onChange={(e) => update({ icon: e.target.value }, "Icons")}>
              {["check", "star", "heart", "truck", "shield", "leaf", "gift", "clock", "arrow", "sparkle", "plus", "x"].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          <textarea className="st-textarea" rows={4} aria-label="Items, one per line" defaultValue={node.items.map((i) => i.text).join("\n")} onBlur={(e) => {
            const lines = e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30);
            if (lines.length) update({ items: lines.map((text, i) => ({ id: node.items[i]?.id ?? `i${i}${Date.now().toString(36)}`, text: text.slice(0, 300), ...(node.items[i]?.icon ? { icon: node.items[i].icon } : {}) })) }, "Icon list");
          }} />
          <p className="st-hint">One item per line.</p>
        </Section>
      );
    case "divider":
      return (
        <Section title="Divider">
          <p className="st-hint">Style the line under Style → Border.</p>
        </Section>
      );
    default:
      return (
        <Section title="Box">
          <Text label="Name (Navigator)" value={node.name ?? ""} onChange={(name) => update({ name: name.slice(0, 300) || null }, "Rename")} />
          <Text label="Anchor (#id)" value={node.anchor ?? ""} onChange={(v) => {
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
        <Section title="Arrange children">
          {(type === "stack" || (type !== "grid" && s.direction)) && (
            <Ov k="direction" ed={ed}>
              <Field label="Direction">
                <Seg label="Direction" value={s.direction ?? "column"} options={[{ value: "column", label: "↓ Vertical" }, { value: "row", label: "→ Horizontal" }]} onChange={(direction) => ed.set({ direction })} />
              </Field>
            </Ov>
          )}
          {(type === "grid" || s.columns) && (
            <Ov k="columns" ed={ed}>
              <Field label="Columns">
                <Seg label="Columns" value={String(s.columns ?? 1)} options={["1", "2", "3", "4", "5", "6"].map((c) => ({ value: c, label: c }))} onChange={(c) => ed.set({ columns: Number(c) })} />
              </Field>
            </Ov>
          )}
          <Ov k="gap" ed={ed}>
            <Field label="Gap">
              <TokenNumber label="Gap" value={s.gap} group="space" onChange={(gap) => ed.set({ gap })} />
            </Field>
          </Ov>
          <div className="st-row">
            <Ov k="align" ed={ed}>
              <Field label="Align">
                <select className="st-select" value={s.align ?? ""} onChange={(e) => ed.set({ align: e.target.value || null })}>
                  <option value="">Default</option>
                  {["start", "center", "end", "stretch"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
            </Ov>
            <Ov k="justify" ed={ed}>
              <Field label="Distribute">
                <select className="st-select" value={s.justify ?? ""} onChange={(e) => ed.set({ justify: e.target.value || null })}>
                  <option value="">Default</option>
                  {["start", "center", "end", "between", "around"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
            </Ov>
          </div>
          {type === "stack" && s.direction === "row" && (
            <Ov k="wrap" ed={ed}>
              <Toggle label="Wrap onto new lines" checked={s.wrap ?? false} onChange={(wrap) => ed.set({ wrap })} />
            </Ov>
          )}
        </Section>
      )}
      <Section title="Size">
        <Ov k="width" ed={ed}>
          <Field label="Width">
            <Seg label="Width" value={typeof s.width === "number" ? "px" : (s.width ?? "auto")} options={[{ value: "auto", label: "Auto" }, { value: "fill", label: "Fill" }, { value: "fit", label: "Hug" }, { value: "px", label: "Fixed" }]} onChange={(w) => ed.set({ width: w === "px" ? 480 : w === "auto" ? null : w })} />
          </Field>
          {typeof s.width === "number" && <NumField label="W" value={s.width} min={1} max={8000} onChange={(v, c) => ed.set({ width: v }, c ? undefined : "w")} />}
        </Ov>
        <div className="st-row">
          <Ov k="maxWidth" ed={ed}>
            <Field label="Max width">
              <NumField label="↔" title="Max width (px)" value={typeof s.maxWidth === "number" ? s.maxWidth : 0} min={0} max={8000} step={10} onChange={(v, c) => ed.set({ maxWidth: v || null }, c ? undefined : "mw")} />
            </Field>
          </Ov>
          <Ov k="minHeight" ed={ed}>
            <Field label="Min height">
              <select className="st-select" value={s.minHeight === "screen" ? "screen" : s.minHeight ? "px" : ""} onChange={(e) => ed.set({ minHeight: e.target.value === "screen" ? "screen" : e.target.value === "px" ? 400 : null })}>
                <option value="">Auto</option>
                <option value="screen">Full screen</option>
                <option value="px">Fixed</option>
              </select>
            </Field>
          </Ov>
        </div>
        {typeof s.minHeight === "number" && <NumField label="H" title="Min height (px)" value={s.minHeight} min={0} max={8000} onChange={(v, c) => ed.set({ minHeight: v }, c ? undefined : "mh")} />}
        {type === "image" && (
          <Ov k="aspectRatio" ed={ed}>
            <Field label="Shape">
              <Seg label="Aspect ratio" value={String(s.aspectRatio ?? "")} options={[{ value: "", label: "Natural" }, { value: "1", label: "1:1" }, { value: "0.8", label: "4:5" }, { value: "1.5", label: "3:2" }, { value: "1.7778", label: "16:9" }]} onChange={(v) => ed.set({ aspectRatio: v ? Number(v) : null })} />
            </Field>
          </Ov>
        )}
        {t.kind === "node" && (
          <Ov k="span" ed={ed}>
            <Field label="Grid span">
              <NumField label="⇥" title="Columns spanned inside a grid" value={s.span ?? 1} min={1} max={12} onChange={(v, c) => c && ed.set({ span: v > 1 ? v : null })} />
            </Field>
          </Ov>
        )}
      </Section>
      <Section title="Spacing">
        <div className="st-spacing">
          {(["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const).map((k) => (
            <Ov key={k} k={k} ed={ed}>
              <Field label={k.replace("padding", "Padding ").toLowerCase()}>
                <TokenNumber label={k} value={s[k]} group="space" onChange={(v) => ed.set({ [k]: v })} />
              </Field>
            </Ov>
          ))}
          {(["marginTop", "marginBottom"] as const).map((k) => (
            <Ov key={k} k={k} ed={ed}>
              <Field label={k.replace("margin", "Margin ").toLowerCase()}>
                <TokenNumber label={k} value={s[k]} group="space" onChange={(v) => ed.set({ [k]: v })} />
              </Field>
            </Ov>
          ))}
        </div>
      </Section>
      <Section title="Visibility">
        <Ov k="hidden" ed={ed}>
          <Toggle label={ed.isBase ? "Hidden on every screen" : `Hidden on ${ed.artboard.name} & smaller`} checked={!!s.hidden} onChange={(hidden) => ed.set({ hidden })} />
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
      <Section title="Background">
        <Ov k="background" ed={ed}>
          <Seg
            label="Background"
            value={bg?.type ?? "none"}
            options={[
              { value: "none", label: "None" },
              { value: "solid", label: "Colour" },
              { value: "gradient", label: "Gradient" },
              { value: "image", label: "Image" },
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
            {bg?.type === "solid" && <TokenColor label="Background colour" value={bg.color} allowNone={false} onChange={(c) => c && setBg({ type: "solid", color: c })} />}
            {bg?.type === "gradient" && (
              <div className="st-row">
                <ColorField label="From" value={bg.stops[0].color} onChange={(c) => setBg({ ...bg, stops: [{ color: c, at: 0 }, bg.stops[bg.stops.length - 1]] })} />
                <ColorField label="To" value={bg.stops[bg.stops.length - 1].color} onChange={(c) => setBg({ ...bg, stops: [bg.stops[0], { color: c, at: 1 }] })} />
              </div>
            )}
            {bg?.type === "image" && (
              <Field label="Darken (for legible text)">
                <input type="range" min={0} max={90} value={bg.overlay ? Math.round((parseInt(bg.overlay.slice(7, 9) || "00", 16) / 255) * 100) : 0} onChange={(e) => {
                  const a = Math.round((Number(e.target.value) / 100) * 255).toString(16).padStart(2, "0");
                  ed.set({ background: { ...bg, overlay: Number(e.target.value) ? `#000000${a}` : undefined } }, "ov");
                }} />
              </Field>
            )}
          </div>
        </Ov>
      </Section>
      <Section title="Typography">
        <Ov k="color" ed={ed}>
          <Field label="Text colour">
            <TokenColor label="Text colour" value={s.color} onChange={(color) => ed.set({ color })} />
          </Field>
        </Ov>
        <div className="st-row">
          <Ov k="fontFamily" ed={ed}>
            <Field label="Font">
              <select className="st-select" value={s.fontFamily ?? ""} onChange={(e) => ed.set({ fontFamily: e.target.value || null })}>
                <option value="">Inherit</option>
                <option value={tokenRef("font", "heading")}>Heading ({doc.tokens?.font?.heading})</option>
                <option value={tokenRef("font", "body")}>Body ({doc.tokens?.font?.body})</option>
                {FONTS.map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.family}
                  </option>
                ))}
              </select>
            </Field>
          </Ov>
          <Ov k="fontSize" ed={ed}>
            <Field label="Size">
              <TokenNumber label="Size" value={s.fontSize} group="text" min={4} max={400} onChange={(fontSize) => ed.set({ fontSize })} />
            </Field>
          </Ov>
        </div>
        <div className="st-row st-row--3">
          <Ov k="fontWeight" ed={ed}>
            <Field label="Weight">
              <select className="st-select" value={s.fontWeight ?? ""} onChange={(e) => ed.set({ fontWeight: e.target.value ? Number(e.target.value) : null })}>
                <option value="">None</option>
                {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </Field>
          </Ov>
          <Ov k="lineHeight" ed={ed}>
            <Field label="Line">
              <NumField label="↕" title="Line height" value={s.lineHeight ?? 1.5} min={0.5} max={4} step={0.05} precision={2} onChange={(v, c) => ed.set({ lineHeight: v }, c ? undefined : "lh")} />
            </Field>
          </Ov>
          <Ov k="letterSpacing" ed={ed}>
            <Field label="Spacing">
              <NumField label="↔" title="Letter spacing (em)" value={s.letterSpacing ?? 0} min={-0.5} max={2} step={0.01} precision={2} onChange={(v, c) => ed.set({ letterSpacing: v }, c ? undefined : "ls")} />
            </Field>
          </Ov>
        </div>
        <div className="st-row">
          <Ov k="textAlign" ed={ed}>
            <Seg label="Text align" value={s.textAlign ?? "left"} options={(["left", "center", "right"] as const).map((v) => ({ value: v, label: v[0].toUpperCase() }))} onChange={(textAlign) => ed.set({ textAlign })} />
          </Ov>
          <Ov k="transform" ed={ed}>
            <select className="st-select" aria-label="Case" value={s.transform ?? "none"} onChange={(e) => ed.set({ transform: e.target.value === "none" ? null : e.target.value })}>
              <option value="none">Aa</option>
              <option value="uppercase">AA</option>
              <option value="lowercase">aa</option>
              <option value="capitalize">Title</option>
            </select>
          </Ov>
        </div>
      </Section>
      <Section title="Shape">
        <div className="st-row">
          <Ov k="radius" ed={ed}>
            <Field label="Corners">
              <TokenNumber label="Radius" value={s.radius} group="radius" onChange={(radius) => ed.set({ radius })} />
            </Field>
          </Ov>
          <Ov k="shadow" ed={ed}>
            <Field label="Shadow">
              <select className="st-select" value={typeof s.shadow === "string" ? (parseTokenRef(s.shadow)?.key ?? "") : ""} onChange={(e) => ed.set({ shadow: e.target.value ? tokenRef("shadow", e.target.value) : null })}>
                <option value="">None</option>
                {tokenKeys(doc, "shadow").map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Field>
          </Ov>
        </div>
        <Ov k="border" ed={ed}>
          <Toggle label="Border" checked={!!s.border} onChange={(on) => ed.set({ border: on ? { width: 1, color: tokenRef("color", "border"), style: "solid" } : null })} />
          {s.border && (
            <div className="st-row">
              <NumField label="W" title="Border width" value={s.border.width} min={0} max={40} onChange={(v, c) => c && ed.set({ border: { ...s.border!, width: v } })} />
              <select className="st-select" value={s.border.style ?? "solid"} onChange={(e) => ed.set({ border: { ...s.border!, style: e.target.value } })}>
                {["solid", "dashed", "dotted"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
          )}
        </Ov>
        <Ov k="opacity" ed={ed}>
          <Field label="Opacity">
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
  const COLOR_LABELS: Record<string, string> = { primary: "Primary", "on-primary": "On primary", secondary: "Secondary", accent: "Accent", background: "Background", surface: "Surface", text: "Text", muted: "Muted text", border: "Lines" };
  return (
    <>
      <div className="st-insp-head">
        <div>
          <small>Page</small>
          <b>Global design</b>
        </div>
      </div>
      <p className="st-hint" style={{ padding: "0 14px 10px" }}>
        Change a token once and every section that uses it updates. Select something on the page to edit it.
      </p>
      <Section
        title="Colours"
        right={
          <button className="st-linkbtn" title="Reset tokens from the site brand" onClick={async () => {
            try {
              const r = await api.brand();
              dispatch([{ op: "setTokens", tokens: tokensFromBrand(r.brand) }], "Tokens from brand");
              notify("success", r.brand ? "Design tokens updated from your brand." : "No brand saved yet, so neutral defaults are used.");
            } catch (e) {
              notify("error", (e as Error).message);
            }
          }}>
            <Wand2 size={11} /> From brand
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
      <Section title="Fonts">
        {(["heading", "body"] as const).map((k) => (
          <Field key={k} label={k === "heading" ? "Headings" : "Body text"}>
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
      <Section title="Type scale">
        <div className="st-tscale">
          {Object.entries(tokens.text ?? {}).map(([k, v]) => (
            <label key={k}>
              <span style={{ fontSize: Math.min(22, Math.max(10, v / 2.6)) }}>{k}</span>
              <NumField label="" title={`Text ${k} (px)`} value={v} min={8} max={200} onChange={(n, c) => set({ text: { ...tokens.text, [k]: n } }, c ? undefined : `t:${k}`)} />
            </label>
          ))}
        </div>
      </Section>
      <Section title="Corners">
        <NumField label="R" title="Corner radius (md); sm and lg follow" value={tokens.radius?.md ?? 10} min={0} max={48} onChange={(r, c) => set({ radius: { none: 0, sm: Math.round(r / 2), md: r, lg: r * 2, full: 999 } }, c ? undefined : "r")} />
      </Section>
      <Section title="Page">
        <p className="st-hint">
          <Link2 size={11} /> URL, SEO, layout and homepage are in <b>Page settings</b> (top bar).
        </p>
      </Section>
    </>
  );
}

export type { VNodeStyle };
