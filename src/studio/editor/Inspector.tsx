import { valueLabel } from "../labels";
import { __, _n, _x, sprintf } from "@wordpress/i18n";
import { useShallow } from "zustand/react/shallow";
import { useId, useLayoutEffect, useMemo, useRef } from "react";
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, AlignLeft, AlignCenter, AlignRight, Trash2, Copy, Plus, X, RotateCcw, ArrowUpToLine, ArrowDownToLine, Image as ImageIcon, Group, Ungroup } from "lucide-react";
import type { VAnimation, VDocument, VEasing, VFill, VFrame, VLayer, VPreset, VScene } from "@vastcr/engine/core";
import { baseArtboard, resolveFrame, resolveFontSize, PRESETS_BY_KIND, PRESET_LABELS, newId, ARTBOARD_PRESETS, sceneHeight } from "@vastcr/engine/core";

function artboardOf(doc: VDocument, id?: string) {
  return doc.artboards.find((a) => a.id === id) ?? doc.artboards[0];
}
import type { VOperation } from "@vastcr/engine/ops";
import { adaptSceneToArtboard } from "@vastcr/engine/build";
import { useEditor, currentArtboard, currentScene, selectedLayers } from "../store";
import { Accordion, AccordionToggle, Section } from "../ui/Accordion";
import { NumField, ColorField, Seg, Field } from "../ui/fields";
import { FONTS } from "../../shared/fonts";
import { pickMedia } from "../media";
import { layerIcon } from "./LeftPanel";
import { groupSelection, ungroupSelection } from "./groupActions";
import { EffectInspector } from "./EffectInspector";
import { EFFECT_LABELS } from "./factory";
import { planMotion } from "./addMotion";
import { MAX_SCENE, MIN_SCENE, setSceneLength } from "./sceneLength";
import { revealDelta } from "./reveal";
import { confirmDialog } from "../ui/Confirm";
import { InteractionControls, KeyframeTable, PresetPicker, ShadowControls, TextFxControls, toKeyframes } from "./MotionControls";

const EASINGS: VEasing[] = ["easeOutCubic", "easeOutQuart", "easeOutExpo", "easeInOutCubic", "easeInOutExpo", "easeOutBack", "spring", "easeOut", "easeIn", "easeInOut", "linear"];

export function Inspector() {
  const layers = useEditor(useShallow(selectedLayers));
  const mode = useEditor((s) => s.mode);
  return (
    <aside className="st-right" aria-label={__("Inspector", "vastcr")}>
      <div className="st-scroll">{layers.length === 0 ? <SceneInspector /> : layers.length > 1 ? <MultiInspector layers={layers} /> : <LayerInspector layer={layers[0]} motionFirst={mode === "animate"} />}</div>
    </aside>
  );
}

/* ───────── helpers ───────── */
function useUpdate() {
  const dispatch = useEditor((s) => s.dispatch);
  const artboard = useEditor(currentArtboard)!;
  const doc = useEditor((s) => s.doc)!;
  const ab = artboard.id !== doc.artboards[0].id ? artboard.id : undefined;
  return {
    /** Frame edits go to the current artboard (override on non-base artboards). */
    frame: (layerId: string, patch: Partial<VFrame>, live = false) =>
      dispatch([{ op: "updateLayer", layerId, artboardId: ab, patch: { frame: patch } }], "Edit frame", live ? { coalesce: `frame-${layerId}-${Object.keys(patch).join()}` } : undefined),
    /** Shared (all artboards) property edits. */
    patch: (layerId: string, patch: Record<string, unknown>, label = "Edit", live = false) =>
      dispatch([{ op: "updateLayer", layerId, patch }], label, live ? { coalesce: `patch-${layerId}-${Object.keys(patch).join()}` } : undefined),
    dispatch,
    ab,
  };
}

/** The inspector's sections, one open at a time. */
function InspectorAccordion({ children }: { children: React.ReactNode }) {
  const open = useEditor((s) => s.inspectorSection);
  const setOpen = useEditor((s) => s.setInspectorSection);
  return (
    <Accordion open={open} onChange={setOpen}>
      {children}
    </Accordion>
  );
}

type TextLayer = Extract<VLayer, { type: "text" }>;
const lineOf = (p: TextLayer["paragraphs"][number]) => p.runs.map((r) => r.text).join("");

/**
 * The layer's words, one line per paragraph. Commits on blur (one undo entry); an
 * unchanged line keeps its runs, a changed one keeps its first run's formatting.
 */
function TextContent({ layer, onCommit }: { layer: TextLayer; onCommit: (paragraphs: TextLayer["paragraphs"]) => void }) {
  const value = layer.paragraphs.map(lineOf).join("\n");
  const commit = (next: string) => {
    if (next === value || !next.trim()) return;
    const paragraphs = next.split("\n").map((line, i) => {
      const old = layer.paragraphs[Math.min(i, layer.paragraphs.length - 1)];
      if (layer.paragraphs[i] && lineOf(old) === line) return old;
      const { text: _t, href: _h, ...fmt } = old.runs[0] ?? { text: "" };
      return { runs: [{ ...fmt, text: line.slice(0, 5000) }] };
    });
    onCommit(paragraphs);
  };
  return (
    <Field label={__("Content", "vastcr")}>
      <textarea
        key={`${layer.id}:${value}`}
        className="st-textarea"
        rows={Math.min(6, Math.max(2, layer.paragraphs.length))}
        defaultValue={value}
        aria-label={__("Text content", "vastcr")}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation(); // editor shortcuts (Delete, arrows) must not act on the layer
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur();
        }}
      />
      <p className="st-hint" style={{ margin: "4px 0 8px" }}>
        {__("Or double-click the text on the stage.", "vastcr")}
      </p>
    </Field>
  );
}

