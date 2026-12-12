import { valueLabel } from "../labels";
import { __, _n, sprintf } from "@wordpress/i18n";
import type { VLayer } from "@vastcr/engine/core";
import { NumField, Seg, ColorField, Field } from "../ui/fields";
import { FONTS } from "../../shared/fonts";
import { pickMedia } from "../media";
import { useEditor } from "../store";

type Effect = Extract<VLayer, { type: "effect" }>;
type Patch = (p: Record<string, unknown>, label: string, live?: boolean) => void;

/** Colour list (2–6 for gradients, 1–6 for particles). */
function Colors({ colors, min, onChange }: { colors: string[]; min: number; onChange: (c: string[]) => void }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {colors.map((c, i) => (
        <div key={i} className="st-inline">
          <div style={{ flex: 1 }}>
            <ColorField label={sprintf(__("Colour %d", "vastcr"), i + 1)} value={c} onChange={(v) => onChange(colors.map((x, j) => (j === i ? v : x)))} />
          </div>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={sprintf(__("Remove colour %d", "vastcr"), i + 1)} disabled={colors.length <= min} onClick={() => onChange(colors.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      {colors.length < 6 && (
        <button className="st-btn st-btn--ghost" style={{ justifySelf: "start" }} onClick={() => onChange([...colors, colors[colors.length - 1] ?? "#ffffff"])}>
          {__("+ Colour", "vastcr")}
        </button>
      )}
    </div>
  );
}

/** Kind-specific settings of an effect layer. `fx` patches replace arrays and merge objects. */
export function EffectInspector({ layer, patch }: { layer: Effect; patch: Patch }) {
  const fx = layer.fx;
  const set = (p: Record<string, unknown>, live = false) => patch({ fx: p }, "Effect", live);
  const shuffle = () => set({ seed: Math.floor(Math.random() * 1_000_000) });
  const addImages = async (title: string, max: number, replace: boolean) => {
    const list = await pickMedia({ type: "image", multiple: true, title });
    if (!list.length) return;
    const s = useEditor.getState();
    const ids = (replace ? list.map((a) => a.id) : [...layer.assetIds, ...list.map((a) => a.id)]).slice(0, max);
    s.dispatch([...list.filter((a) => !s.doc!.assets[a.id]).map((asset) => ({ op: "addAsset" as const, asset })), { op: "updateLayer", layerId: layer.id, patch: { assetIds: ids } }], "Effect images");
  };

  switch (fx.kind) {
    case "particles":
      return (
        <>
          <Field label={__("Style", "vastcr")}>
            <select className="st-select" value={fx.preset} onChange={(e) => set({ preset: e.target.value })}>
              {(["snow", "dust", "bokeh", "confetti", "rain", "embers", "stars"] as const).map((p) => (
                <option key={p} value={p}>
                  {valueLabel(p)}
                </option>
              ))}
            </select>
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="#" title={__("Amount %", "vastcr")} value={Math.round(fx.density * 100)} min={10} max={400} step={5} onChange={(v, c) => set({ density: v / 100 }, !c)} />
            <NumField label="◎" title={__("Size %", "vastcr")} value={Math.round(fx.size * 100)} min={20} max={400} step={5} onChange={(v, c) => set({ size: v / 100 }, !c)} />
          </div>
          <div className="st-row">
            <NumField label="»" title={__("Speed %", "vastcr")} value={Math.round(fx.speed * 100)} min={0} max={400} step={5} onChange={(v, c) => set({ speed: v / 100 }, !c)} />
            <NumField label="↔" title={__("Wind (-100 … 100)", "vastcr")} value={Math.round(fx.wind * 100)} min={-100} max={100} step={5} onChange={(v, c) => set({ wind: v / 100 }, !c)} />
          </div>
          <Field label={__("Colours", "vastcr")}>
            <Colors colors={fx.colors} min={1} onChange={(colors) => set({ colors })} />
          </Field>
          <button className="st-btn" style={{ marginTop: 8 }} onClick={shuffle}>
            {__("Shuffle layout", "vastcr")}
          </button>
        </>
      );
    case "gradientFlow":
      return (
        <>
          <Field label={__("Colours (the first fills the background)", "vastcr")}>
            <Colors colors={fx.colors} min={2} onChange={(colors) => set({ colors })} />
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="»" title={__("Speed %", "vastcr")} value={Math.round(fx.speed * 100)} min={0} max={400} step={5} onChange={(v, c) => set({ speed: v / 100 }, !c)} />
            <NumField label="◎" title={__("Blob size %", "vastcr")} value={Math.round(fx.scale * 100)} min={30} max={300} step={5} onChange={(v, c) => set({ scale: v / 100 }, !c)} />
          </div>
          <button className="st-btn" style={{ marginTop: 8 }} onClick={shuffle}>
            {__("Shuffle", "vastcr")}
          </button>
        </>
      );
    case "marquee": {
      const st = fx.style;
      return (
        <>
          <Field label={__("Messages (one per line)", "vastcr")}>
            <textarea
              className="st-textarea"
              rows={3}
              key={layer.id + fx.items.join("|")}
              defaultValue={fx.items.join("\n")}
              onBlur={(e) => {
                const items = e.target.value.split("\n").map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, 20);
                if (items.length) set({ items });
              }}
            />
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <input className="st-input" aria-label={__("Separator", "vastcr")} title={__("Separator between messages", "vastcr")} defaultValue={fx.separator} key={layer.id + fx.separator} maxLength={8} onBlur={(e) => set({ separator: e.target.value.slice(0, 8) })} />
            <NumField label="»" title={__("Speed (px per second)", "vastcr")} value={fx.speed} min={5} max={2000} step={5} onChange={(v, c) => set({ speed: v }, !c)} />
          </div>
          <Seg label={__("Direction", "vastcr")} value={fx.direction} onChange={(direction) => set({ direction })} options={[{ value: "left", label: __("← Left", "vastcr") }, { value: "right", label: __("Right →", "vastcr") }]} />
          <Field label={__("Font", "vastcr")}>
            <select className="st-select" value={st.fontFamily} onChange={(e) => set({ style: { fontFamily: e.target.value } })}>
              {FONTS.map((f) => (
                <option key={f.family}>{f.family}</option>
              ))}
            </select>
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label={__("Size", "vastcr")} value={st.fontSize} min={8} max={400} onChange={(v, c) => set({ style: { fontSize: v } }, !c)} />
            <NumField label="W" title={__("Weight", "vastcr")} value={st.fontWeight} min={100} max={900} step={100} onChange={(v, c) => set({ style: { fontWeight: v } }, !c)} />
          </div>
          <ColorField label={__("Text colour", "vastcr")} value={st.color} onChange={(color) => set({ style: { color } })} />
          <label className="st-inline" style={{ marginTop: 6 }}>
            <input type="checkbox" checked={st.transform === "uppercase"} onChange={(e) => set({ style: { transform: e.target.checked ? "uppercase" : "none" } })} />
            {__("Uppercase", "vastcr")}
          </label>
        </>
      );
    }
    case "filmstrip":
      return (
        <>
          <p className="st-hint">{sprintf(_n("%d image", "%d images", layer.assetIds.length, "vastcr"), layer.assetIds.length)}</p>
          <div className="st-row">
            <button className="st-btn" onClick={() => void addImages(__("Add filmstrip images", "vastcr"), 40, false)}>
              {__("+ Images", "vastcr")}
            </button>
            <button className="st-btn st-btn--ghost" onClick={() => void addImages(__("Replace filmstrip images", "vastcr"), 40, true)}>
              {__("Replace all", "vastcr")}
            </button>
          </div>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="»" title={__("Speed (px per second)", "vastcr")} value={fx.speed} min={0} max={2000} step={5} onChange={(v, c) => set({ speed: v }, !c)} />
            <NumField label="W" title={__("Image width", "vastcr")} value={fx.itemWidth} min={40} max={4000} step={10} onChange={(v, c) => set({ itemWidth: v }, !c)} />
          </div>
          <div className="st-row">
            <NumField label={__("Gap", "vastcr")} value={fx.gap} min={0} max={400} onChange={(v, c) => set({ gap: v }, !c)} />
            <NumField label="R" title={__("Corner radius", "vastcr")} value={fx.radius} min={0} max={400} onChange={(v, c) => set({ radius: v }, !c)} />
          </div>
          <Seg label={__("Direction", "vastcr")} value={fx.direction} onChange={(direction) => set({ direction })} options={[{ value: "left", label: __("← Left", "vastcr") }, { value: "right", label: __("Right →", "vastcr") }]} />
        </>
      );
    case "beforeAfter":
      return (
        <>
          <div className="st-row">
            <NumField label="⇹" title={__("Divider position %", "vastcr")} value={Math.round(fx.position * 100)} min={0} max={100} onChange={(v, c) => set({ position: v / 100 }, !c)} />
            <button className="st-btn st-btn--ghost" title={__("Swap before and after", "vastcr")} onClick={() => patch({ assetIds: [...layer.assetIds].reverse() }, "Swap images")}>
              {__("⇄ Swap", "vastcr")}
            </button>
          </div>
          <div className="st-row">
            <input className="st-input" aria-label={__("Before label", "vastcr")} placeholder={__("Before", "vastcr")} defaultValue={fx.beforeLabel ?? ""} key={layer.id + "b" + fx.beforeLabel} onBlur={(e) => set(e.target.value ? { beforeLabel: e.target.value.slice(0, 300) } : { beforeLabel: null })} />
            <input className="st-input" aria-label={__("After label", "vastcr")} placeholder={__("After", "vastcr")} defaultValue={fx.afterLabel ?? ""} key={layer.id + "a" + fx.afterLabel} onBlur={(e) => set(e.target.value ? { afterLabel: e.target.value.slice(0, 300) } : { afterLabel: null })} />
          </div>
          <ColorField label={__("Handle colour", "vastcr")} value={fx.handleColor} onChange={(handleColor) => set({ handleColor })} />
          <button className="st-btn" style={{ marginTop: 8 }} onClick={() => void addImages(__("Choose the before and after images (2)", "vastcr"), 2, true)}>
            {__("Replace images", "vastcr")}
          </button>
        </>
      );
  }
}
