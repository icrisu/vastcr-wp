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
            <ColorField label={`Colour ${i + 1}`} value={c} onChange={(v) => onChange(colors.map((x, j) => (j === i ? v : x)))} />
          </div>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={`Remove colour ${i + 1}`} disabled={colors.length <= min} onClick={() => onChange(colors.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      {colors.length < 6 && (
        <button className="st-btn st-btn--ghost" style={{ justifySelf: "start" }} onClick={() => onChange([...colors, colors[colors.length - 1] ?? "#ffffff"])}>
          + Colour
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
          <Field label="Style">
            <select className="st-select" value={fx.preset} onChange={(e) => set({ preset: e.target.value })}>
              {(["snow", "dust", "bokeh", "confetti", "rain", "embers", "stars"] as const).map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="#" title="Amount %" value={Math.round(fx.density * 100)} min={10} max={400} step={5} onChange={(v, c) => set({ density: v / 100 }, !c)} />
            <NumField label="◎" title="Size %" value={Math.round(fx.size * 100)} min={20} max={400} step={5} onChange={(v, c) => set({ size: v / 100 }, !c)} />
          </div>
          <div className="st-row">
            <NumField label="»" title="Speed %" value={Math.round(fx.speed * 100)} min={0} max={400} step={5} onChange={(v, c) => set({ speed: v / 100 }, !c)} />
            <NumField label="↔" title="Wind (-100 … 100)" value={Math.round(fx.wind * 100)} min={-100} max={100} step={5} onChange={(v, c) => set({ wind: v / 100 }, !c)} />
          </div>
          <Field label="Colours">
            <Colors colors={fx.colors} min={1} onChange={(colors) => set({ colors })} />
          </Field>
          <button className="st-btn" style={{ marginTop: 8 }} onClick={shuffle}>
            Shuffle layout
          </button>
        </>
      );
    case "gradientFlow":
      return (
        <>
          <Field label="Colours (the first fills the background)">
            <Colors colors={fx.colors} min={2} onChange={(colors) => set({ colors })} />
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="»" title="Speed %" value={Math.round(fx.speed * 100)} min={0} max={400} step={5} onChange={(v, c) => set({ speed: v / 100 }, !c)} />
            <NumField label="◎" title="Blob size %" value={Math.round(fx.scale * 100)} min={30} max={300} step={5} onChange={(v, c) => set({ scale: v / 100 }, !c)} />
          </div>
          <button className="st-btn" style={{ marginTop: 8 }} onClick={shuffle}>
            Shuffle
          </button>
        </>
      );
    case "marquee": {
      const st = fx.style;
      return (
        <>
          <Field label="Messages (one per line)">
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
            <input className="st-input" aria-label="Separator" title="Separator between messages" defaultValue={fx.separator} key={layer.id + fx.separator} maxLength={8} onBlur={(e) => set({ separator: e.target.value.slice(0, 8) })} />
            <NumField label="»" title="Speed (px per second)" value={fx.speed} min={5} max={2000} step={5} onChange={(v, c) => set({ speed: v }, !c)} />
          </div>
          <Seg label="Direction" value={fx.direction} onChange={(direction) => set({ direction })} options={[{ value: "left", label: "← Left" }, { value: "right", label: "Right →" }]} />
          <Field label="Font">
            <select className="st-select" value={st.fontFamily} onChange={(e) => set({ style: { fontFamily: e.target.value } })}>
              {FONTS.map((f) => (
                <option key={f.family}>{f.family}</option>
              ))}
            </select>
          </Field>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="Size" value={st.fontSize} min={8} max={400} onChange={(v, c) => set({ style: { fontSize: v } }, !c)} />
            <NumField label="W" title="Weight" value={st.fontWeight} min={100} max={900} step={100} onChange={(v, c) => set({ style: { fontWeight: v } }, !c)} />
          </div>
          <ColorField label="Text colour" value={st.color} onChange={(color) => set({ style: { color } })} />
          <label className="st-inline" style={{ marginTop: 6 }}>
            <input type="checkbox" checked={st.transform === "uppercase"} onChange={(e) => set({ style: { transform: e.target.checked ? "uppercase" : "none" } })} />
            Uppercase
          </label>
        </>
      );
    }
    case "filmstrip":
      return (
        <>
          <p className="st-hint">{layer.assetIds.length} image{layer.assetIds.length === 1 ? "" : "s"}</p>
          <div className="st-row">
            <button className="st-btn" onClick={() => void addImages("Add filmstrip images", 40, false)}>
              + Images
            </button>
            <button className="st-btn st-btn--ghost" onClick={() => void addImages("Replace filmstrip images", 40, true)}>
              Replace all
            </button>
          </div>
          <div className="st-row" style={{ marginTop: 8 }}>
            <NumField label="»" title="Speed (px per second)" value={fx.speed} min={0} max={2000} step={5} onChange={(v, c) => set({ speed: v }, !c)} />
            <NumField label="W" title="Image width" value={fx.itemWidth} min={40} max={4000} step={10} onChange={(v, c) => set({ itemWidth: v }, !c)} />
          </div>
          <div className="st-row">
            <NumField label="Gap" value={fx.gap} min={0} max={400} onChange={(v, c) => set({ gap: v }, !c)} />
            <NumField label="R" title="Corner radius" value={fx.radius} min={0} max={400} onChange={(v, c) => set({ radius: v }, !c)} />
          </div>
          <Seg label="Direction" value={fx.direction} onChange={(direction) => set({ direction })} options={[{ value: "left", label: "← Left" }, { value: "right", label: "Right →" }]} />
        </>
      );
    case "beforeAfter":
      return (
        <>
          <div className="st-row">
            <NumField label="⇹" title="Divider position %" value={Math.round(fx.position * 100)} min={0} max={100} onChange={(v, c) => set({ position: v / 100 }, !c)} />
            <button className="st-btn st-btn--ghost" title="Swap before and after" onClick={() => patch({ assetIds: [...layer.assetIds].reverse() }, "Swap images")}>
              ⇄ Swap
            </button>
          </div>
          <div className="st-row">
            <input className="st-input" aria-label="Before label" placeholder="Before" defaultValue={fx.beforeLabel ?? ""} key={layer.id + "b" + fx.beforeLabel} onBlur={(e) => set(e.target.value ? { beforeLabel: e.target.value.slice(0, 300) } : { beforeLabel: null })} />
            <input className="st-input" aria-label="After label" placeholder="After" defaultValue={fx.afterLabel ?? ""} key={layer.id + "a" + fx.afterLabel} onBlur={(e) => set(e.target.value ? { afterLabel: e.target.value.slice(0, 300) } : { afterLabel: null })} />
          </div>
          <ColorField label="Handle colour" value={fx.handleColor} onChange={(handleColor) => set({ handleColor })} />
          <button className="st-btn" style={{ marginTop: 8 }} onClick={() => void addImages("Choose the before and after images (2)", 2, true)}>
            Replace images
          </button>
        </>
      );
  }
}