/* ───────── single layer ───────── */
function LayerInspector({ layer, motionFirst }: { layer: VLayer; motionFirst: boolean }) {
  const doc = useEditor((s) => s.doc)!;
  const artboard = useEditor(currentArtboard)!;
  const scene = useEditor(currentScene)!;
  const u = useUpdate();
  const base = baseArtboard(doc);
  const f = resolveFrame(layer, base, artboard);
  const Icon = layerIcon(layer);
  const hasOverride = !!(u.ab && layer.overrides?.[u.ab]);
  const H = sceneHeight(scene, artboard);

  const align = (kind: "l" | "c" | "r" | "t" | "m" | "b") => {
    const p: Partial<VFrame> = {};
    if (kind === "l") p.x = 0;
    if (kind === "c") p.x = Math.round((artboard.width - f.w) / 2);
    if (kind === "r") p.x = Math.round(artboard.width - f.w);
    if (kind === "t") p.y = 0;
    if (kind === "m") p.y = Math.round((H - f.h) / 2);
    if (kind === "b") p.y = Math.round(H - f.h);
    u.frame(layer.id, p);
  };

  const hasLink = layer.type !== "button" && layer.type !== "product-card" && layer.type !== "hotspot";

  const motion = <MotionSection layer={layer} scene={scene} />;
  return (
    <InspectorAccordion>
      <div className="st-section" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="st-layer__icon" style={{ background: "var(--st-raised)", borderRadius: 7, width: 28, height: 28 }}>
          <Icon size={14} />
        </span>
        <input className="st-input" aria-label={__("Layer name", "vastcr")} value={layer.name} onChange={(e) => u.patch(layer.id, { name: e.target.value.slice(0, 300) }, "Rename", true)} />
        {layer.type === "group" && (
          <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Ungroup", "vastcr")} title={__("Ungroup (⇧⌘G)", "vastcr")} onClick={() => ungroupSelection((k, t) => useEditor.getState().notify(k, t))}>
            <Ungroup size={15} />
          </button>
        )}
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Duplicate layer", "vastcr")} title={__("Duplicate (⌘D)", "vastcr")} onClick={() => u.dispatch([{ op: "duplicateLayer", layerId: layer.id, newId: newId("l") }], "Duplicate")}>
          <Copy size={15} />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn st-btn--danger" aria-label={__("Delete layer", "vastcr")} title={__("Delete", "vastcr")} onClick={() => u.dispatch([{ op: "deleteLayer", layerId: layer.id }], "Delete layer")}>
          <Trash2 size={15} />
        </button>
      </div>
      {motionFirst && motion}
      <Section
        id="layout"
        title={u.ab ? sprintf(__("Layout · %s", "vastcr"), artboard.name) : __("Layout", "vastcr")}
        action={
          hasOverride ? (
            <button className="st-btn st-btn--ghost" style={{ height: 22, padding: "0 6px", fontSize: 11 }} title={__("Use the scaled desktop layout on this artboard", "vastcr")} onClick={() => u.patch(layer.id, { overrides: { [u.ab!]: null } }, "Reset artboard layout")}>
              <RotateCcw size={12} /> {__("Reset", "vastcr")}
            </button>
          ) : undefined
        }
      >
        <div className="st-row">
          <NumField label="X" value={f.x} onChange={(v, c) => u.frame(layer.id, { x: v }, !c)} />
          <NumField label="Y" value={f.y} onChange={(v, c) => u.frame(layer.id, { y: v }, !c)} />
        </div>
        <div className="st-row">
          <NumField label="W" value={f.w} min={1} onChange={(v, c) => u.frame(layer.id, { w: v }, !c)} />
          <NumField label="H" value={f.h} min={1} onChange={(v, c) => u.frame(layer.id, { h: v }, !c)} />
        </div>
        <div className="st-row">
          <NumField label="↻" title={__("Rotation", "vastcr")} value={f.rotation} min={-360} max={360} precision={1} onChange={(v, c) => u.frame(layer.id, { rotation: v }, !c)} />
          <NumField label="α" title={__("Opacity %", "vastcr")} value={Math.round(f.opacity * 100)} min={0} max={100} onChange={(v, c) => u.frame(layer.id, { opacity: v / 100 }, !c)} />
        </div>
        <div className="st-inline" style={{ justifyContent: "space-between", marginTop: 4 }}>
          <div className="st-seg" role="group" aria-label={__("Align horizontally", "vastcr")}>
            <button title={__("Align left", "vastcr")} aria-label={__("Align left", "vastcr")} onClick={() => align("l")}>
              <AlignStartVertical />
            </button>
            <button title={__("Align centre", "vastcr")} aria-label={__("Align centre", "vastcr")} onClick={() => align("c")}>
              <AlignCenterVertical />
            </button>
            <button title={__("Align right", "vastcr")} aria-label={__("Align right", "vastcr")} onClick={() => align("r")}>
              <AlignEndVertical />
            </button>
          </div>
          <div className="st-seg" role="group" aria-label={__("Align vertically", "vastcr")}>
            <button title={__("Align top", "vastcr")} aria-label={__("Align top", "vastcr")} onClick={() => align("t")}>
              <AlignStartHorizontal />
            </button>
            <button title={__("Align middle", "vastcr")} aria-label={__("Align middle", "vastcr")} onClick={() => align("m")}>
              <AlignCenterHorizontal />
            </button>
            <button title={__("Align bottom", "vastcr")} aria-label={__("Align bottom", "vastcr")} onClick={() => align("b")}>
              <AlignEndHorizontal />
            </button>
          </div>
        </div>
        <div className="st-inline" style={{ marginTop: 8 }}>
          <button className="st-btn" style={{ flex: 1 }} onClick={() => u.dispatch([{ op: "reorderLayer", layerId: layer.id, index: 999 }], "Bring to front")}>
            <ArrowUpToLine /> {__("Front", "vastcr")}
          </button>
          <button className="st-btn" style={{ flex: 1 }} onClick={() => u.dispatch([{ op: "reorderLayer", layerId: layer.id, index: 0 }], "Send to back")}>
            <ArrowDownToLine /> {__("Back", "vastcr")}
          </button>
        </div>
        {u.ab && (
          <label className="st-inline" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={!!layer.hiddenOn?.includes(u.ab)}
              onChange={(e) => {
                const set = new Set(layer.hiddenOn ?? []);
                if (e.target.checked) set.add(u.ab!);
                else set.delete(u.ab!);
                u.patch(layer.id, { hiddenOn: [...set] }, "Responsive visibility");
              }}
            />
            {sprintf(__("Hide on %s", "vastcr"), artboard.name)}
          </label>
        )}
      </Section>

      <TypeSection layer={layer} doc={doc} />
      <AppearanceSection layer={layer} />
      {!motionFirst && motion}
      <Section id="interaction" title={__("Interaction", "vastcr")}>
        <InteractionControls layer={layer} patch={(p, label, live) => u.patch(layer.id, p, label, live)} />
      </Section>
      {hasLink && (
        <Section id="link" title={__("Link", "vastcr")}>
          <input
            className="st-input"
            placeholder="https://… or /page"
            aria-label={__("Link URL", "vastcr")}
            defaultValue={layer.link?.href ?? ""}
            key={layer.id + (layer.link?.href ?? "")}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v === (layer.link?.href ?? "")) return;
              if (!v) u.patch(layer.id, { link: null }, "Remove link");
              else if (/^(https?:\/\/|\/|#|mailto:|tel:)/.test(v)) u.patch(layer.id, { link: { href: v } }, "Set link");
              else useEditor.getState().notify("error", __("Links must start with https://, /, #, mailto: or tel:", "vastcr"));
            }}
          />
        </Section>
      )}
      <ScrollSection layer={layer} />
      <Section id="a11y" title={__("Accessibility", "vastcr")}>
        {layer.type === "image" ? (
          <Field label={__("Alternative text", "vastcr")}>
            <textarea className="st-textarea" rows={2} defaultValue={layer.alt ?? ""} key={layer.id} onBlur={(e) => u.patch(layer.id, { alt: e.target.value.slice(0, 500) }, "Alt text")} />
          </Field>
        ) : (
          <Field label={__("Label for screen readers", "vastcr")}>
            <input className="st-input" defaultValue={layer.a11y?.label ?? ""} key={layer.id} onBlur={(e) => u.patch(layer.id, { a11y: { label: e.target.value.slice(0, 300) } }, "Accessible label")} />
          </Field>
        )}
        <label className="st-inline" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={!!layer.a11y?.decorative} onChange={(e) => u.patch(layer.id, { a11y: { decorative: e.target.checked } }, "Decorative")} />
          {__("Decorative (hidden from assistive technology)", "vastcr")}
        </label>
      </Section>
    </InspectorAccordion>
  );
}

function TypeSection({ layer, doc }: { layer: VLayer; doc: VDocument }) {
  const u = useUpdate();
  switch (layer.type) {
    case "effect":
      return (
        <Section id="type" title={EFFECT_LABELS[layer.fx.kind]}>
          <EffectInspector layer={layer} patch={(p, label, live) => u.patch(layer.id, p, label, live)} />
        </Section>
      );
    case "text": {
      const s = layer.style;
      const set = (p: Partial<typeof s>, live = false) => u.patch(layer.id, { style: p }, "Text style", live);
      return (
        <Section id="type" title={__("Text", "vastcr")}>
          <TextContent layer={layer} onCommit={(paragraphs) => u.patch(layer.id, { paragraphs }, "Edit text")} />
          <Field label={__("Font", "vastcr")}>
            <select className="st-select" value={s.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
              {FONTS.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.family}
                </option>
              ))}
            </select>
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField
              label={__("Size", "vastcr")}
              title={u.ab ? __("Font size on this artboard", "vastcr") : __("Font size", "vastcr")}
              value={Math.round(resolveFontSize(layer, s.fontSize, baseArtboard(doc), artboardOf(doc, u.ab)) * 10) / 10}
              min={4}
              max={800}
              precision={1}
              onChange={(v, c) => (u.ab ? u.dispatch([{ op: "updateLayer", layerId: layer.id, artboardId: u.ab, patch: { style: { fontSize: v } } }], "Font size", !c ? { coalesce: `fs-${layer.id}` } : undefined) : set({ fontSize: v }, !c))}
            />
            <select className="st-select" aria-label={__("Weight", "vastcr")} value={s.fontWeight} onChange={(e) => set({ fontWeight: Number(e.target.value) })}>
              {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                <option key={w} value={w}>
                  {w === 300 ? __("Light", "vastcr") : w === 400 ? __("Regular", "vastcr") : w === 500 ? __("Medium", "vastcr") : w === 600 ? __("Semibold", "vastcr") : w === 700 ? __("Bold", "vastcr") : w === 800 ? __("Extra bold", "vastcr") : __("Black", "vastcr")}
                </option>
              ))}
            </select>
          </div>
          <div className="st-row">
            <NumField label={__("LH", "vastcr")} title={__("Line height", "vastcr")} value={s.lineHeight} min={0.5} max={4} step={0.05} precision={2} onChange={(v, c) => set({ lineHeight: v }, !c)} />
            <NumField label={__("LS", "vastcr")} title={__("Letter spacing (em)", "vastcr")} value={s.letterSpacing} min={-0.5} max={2} step={0.005} precision={3} onChange={(v, c) => set({ letterSpacing: v }, !c)} />
          </div>
          <Field label={__("Colour", "vastcr")}>
            <ColorField label={__("Text colour", "vastcr")} value={s.color} onChange={(c) => set({ color: c })} />
          </Field>
          <div className="st-inline" style={{ marginTop: 10, justifyContent: "space-between" }}>
            <Seg label={__("Alignment", "vastcr")} value={s.align} onChange={(v) => set({ align: v })} options={[{ value: "left", label: <AlignLeft />, title: __("Left", "vastcr") }, { value: "center", label: <AlignCenter />, title: __("Centre", "vastcr") }, { value: "right", label: <AlignRight />, title: __("Right", "vastcr") }]} />
            <Seg label={__("Vertical alignment", "vastcr")} value={s.verticalAlign} onChange={(v) => set({ verticalAlign: v })} options={[{ value: "top", label: "T" }, { value: "middle", label: "M" }, { value: "bottom", label: "B" }]} />
          </div>
          <div className="st-row" style={{ marginTop: 10 }}>
            <Field label={__("Case", "vastcr")}>
              <select className="st-select" value={s.transform} onChange={(e) => set({ transform: e.target.value as typeof s.transform })}>
                <option value="none">{__("As typed", "vastcr")}</option>
                <option value="uppercase">{__("UPPERCASE", "vastcr")}</option>
                <option value="lowercase">{__("lowercase", "vastcr")}</option>
                <option value="capitalize">{__("Capitalize", "vastcr")}</option>
              </select>
            </Field>
            <Field label={__("HTML tag", "vastcr")}>
              <select className="st-select" value={layer.tag} onChange={(e) => u.patch(layer.id, { tag: e.target.value }, "Tag")}>
                {["h1", "h2", "h3", "h4", "p", "blockquote", "span"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
          </div>
          <label className="st-inline" style={{ marginTop: 6 }}>
            <input type="checkbox" checked={s.italic} onChange={(e) => set({ italic: e.target.checked })} /> {__("Italic", "vastcr")}
          </label>
          <p className="st-hint" style={{ marginTop: 8 }}>
            {__("Double-click the text on the canvas to edit it.", "vastcr")}
          </p>
        </Section>
      );
    }
    case "image":
      return (
        <Section id="type" title={__("Image", "vastcr")}>
          <div className="st-inline" style={{ marginBottom: 8 }}>
            <img src={doc.assets[layer.assetId]?.src} alt="" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 8, border: "1px solid var(--st-border)" }} />
            <button
              className="st-btn"
              onClick={async () => {
                const [a] = await pickMedia({ type: "image", title: __("Replace image", "vastcr") });
                if (a) u.dispatch([...(doc.assets[a.id] ? [] : [{ op: "addAsset", asset: a } as VOperation]), { op: "updateLayer", layerId: layer.id, patch: { assetId: a.id } }], "Replace image");
              }}
            >
              <ImageIcon /> {__("Replace", "vastcr")}
            </button>
          </div>
          <Seg label={__("Fit", "vastcr")} value={layer.fit} onChange={(v) => u.patch(layer.id, { fit: v }, "Fit")} options={[{ value: "cover", label: __("Fill", "vastcr") }, { value: "contain", label: __("Fit", "vastcr") }]} />
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label={__("FX", "vastcr")} title={__("Focal point X %", "vastcr")} value={Math.round(layer.focalX * 100)} min={0} max={100} onChange={(v, c) => u.patch(layer.id, { focalX: v / 100 }, "Focal point", !c)} />
            <NumField label={__("FY", "vastcr")} title={__("Focal point Y %", "vastcr")} value={Math.round(layer.focalY * 100)} min={0} max={100} onChange={(v, c) => u.patch(layer.id, { focalY: v / 100 }, "Focal point", !c)} />
          </div>
          <span className="st-label">{__("Adjustments", "vastcr")}</span>
          {(
            [
              ["brightness", __("Brightness", "vastcr"), 0, 2],
              ["contrast", __("Contrast", "vastcr"), 0, 2],
              ["saturate", __("Saturation", "vastcr"), 0, 2],
              ["grayscale", __("Mono", "vastcr"), 0, 1],
            ] as const
          ).map(([k, label, min, max]) => (
            <label key={k} className="st-inline" style={{ marginBottom: 4 }}>
              <span className="st-hint" style={{ width: 70 }}>
                {label}
              </span>
              <input
                type="range"
                className="st-range"
                min={min}
                max={max}
                step={0.01}
                value={layer.filter?.[k] ?? (k === "grayscale" ? 0 : 1)}
                onChange={(e) => u.patch(layer.id, { filter: { brightness: 1, contrast: 1, saturate: 1, grayscale: 0, blur: 0, ...(layer.filter ?? {}), [k]: Number(e.target.value) } }, "Adjust", true)}
              />
            </label>
          ))}
        </Section>
      );
    case "shape":
      return (
        <Section id="type" title={__("Shape", "vastcr")}>
          <FillEditor fill={layer.fill} onChange={(fill) => u.patch(layer.id, { fill }, "Fill")} allowNone />
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label={__("SW", "vastcr")} title={__("Stroke width", "vastcr")} value={layer.stroke?.width ?? 0} min={0} max={200} onChange={(v) => u.patch(layer.id, { stroke: { color: layer.stroke?.color ?? "#111111", width: v } }, "Stroke")} />
            <ColorField label={__("Stroke colour", "vastcr")} value={layer.stroke?.color ?? "#111111"} onChange={(c) => u.patch(layer.id, { stroke: { width: layer.stroke?.width ?? 1, color: c } }, "Stroke")} />
          </div>
        </Section>
      );
    case "button":
      return (
        <Section id="type" title={__("Button", "vastcr")}>
          <Field label={__("Label", "vastcr")}>
            <input className="st-input" value={layer.label} onChange={(e) => u.patch(layer.id, { label: e.target.value.slice(0, 120) || " " }, "Label", true)} />
          </Field>
          <div style={{ height: 8 }} />
          <Field label={__("Link", "vastcr")}>
            <input
              className="st-input"
              defaultValue={layer.href}
              key={layer.id}
              onBlur={(e) => /^(https?:\/\/|\/|#|mailto:|tel:)/.test(e.target.value.trim()) && u.patch(layer.id, { href: e.target.value.trim() }, "Button link")}
            />
          </Field>
          <div style={{ height: 8 }} />
          <Seg label={__("Style", "vastcr")} value={layer.variant} onChange={(v) => u.patch(layer.id, { variant: v }, "Button style")} options={[{ value: "solid", label: __("Solid", "vastcr") }, { value: "outline", label: __("Outline", "vastcr") }, { value: "ghost", label: __("Ghost", "vastcr") }, { value: "link", label: __("Link", "vastcr") }]} />
          <div className="st-row" style={{ marginTop: 8 }}>
            <ColorField label={__("Button colour", "vastcr")} value={layer.background} onChange={(c) => u.patch(layer.id, { background: c }, "Button colour")} />
            <ColorField label={__("Text colour", "vastcr")} value={layer.color} onChange={(c) => u.patch(layer.id, { color: c }, "Button text colour")} />
          </div>
          <NumField label={__("Size", "vastcr")} title={__("Font size", "vastcr")} value={layer.style?.fontSize ?? 18} min={8} max={200} onChange={(v, c) => u.patch(layer.id, { style: { fontSize: v } }, "Font size", !c)} />
        </Section>
      );
    case "product-card":
      return (
        <Section id="type" title={__("Product", "vastcr")}>
          <p style={{ margin: "0 0 8px", fontWeight: 600 }}>{layer.product.snapshot?.title ?? `#${layer.product.productId}`}</p>
          {(
            [
              ["image", __("Show image", "vastcr")],
              ["title", __("Show title", "vastcr")],
              ["price", __("Show price", "vastcr")],
              ["button", __("Show button", "vastcr")],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="st-inline" style={{ marginBottom: 4 }}>
              <input type="checkbox" checked={layer.show[k]} onChange={(e) => u.patch(layer.id, { show: { [k]: e.target.checked } }, "Product card")} /> {label}
            </label>
          ))}
          <Field label={__("Button label", "vastcr")}>
            <input className="st-input" value={layer.buttonLabel} onChange={(e) => u.patch(layer.id, { buttonLabel: e.target.value.slice(0, 60) }, "Button label", true)} />
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <ColorField label={__("Card colour", "vastcr")} value={layer.theme.background} onChange={(c) => u.patch(layer.id, { theme: { background: c } }, "Card colour")} />
            <ColorField label={__("Text colour", "vastcr")} value={layer.theme.color} onChange={(c) => u.patch(layer.id, { theme: { color: c } }, "Card text")} />
          </div>
        </Section>
      );
    case "hotspot":
      return (
        <Section id="type" title={__("Hotspot", "vastcr")}>
          <p className="st-hint" style={{ marginBottom: 8 }}>{layer.product?.snapshot?.title ? sprintf(__("Product: %s", "vastcr"), layer.product.snapshot.title) : __("Not linked to a product. Add one from Woo products, in the Add tab.", "vastcr")}</p>
          <Field label={__("Tooltip text", "vastcr")}>
            <input className="st-input" value={layer.label ?? ""} onChange={(e) => u.patch(layer.id, { label: e.target.value.slice(0, 200) }, "Hotspot label", true)} />
          </Field>
          <div style={{ height: 8 }} />
          <ColorField label={__("Dot colour", "vastcr")} value={layer.dotColor} onChange={(c) => u.patch(layer.id, { dotColor: c }, "Hotspot colour")} />
        </Section>
      );
    default:
      return null;
  }
}

function AppearanceSection({ layer }: { layer: VLayer }) {
  const u = useUpdate();
  return (
    <Section id="appearance" title={__("Appearance", "vastcr")}>
      <div className="st-row">
        <NumField label="R" title={__("Corner radius", "vastcr")} value={layer.radius ?? 0} min={0} max={2000} onChange={(v, c) => u.patch(layer.id, { radius: v }, "Radius", !c)} />
        <select className="st-select" aria-label={__("Blend mode", "vastcr")} value={layer.blendMode ?? "normal"} onChange={(e) => u.patch(layer.id, { blendMode: e.target.value }, "Blend mode")}>
          {["normal", "multiply", "screen", "overlay", "soft-light", "difference"].map((b) => (
            <option key={b} value={b}>{valueLabel(b)}</option>
          ))}
        </select>
      </div>
      <ShadowControls layer={layer} patch={(p, label, live) => u.patch(layer.id, p, label, live)} />
    </Section>
  );
}

export function FillEditor({ fill, onChange, allowNone }: { fill: VFill; onChange: (f: VFill) => void; allowNone?: boolean }) {
  const kinds = [...(allowNone ? [{ value: "none" as const, label: __("None", "vastcr") }] : []), { value: "solid" as const, label: __("Solid", "vastcr") }, { value: "gradient" as const, label: __("Gradient", "vastcr") }, { value: "image" as const, label: __("Image", "vastcr") }];
  const setKind = async (k: VFill["type"]) => {
    if (k === "none") onChange({ type: "none" });
    if (k === "solid") onChange({ type: "solid", color: fill.type === "gradient" ? fill.stops[0].color : "#f3efe9" });
    if (k === "gradient") onChange({ type: "gradient", kind: "linear", angle: 180, stops: [{ color: fill.type === "solid" ? fill.color : "#1a1626", at: 0 }, { color: "#000000", at: 1 }] });
    if (k === "image") {
      const [a] = await pickMedia({ type: "image", title: __("Background image", "vastcr") });
      if (a) {
        const s = useEditor.getState();
        if (!s.doc!.assets[a.id]) s.dispatch([{ op: "addAsset", asset: a }], "Add media");
        onChange({ type: "image", assetId: a.id, fit: "cover", focalX: 0.5, focalY: 0.5 });
      }
    }
  };
  return (
    <div>
      <Seg label={__("Fill type", "vastcr")} value={fill.type === "video" ? "image" : fill.type} onChange={(k) => void setKind(k)} options={kinds} />
      <div style={{ marginTop: 8 }}>
        {fill.type === "solid" && <ColorField label={__("Fill colour", "vastcr")} value={fill.color} onChange={(c) => onChange({ ...fill, color: c })} />}
        {fill.type === "gradient" && (
          <>
            {fill.stops.map((st, i) => (
              <div key={i} style={{ marginBottom: 6 }}>
                <ColorField label={sprintf(_x("Colour stop %d", "gradient", "vastcr"), i + 1)} value={st.color} onChange={(c) => onChange({ ...fill, stops: fill.stops.map((x, j) => (j === i ? { ...x, color: c } : x)) })} />
              </div>
            ))}
            <div className="st-row">
              <NumField label="∠" title={__("Angle", "vastcr")} value={fill.angle} min={0} max={360} onChange={(v) => onChange({ ...fill, angle: v })} />
              <Seg label={__("Gradient kind", "vastcr")} value={fill.kind} onChange={(v) => onChange({ ...fill, kind: v })} options={[{ value: "linear", label: __("Linear", "vastcr") }, { value: "radial", label: __("Radial", "vastcr") }]} />
            </div>
          </>
        )}
        {fill.type === "image" && (
          <>
            <Field label={__("Overlay (for legible text)", "vastcr")}>
              <ColorField label={__("Overlay colour", "vastcr")} value={fill.overlay ?? "#00000000"} onChange={(c) => onChange({ ...fill, overlay: c })} />
            </Field>
            <div className="st-row" style={{ marginTop: 6 }}>
              <NumField label={__("FX", "vastcr")} title={__("Focal X %", "vastcr")} value={Math.round(fill.focalX * 100)} min={0} max={100} onChange={(v) => onChange({ ...fill, focalX: v / 100 })} />
              <NumField label={__("FY", "vastcr")} title={__("Focal Y %", "vastcr")} value={Math.round(fill.focalY * 100)} min={0} max={100} onChange={(v) => onChange({ ...fill, focalY: v / 100 })} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ───────── motion ───────── */
function MotionSection({ layer, scene }: { layer: VLayer; scene: VScene }) {
  const dispatch = useEditor((s) => s.dispatch);
  const add = async (kind: "in" | "out" | "loop") => {
    const { animation, sceneDuration, repeats } = planMotion(layer, scene, kind);
    if (repeats && kind !== "loop" && !(await confirmRepeat(kind, repeats, layer.name))) return;
    const ops: VOperation[] = [{ op: "setAnimation", layerId: layer.id, animation }];
    if (sceneDuration) ops.push({ op: "updateScene", sceneId: scene.id, patch: { duration: sceneDuration } });
    if (!dispatch(ops, "Add animation")) return;
    const s = useEditor.getState();
    s.selectAnimation(layer.id, animation.id);
    if (sceneDuration) s.notify("info", sprintf(__("Scene extended to %s s to fit the new motion.", "vastcr"), String(+(sceneDuration / 1000).toFixed(2))));
  };
  return (
    <Section
      id="motion"
      title={__("Motion", "vastcr")}
      action={
        <div className="st-inline" style={{ gap: 4 }}>
          {(["in", "loop", "out"] as const).map((k) => (
            <button key={k} className="st-btn st-btn--ghost" style={{ height: 22, padding: "0 6px", fontSize: 11 }} onClick={() => add(k)}>
              <Plus size={11} /> {k === "in" ? __("In", "vastcr") : k === "out" ? __("Out", "vastcr") : __("Loop", "vastcr")}
            </button>
          ))}
        </div>
      }
    >
      {(layer.animations ?? []).length === 0 && <p className="st-hint">{__("No animation. Add an entrance to bring this layer in with intent.", "vastcr")}</p>}
      {(layer.animations ?? []).map((a) => (
        <MotionItem key={a.id} layer={layer} a={a} />
      ))}
    </Section>
  );
}

const seconds = (ms: number) => String(+(ms / 1000).toFixed(2));

/** One motion of the layer. The open one is the animation selected on the timeline, so the two always match. */
function MotionItem({ layer, a }: { layer: VLayer; a: VAnimation }) {
  const dispatch = useEditor((s) => s.dispatch);
  const playhead = useEditor((s) => s.playhead);
  const open = useEditor((s) => s.animationId === a.id);
  const focus = useEditor((s) => s.animationFocus);
  const ref = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const set = (patch: Partial<VAnimation>, live = false) => dispatch([{ op: "setAnimation", layerId: layer.id, animation: { ...a, ...patch } }], "Edit animation", live ? { coalesce: `anim-${a.id}` } : undefined);

  // Opened here or from the timeline: bring it into view in the panel.
  useLayoutEffect(() => {
    const el = ref.current;
    const view = el?.closest(".st-scroll");
    if (!open || !el || !view) return;
    const item = el.getBoundingClientRect();
    const area = view.getBoundingClientRect();
    view.scrollTop += revealDelta(item.top - area.top, item.bottom - area.top, view.clientHeight);
  }, [open, focus]);

  const toggle = () => {
    const s = useEditor.getState();
    if (open) return useEditor.setState({ animationId: null }); // the layer and the Motion section stay as they are
    s.selectAnimation(layer.id, a.id);
    // Only from here: scrolling the timeline while a bar is being dragged would make it jump.
    requestAnimationFrame(() => document.querySelector('.st-anim[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  };

  return (
    <div className="st-motion" data-open={open} ref={ref}>
      <div className="st-motion__head">
        <AccordionToggle open={open} bodyId={bodyId} onToggle={toggle}>
          <span className={`st-badge ${a.kind === "in" ? "st-badge--accent" : ""}`}>{KIND_LABEL[a.kind]}</span>
          <span className="st-motion__name">{a.tracks?.length ? __("Custom keyframes", "vastcr") : a.preset ? PRESET_LABELS[a.preset] : ""}</span>
          <span className="st-motion__time">{a.kind === "loop" ? sprintf(__("from %s s", "vastcr"), String(seconds(a.start))) : `${seconds(a.start)}–${seconds(a.start + a.duration)} s`}</span>
        </AccordionToggle>
        <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={__("Remove animation", "vastcr")} onClick={() => dispatch([{ op: "removeAnimation", layerId: layer.id, animationId: a.id }], "Remove animation")}>
          <X size={13} />
        </button>
      </div>
      {open && (
        <div className="st-motion__body" id={bodyId}>
          {!a.split?.typewriter && <PresetPicker kind={a.kind} value={a.preset} custom={!!a.tracks?.length} onPick={(p: VPreset) => set({ preset: p, tracks: undefined })} />}
          {layer.type === "text" && <TextFxControls anim={a} onChange={(p, live) => set(p, live)} />}
          {!!a.tracks?.length && (
            <KeyframeTable anim={a} playhead={playhead} onChange={(next, label, live) => dispatch([{ op: "setAnimation", layerId: layer.id, animation: next }], label, live ? { coalesce: `kf-${a.id}` } : undefined)} />
          )}
          <div className="st-row">
            <NumField label="▸" title={__("Start (ms)", "vastcr")} value={a.start} min={0} step={50} onChange={(v, c) => set({ start: v }, !c)} />
            <NumField label="⟷" title={__("Duration (ms)", "vastcr")} value={a.duration} min={16} step={50} onChange={(v, c) => set({ duration: v }, !c)} />
          </div>
          <div className="st-row">
            <select className="st-select" aria-label={__("Easing", "vastcr")} value={a.easing} onChange={(e) => set({ easing: e.target.value as VEasing })}>
              {EASINGS.map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
            <NumField label="✦" title={__("Intensity", "vastcr")} value={a.intensity} min={0} max={5} step={0.1} precision={1} onChange={(v, c) => set({ intensity: v }, !c)} />
          </div>
          {!a.tracks?.length && !a.split?.typewriter && (
            <button className="st-btn" style={{ width: "100%" }} title={__("Edit this motion as keyframes on the timeline", "vastcr")} onClick={() => set(toKeyframes(a))}>
              {__("Edit as keyframes", "vastcr")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Scroll parallax: one value per layer, driven by the page's scroll and not by the timeline. */
function ScrollSection({ layer }: { layer: VLayer }) {
  const dispatch = useEditor((s) => s.dispatch);
  return (
    <Section id="scroll" title={__("Scroll effect", "vastcr")}>
      <Field label={__("Parallax", "vastcr")}>
        <NumField
          label="⇅"
          title={__("Scroll parallax (-100 … 100)", "vastcr")}
          value={Math.round((layer.parallax ?? 0) * 100)}
          min={-100}
          max={100}
          step={5}
          onChange={(v, c) => dispatch([{ op: "updateLayer", layerId: layer.id, patch: v ? { parallax: v / 100 } : { parallax: null } }], "Parallax", !c ? { coalesce: `parallax-${layer.id}` } : undefined)}
        />
      </Field>
      <p className="st-hint" style={{ marginTop: 8 }}>
        {__("Moves the layer as the visitor scrolls the page, separate from its In, Out and Loop motions. Positive is slower than the page, negative is faster, 0 is off. Visible on the website, not in the editor.", "vastcr")}
      </p>
    </Section>
  );
}

const KIND_LABEL: Record<VAnimation["kind"], string> = { in: _x("in", "motion", "vastcr"), out: _x("out", "motion", "vastcr"), loop: _x("loop", "motion", "vastcr"), emphasis: _x("emphasis", "motion", "vastcr") };

/** Asks before adding a second In (or Out) in a row: one of the two would not be seen. */
function confirmRepeat(kind: "in" | "out", last: VAnimation, layerName: string): Promise<boolean> {
  const label = last.tracks?.length ? __("Custom keyframes", "vastcr") : last.preset ? PRESET_LABELS[last.preset] : "";
  const name = label ? ` (${label})` : "";
  return confirmDialog({
    title: kind === "in" ? __("Add another In motion?", "vastcr") : __("Add another Out motion?", "vastcr"),
    text:
      kind === "in"
        ? sprintf(__("The last motion on “%1$s” is already an In%2$s. A second In keeps the layer hidden until it starts, so the first one will not be seen unless you add an Out between them.", "vastcr"), layerName, name)
        : sprintf(__("The last motion on “%1$s” is already an Out%2$s, so the layer is hidden by then. A second Out will not be visible unless you add an In between them.", "vastcr"), layerName, name),
    confirmLabel: __("Add anyway", "vastcr"),
  });
}

/* ───────── multi selection ───────── */
function MultiInspector({ layers }: { layers: VLayer[] }) {
  const doc = useEditor((s) => s.doc)!;
  const artboard = useEditor(currentArtboard)!;
  const u = useUpdate();
  const base = baseArtboard(doc);
  const frames = layers.map((l) => ({ l, f: resolveFrame(l, base, artboard) }));
  const alignAll = (kind: "l" | "c" | "r" | "t" | "m" | "b") => {
    const minX = Math.min(...frames.map((x) => x.f.x));
    const maxR = Math.max(...frames.map((x) => x.f.x + x.f.w));
    const minY = Math.min(...frames.map((x) => x.f.y));
    const maxB = Math.max(...frames.map((x) => x.f.y + x.f.h));
    const ops: VOperation[] = frames.map(({ l, f }) => {
      const p: Partial<VFrame> = {};
      if (kind === "l") p.x = minX;
      if (kind === "r") p.x = maxR - f.w;
      if (kind === "c") p.x = Math.round((minX + maxR) / 2 - f.w / 2);
      if (kind === "t") p.y = minY;
      if (kind === "b") p.y = maxB - f.h;
      if (kind === "m") p.y = Math.round((minY + maxB) / 2 - f.h / 2);
      return { op: "updateLayer", layerId: l.id, artboardId: u.ab, patch: { frame: p } };
    });
    u.dispatch(ops, "Align");
  };
  const distribute = (axis: "x" | "y") => {
    const sorted = [...frames].sort((a, b) => a.f[axis] - b.f[axis]);
    const size = axis === "x" ? "w" : "h";
    const total = sorted.reduce((s, x) => s + x.f[size], 0);
    const start = sorted[0].f[axis];
    const end = sorted[sorted.length - 1].f[axis] + sorted[sorted.length - 1].f[size];
    const gap = (end - start - total) / (sorted.length - 1);
    let cursor = start;
    const ops: VOperation[] = sorted.map(({ l, f }) => {
      const op: VOperation = { op: "updateLayer", layerId: l.id, artboardId: u.ab, patch: { frame: { [axis]: Math.round(cursor) } } };
      cursor += f[size] + gap;
      return op;
    });
    u.dispatch(ops, "Distribute");
  };
  const stagger = () => {
    const ordered = [...frames].sort((a, b) => a.f.y - b.f.y || a.f.x - b.f.x);
    const ops: VOperation[] = ordered.map(({ l }, i) => {
      const existing = l.animations?.find((a) => a.kind === "in");
      const anim: VAnimation = existing ? { ...existing, start: 200 + i * 140 } : { id: newId("a"), kind: "in", preset: "slideUp", intensity: 0.7, start: 200 + i * 140, duration: 1000, easing: "easeOutExpo" };
      return { op: "setAnimation", layerId: l.id, animation: anim };
    });
    u.dispatch(ops, "Stagger entrances");
  };
  return (
    <>
      <Section
        title={sprintf(_n("%d layer", "%d layers", layers.length, "vastcr"), layers.length)}
        action={
          <button className="st-btn st-btn--ghost" style={{ height: 22, padding: "0 6px", fontSize: 11 }} title={__("Group (⌘G)", "vastcr")} onClick={() => groupSelection((k, t) => useEditor.getState().notify(k, t))}>
            <Group size={12} /> {__("Group", "vastcr")}
          </button>
        }
      >
        <span className="st-label">{__("Align", "vastcr")}</span>
        <div className="st-inline" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <div className="st-seg">
            <button aria-label={__("Align left edges", "vastcr")} onClick={() => alignAll("l")}>
              <AlignStartVertical />
            </button>
            <button aria-label={__("Align centres", "vastcr")} onClick={() => alignAll("c")}>
              <AlignCenterVertical />
            </button>
            <button aria-label={__("Align right edges", "vastcr")} onClick={() => alignAll("r")}>
              <AlignEndVertical />
            </button>
          </div>
          <div className="st-seg">
            <button aria-label={__("Align tops", "vastcr")} onClick={() => alignAll("t")}>
              <AlignStartHorizontal />
            </button>
            <button aria-label={__("Align middles", "vastcr")} onClick={() => alignAll("m")}>
              <AlignCenterHorizontal />
            </button>
            <button aria-label={__("Align bottoms", "vastcr")} onClick={() => alignAll("b")}>
              <AlignEndHorizontal />
            </button>
          </div>
        </div>
        {layers.length > 2 && (
          <div className="st-inline" style={{ marginBottom: 10 }}>
            <button className="st-btn" style={{ flex: 1 }} onClick={() => distribute("x")}>
              {__("Distribute ↔", "vastcr")}
            </button>
            <button className="st-btn" style={{ flex: 1 }} onClick={() => distribute("y")}>
              {__("Distribute ↕", "vastcr")}
            </button>
          </div>
        )}
        <button className="st-btn" style={{ width: "100%" }} onClick={stagger}>
          {__("Stagger entrances", "vastcr")}
        </button>
      </Section>
    </>
  );
}

/* ───────── scene / project ───────── */
function SceneInspector() {
  const doc = useEditor((s) => s.doc)!;
  const scene = useEditor(currentScene)!;
  const artboard = useEditor(currentArtboard)!;
  const dispatch = useEditor((s) => s.dispatch);
  const setArtboard = useEditor((s) => s.setArtboard);
  const upd = (patch: Record<string, unknown>, label = "Scene", live = false) => dispatch([{ op: "updateScene", sceneId: scene.id, patch }], label, live ? { coalesce: `scene-${Object.keys(patch).join()}` } : undefined);
  const H = sceneHeight(scene, artboard);
  const missingPresets = useMemo(() => Object.keys(ARTBOARD_PRESETS).filter((k) => !doc.artboards.some((a) => a.id === k)), [doc.artboards]);
  return (
    <InspectorAccordion>
      <Section id="scene" title={__("Scene", "vastcr")}>
        <Field label={__("Name", "vastcr")}>
          <input className="st-input" value={scene.name} onChange={(e) => upd({ name: e.target.value.slice(0, 300) || " " }, "Rename scene", true)} />
        </Field>
        <div className="st-row" style={{ marginTop: 8 }}>
          <Field label={__("Length (s)", "vastcr")}>
            <NumField label="⟷" title={__("Scene length (seconds)", "vastcr")} value={scene.duration / 1000} min={MIN_SCENE / 1000} max={MAX_SCENE / 1000} step={0.25} precision={3} onChange={(v, c) => setSceneLength(v * 1000, c ? undefined : `scene-length-${scene.id}`)} />
          </Field>
          <Field label={__("Height (px)", "vastcr")}>
            <NumField label="H" title={sprintf(__("Height on %s", "vastcr"), artboard.name)} value={H} min={100} step={10} onChange={(v, c) => upd({ heights: { [artboard.id]: v } }, "Scene height", !c)} />
          </Field>
        </div>
        <span className="st-label">{__("Background", "vastcr")}</span>
        <FillEditor fill={scene.background} onChange={(fill) => upd({ background: fill }, "Background")} />
        {doc.settings.presentation === "scroll" && (
          <div style={{ marginTop: 10 }}>
            <Field label={__("Animations start", "vastcr")}>
              <select className="st-select" value={scene.trigger} onChange={(e) => upd({ trigger: e.target.value }, "Trigger")}>
                <option value="enter">{__("When the section enters the screen", "vastcr")}</option>
                <option value="scroll">{__("Linked to scroll position", "vastcr")}</option>
              </select>
            </Field>
          </div>
        )}
        {(doc.settings.presentation === "slider" || doc.settings.presentation === "video") && (
          <div className="st-row" style={{ marginTop: 10 }}>
            <Field label={__("Transition in", "vastcr")}>
              <select className="st-select" value={scene.transition?.type ?? "fade"} onChange={(e) => upd({ transition: { type: e.target.value, duration: scene.transition?.duration ?? 700, easing: "easeInOutCubic" } }, "Transition")}>
                {["none", "fade", "slide", "zoom", "wipe", "blur"].map((t) => (
                  <option key={t} value={t}>{valueLabel(t)}</option>
                ))}
              </select>
            </Field>
            <Field label={__("Length (ms)", "vastcr")}>
              <NumField label="⟷" value={scene.transition?.duration ?? 700} min={0} max={10000} step={50} onChange={(v) => upd({ transition: { type: scene.transition?.type ?? "fade", duration: v, easing: "easeInOutCubic" } }, "Transition")} />
            </Field>
          </div>
        )}
      </Section>

      {artboard.id !== doc.artboards[0].id && (
        <Section id="artboard" title={sprintf(__("%s layout", "vastcr"), artboard.name)}>
          <p className="st-hint" style={{ marginBottom: 8 }}>
            {sprintf(
              artboard.width <= 600
                ? __("Re-flow this scene for %s: stack content in reading order with comfortable margins and mobile type sizes. Undo restores the previous layout.", "vastcr")
                : __("Re-flow this scene for %s: stack content in reading order with comfortable margins and tablet type sizes. Undo restores the previous layout.", "vastcr"),
              artboard.name,
            )}
          </p>
          <button className="st-btn" style={{ width: "100%" }} onClick={() => dispatch(adaptSceneToArtboard(doc, scene.id, artboard.id), `Auto-layout for ${artboard.name}`)}>
            {sprintf(__("Auto-layout for %s", "vastcr"), artboard.name)}
          </button>
        </Section>
      )}

      <Section id="project" title={__("Project", "vastcr")}>
        <Field label={__("Presentation on the website", "vastcr")}>
          <select className="st-select" value={doc.settings.presentation} onChange={(e) => dispatch([{ op: "updateSettings", patch: { presentation: e.target.value as VDocument["settings"]["presentation"] } }], "Presentation")}>
            <option value="scroll">{__("Scroll story (sections)", "vastcr")}</option>
            <option value="slider">{__("Slider", "vastcr")}</option>
            <option value="single">{__("Single scene", "vastcr")}</option>
            <option value="video">{__("Video (timeline)", "vastcr")}</option>
          </select>
        </Field>
        {doc.settings.presentation === "slider" && (
          <div style={{ marginTop: 8, display: "grid", gap: 4 }}>
            {(["autoplay", "loop", "controls"] as const).map((k) => (
              <label key={k} className="st-inline">
                <input type="checkbox" checked={doc.settings[k]} onChange={(e) => dispatch([{ op: "updateSettings", patch: { [k]: e.target.checked } }], "Settings")} /> {k === "controls" ? __("Show arrows and dots", "vastcr") : valueLabel(k)}
              </label>
            ))}
            {doc.settings.controls && <NavControls />}
          </div>
        )}
        <div style={{ marginTop: 8 }}>
          <NumField label="↔" title={__("Maximum width on the website in px (0 = full width)", "vastcr")} value={doc.settings.maxWidth} min={0} max={8000} step={10} onChange={(v) => dispatch([{ op: "updateSettings", patch: { maxWidth: v } }], "Max width")} />
        </div>
      </Section>

      <Section id="brand" title={__("Brand", "vastcr")}>
        {doc.brand ? (
          <>
            <Field label={__("Primary colour", "vastcr")}>
              <ColorField label={__("Primary colour", "vastcr")} value={doc.brand.colors.primary} onChange={(c) => dispatch([{ op: "setBrand", brand: { ...doc.brand!, colors: { ...doc.brand!.colors, primary: c } } }], "Brand colour")} />
            </Field>
            <div className="st-row" style={{ marginTop: 8 }}>
              {(["heading", "body"] as const).map((k) => (
                <Field key={k} label={k === "heading" ? __("Heading font", "vastcr") : __("Body font", "vastcr")}>
                  <select className="st-select" value={doc.brand!.fonts[k]} onChange={(e) => dispatch([{ op: "setBrand", brand: { ...doc.brand!, fonts: { ...doc.brand!.fonts, [k]: e.target.value } } }], "Brand font")}>
                    {FONTS.map((f) => (
                      <option key={f.family}>{f.family}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            <p className="st-hint" style={{ marginTop: 8 }}>
              {__("New elements use these brand settings.", "vastcr")}
            </p>
          </>
        ) : (
          <button className="st-btn" onClick={() => dispatch([{ op: "setBrand", brand: { colors: { primary: "#111111", text: "#111111", background: "#ffffff" }, fonts: { heading: "Fraunces", body: "Inter" } } }], "Add brand")}>
            <Plus /> {__("Add brand settings", "vastcr")}
          </button>
        )}
      </Section>

      <Section id="artboards" title={__("Artboards", "vastcr")}>
        {doc.artboards.map((a, i) => (
          <div key={a.id} className="st-layer" aria-selected={a.id === artboard.id} onClick={() => setArtboard(a.id)}>
            <span className="st-layer__name">
              {a.name} <span className="st-hint">{a.width}×{a.height}</span>
            </span>
            {i === 0 ? (
              <span className="st-badge">{__("Base", "vastcr")}</span>
            ) : (
              <button
                className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm"
                aria-label={sprintf(__("Remove %s artboard", "vastcr"), a.name)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (artboard.id === a.id) setArtboard(doc.artboards[0].id);
                  dispatch([{ op: "removeArtboard", artboardId: a.id }], "Remove artboard");
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        ))}
        {missingPresets.length > 0 && (
          <select
            className="st-select"
            style={{ marginTop: 8 }}
            value=""
            aria-label={__("Add artboard", "vastcr")}
            onChange={(e) => {
              const key = e.target.value;
              const p = ARTBOARD_PRESETS[key];
              if (!p) return;
              const isWebBreakpoint = p.maxContainerWidth && (doc.settings.presentation === "scroll" || doc.settings.presentation === "slider");
              dispatch([{ op: "setArtboard", artboard: { id: key, name: p.name, preset: key as "desktop", width: p.width, height: p.height, ...(isWebBreakpoint ? { maxContainerWidth: p.maxContainerWidth } : {}) } }], "Add artboard");
              setArtboard(key);
            }}
          >
            <option value="">{__("+ Add artboard…", "vastcr")}</option>
            {missingPresets.map((k) => (
              <option key={k} value={k}>
                {ARTBOARD_PRESETS[k].name} · {ARTBOARD_PRESETS[k].width}×{ARTBOARD_PRESETS[k].height}
              </option>
            ))}
          </select>
        )}
      </Section>
    </InspectorAccordion>
  );
}

/** Slider navigation style (settings.nav), drawn by the website player. */
function NavControls() {
  const doc = useEditor((s) => s.doc)!;
  const dispatch = useEditor((s) => s.dispatch);
  const nav = { arrows: "round", arrowsAt: "bottom", dots: "dots", theme: "light", ...doc.settings.nav } as NonNullable<VDocument["settings"]["nav"]>;
  const set = (p: Partial<typeof nav>) => dispatch([{ op: "updateSettings", patch: { nav: { ...nav, ...p } } }], "Navigation style");
  return (
    <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
      <div className="st-row">
        <select className="st-select" aria-label={__("Arrows", "vastcr")} value={nav.arrows} onChange={(e) => set({ arrows: e.target.value as typeof nav.arrows })}>
          <option value="round">{__("Round arrows", "vastcr")}</option>
          <option value="square">{__("Square arrows", "vastcr")}</option>
          <option value="minimal">{__("Minimal arrows", "vastcr")}</option>
          <option value="none">{__("No arrows", "vastcr")}</option>
        </select>
        <select className="st-select" aria-label={__("Arrow position", "vastcr")} value={nav.arrowsAt} disabled={nav.arrows === "none"} onChange={(e) => set({ arrowsAt: e.target.value as typeof nav.arrowsAt })}>
          <option value="bottom">{__("At the bottom", "vastcr")}</option>
          <option value="sides">{__("On the sides", "vastcr")}</option>
        </select>
      </div>
      <div className="st-row">
        <select className="st-select" aria-label={__("Slide indicator", "vastcr")} value={nav.dots} onChange={(e) => set({ dots: e.target.value as typeof nav.dots })}>
          <option value="dots">{__("Dots", "vastcr")}</option>
          <option value="lines">{__("Lines", "vastcr")}</option>
          <option value="numbers">{__("Numbers", "vastcr")}</option>
          <option value="progress">{__("Progress bars", "vastcr")}</option>
          <option value="none">{__("No indicator", "vastcr")}</option>
        </select>
        <Seg label={__("Theme", "vastcr")} value={nav.theme} onChange={(theme) => set({ theme })} options={[{ value: "light", label: __("Light", "vastcr") }, { value: "dark", label: __("Dark", "vastcr") }]} />
      </div>
    </div>
  );
}
