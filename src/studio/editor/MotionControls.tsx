import { useEffect, useRef, useState } from "react";
import { animationTracks, PRESET_LABELS, PRESETS_BY_KIND, REST_STATE, sampleLayer, stateTransform, clipInsets, type VAnimation, type VAnimProperty, type VEasing, type VLayer, type VPreset } from "@vastcr/engine/core";
import { addKeyframeAt, addTrack, keyframeTimes, moveKeyframeTime, removeKeyframeAt, removeTrack, setKeyframeEasing, setKeyframeValue } from "./keyframes";
import { NumField, Seg, ColorField } from "../ui/fields";

/* ───────── preset picker ───────── */

/**
 * Preset grid. Each tile previews its motion with the engine's own sampler (the same one
 * the website and the video export use), playing while the tile is hovered or focused.
 */
export function PresetPicker({ kind, value, onPick, custom }: { kind: VAnimation["kind"]; value?: VPreset; onPick: (p: VPreset) => void; custom: boolean }) {
  return (
    <div className="st-presets" role="listbox" aria-label="Animation preset">
      {PRESETS_BY_KIND[kind].map((p) => (
        <PresetTile key={p} kind={kind} preset={p} selected={!custom && p === value} onPick={() => onPick(p)} />
      ))}
    </div>
  );
}

function PresetTile({ kind, preset, selected, onPick }: { kind: VAnimation["kind"]; preset: VPreset; selected: boolean; onPick: () => void }) {
  const dot = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const el = dot.current;
    if (!el) return;
    // Small tiles: a third of the real distance keeps the motion inside the tile.
    const anim: VAnimation = { id: "p", kind, preset, intensity: 0.35, start: kind === "out" ? 200 : 0, duration: kind === "loop" ? 1600 : 900, easing: kind === "loop" ? "easeInOut" : "easeOutCubic" };
    const paint = (t: number | null) => {
      const s = t === null ? (kind === "out" ? REST_STATE : sampleLayer({ animations: [anim] }, kind === "in" ? 900 : 0)) : sampleLayer({ animations: [anim] }, t);
      const [ct, cr, cb, cl] = clipInsets(s);
      el.style.transform = stateTransform(s, (px) => `${px}px`, undefined, "120px");
      el.style.opacity = String(s.opacity);
      el.style.filter = s.blur > 0 ? `blur(${s.blur * 0.5}px)` : "";
      el.style.clipPath = s.clip > 0 ? `inset(${ct}% ${cr}% ${cb}% ${cl}%)` : "";
    };
    if (!live) {
      paint(null);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const cycle = anim.start + anim.duration + 500;
    const tick = () => {
      paint((performance.now() - t0) % cycle);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, kind, preset]);
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className="st-preset"
      onClick={onPick}
      onPointerEnter={() => setLive(true)}
      onPointerLeave={() => setLive(false)}
      onFocus={() => setLive(true)}
      onBlur={() => setLive(false)}
    >
      <span className="st-preset__stage" aria-hidden>
        <span ref={dot} className="st-preset__dot" />
      </span>
      <span className="st-preset__label">{PRESET_LABELS[preset]}</span>
    </button>
  );
}

/* ───────── text effect (split / typewriter) ───────── */

type TextMode = "box" | "chars" | "words" | "typewriter";

export function TextFxControls({ anim, onChange }: { anim: VAnimation; onChange: (patch: Partial<VAnimation>, live?: boolean) => void }) {
  const mode: TextMode = !anim.split ? "box" : anim.split.typewriter ? "typewriter" : anim.split.by;
  const setMode = (m: TextMode) => {
    if (m === "box") return onChange({ split: undefined });
    if (m === "typewriter") return onChange({ split: { by: "chars", stagger: 0, order: "forward", typewriter: true } });
    onChange({ split: { by: m, stagger: anim.split?.stagger || (m === "chars" ? 35 : 90), order: anim.split?.order ?? "forward" } });
  };
  return (
    <div className="st-textfx">
      <Seg
        label="Animate text"
        value={mode}
        onChange={setMode}
        options={[
          { value: "box", label: "Whole", title: "Animate the text box" },
          { value: "chars", label: "Letters", title: "Letter by letter" },
          { value: "words", label: "Words", title: "Word by word" },
          { value: "typewriter", label: "Type", title: "Typewriter: letters appear one at a time over the duration" },
        ]}
      />
      {anim.split && !anim.split.typewriter && (
        <div className="st-row" style={{ marginTop: 6 }}>
          <NumField label="⋯" title="Delay between letters/words (ms)" value={anim.split.stagger} min={0} max={2000} step={5} onChange={(v, c) => onChange({ split: { ...anim.split!, stagger: v } }, !c)} />
          <select className="st-select" aria-label="Order" value={anim.split.order} onChange={(e) => onChange({ split: { ...anim.split!, order: e.target.value as NonNullable<VAnimation["split"]>["order"] } })}>
            <option value="forward">First to last</option>
            <option value="reverse">Last to first</option>
            <option value="center">From the centre</option>
            <option value="edges">From the edges</option>
            <option value="random">Random</option>
          </select>
        </div>
      )}
    </div>
  );
}

/** Replaces a preset by its keyframes, so the timeline can edit them. */
export function toKeyframes(anim: VAnimation): Partial<VAnimation> {
  return { tracks: structuredClone(animationTracks(anim)), preset: undefined };
}

/* ───────── interactions (website only) ───────── */

export function InteractionControls({ layer, patch }: { layer: VLayer; patch: (p: Record<string, unknown>, label: string, live?: boolean) => void }) {
  const hover = layer.interact?.hover;
  const cursor = layer.interact?.cursor;
  const setHover = (h: Partial<NonNullable<typeof hover>> | null, live = false) => patch({ interact: { hover: h === null ? null : { scale: 1, lift: 0, brightness: 1, duration: 300, ...hover, ...h } } }, "Hover", live);
  return (
    <>
      <label className="st-inline">
        <input type="checkbox" checked={!!hover} onChange={(e) => setHover(e.target.checked ? { scale: 1.04, lift: 4 } : null)} />
        On hover
      </label>
      {hover && (
        <div style={{ marginTop: 6 }}>
          <div className="st-row">
            <NumField label="⤢" title="Scale %" value={Math.round(hover.scale * 100)} min={50} max={200} onChange={(v, c) => setHover({ scale: v / 100 }, !c)} />
            <NumField label="↑" title="Lift (px)" value={hover.lift} min={-200} max={200} onChange={(v, c) => setHover({ lift: v }, !c)} />
          </div>
          <div className="st-row">
            <NumField label="☀" title="Brightness %" value={Math.round(hover.brightness * 100)} min={0} max={200} onChange={(v, c) => setHover({ brightness: v / 100 }, !c)} />
            <label className="st-inline">
              <input type="checkbox" checked={!!hover.shadow} onChange={(e) => setHover({ shadow: e.target.checked })} />
              Shadow
            </label>
          </div>
        </div>
      )}
      <div className="st-row" style={{ marginTop: 8 }}>
        <select
          className="st-select"
          aria-label="Follow the pointer"
          value={cursor?.kind ?? ""}
          onChange={(e) => patch({ interact: { cursor: e.target.value ? { kind: e.target.value, strength: cursor?.strength ?? 0.5 } : null } }, "Pointer effect")}
        >
          <option value="">No pointer effect</option>
          <option value="tilt">Tilt toward the pointer</option>
          <option value="magnetic">Magnetic</option>
          <option value="depth">Depth (moves with the mouse)</option>
        </select>
        {cursor && <NumField label="◉" title="Strength %" value={Math.round(cursor.strength * 100)} min={0} max={100} onChange={(v, c) => patch({ interact: { cursor: { ...cursor, strength: v / 100 } } }, "Pointer effect", !c)} />}
      </div>
      <p className="st-hint">Works on the website with a mouse. Previews and videos show the resting state.</p>
    </>
  );
}

/* ───────── shadow ───────── */

export function ShadowControls({ layer, patch }: { layer: VLayer; patch: (p: Record<string, unknown>, label: string, live?: boolean) => void }) {
  const sh = layer.shadow;
  const set = (p: Partial<NonNullable<typeof sh>>, live = false) => patch({ shadow: { x: 0, y: 24, blur: 60, spread: -12, color: "#00000040", ...sh, ...p } }, "Shadow", live);
  return (
    <>
      <label className="st-inline">
        <input type="checkbox" checked={!!sh} onChange={(e) => (e.target.checked ? set({}) : patch({ shadow: null }, "Shadow"))} />
        Shadow
      </label>
      {sh && (
        <div style={{ marginTop: 6 }}>
          <div className="st-row">
            <NumField label="X" value={sh.x} min={-400} max={400} onChange={(v, c) => set({ x: v }, !c)} />
            <NumField label="Y" value={sh.y} min={-400} max={400} onChange={(v, c) => set({ y: v }, !c)} />
          </div>
          <div className="st-row">
            <NumField label="◌" title="Blur" value={sh.blur} min={0} max={400} onChange={(v, c) => set({ blur: v }, !c)} />
            <NumField label="±" title="Spread" value={sh.spread ?? 0} min={-200} max={200} onChange={(v, c) => set({ spread: v }, !c)} />
          </div>
          <ColorField label="Shadow colour" value={sh.color} onChange={(c) => set({ color: c })} />
        </div>
      )}
    </>
  );
}

/* ───────── keyframe table (custom tracks) ───────── */

const PROP_LABEL: Record<VAnimProperty, string> = { x: "X", y: "Y", scale: "Scale", rotate: "Rotate", opacity: "Opacity", blur: "Blur", clip: "Mask %", skewX: "Skew", rotateY: "Turn 3D" };
const EASE_OPTS: VEasing[] = ["linear", "easeOutCubic", "easeInOutCubic", "easeOutExpo", "easeInOutExpo", "easeOutBack", "spring", "easeIn", "easeOut", "easeInOut"];

export function KeyframeTable({ anim, playhead, onChange }: { anim: VAnimation; playhead: number; onChange: (a: VAnimation, label: string, live?: boolean) => void }) {
  const times = keyframeTimes(anim);
  const props = (anim.tracks ?? []).map((t) => t.property);
  const valueAt = (p: VAnimProperty, t: number) => anim.tracks?.find((tr) => tr.property === p)?.keyframes.find((k) => Math.abs(k.t - t) < 1e-4);
  const atPlayhead = (playhead - anim.start) / anim.duration;
  const missing = (Object.keys(PROP_LABEL) as VAnimProperty[]).filter((p) => !props.includes(p));
  return (
    <div className="st-kftable">
      {times.map((t, i) => (
        <div key={t} className="st-kftable__row">
          <NumField
            label="t"
            title="Time (ms from the animation's start)"
            value={Math.round(t * anim.duration)}
            min={0}
            max={anim.duration}
            step={10}
            onChange={(v, c) => {
              const r = moveKeyframeTime(anim, t, v / anim.duration);
              if (r) onChange(r.anim, "Move keyframe", !c);
            }}
          />
          <div className="st-kftable__vals">
            {props.map((p) => {
              const k = valueAt(p, t);
              return (
                <NumField
                  key={p}
                  label={PROP_LABEL[p].slice(0, 2)}
                  title={PROP_LABEL[p]}
                  value={k?.value ?? NaN}
                  step={p === "scale" || p === "opacity" ? 0.05 : 1}
                  precision={p === "scale" || p === "opacity" ? 2 : 1}
                  onChange={(v, c) => onChange(setKeyframeValue(anim, t, p, v), "Keyframe value", !c)}
                />
              );
            })}
            {i > 0 && (
              <select className="st-select" aria-label="Easing into this keyframe" value={anim.tracks?.[0]?.keyframes.find((k) => Math.abs(k.t - t) < 1e-4)?.easing ?? ""} onChange={(e) => onChange(setKeyframeEasing(anim, t, (e.target.value || undefined) as VEasing | undefined), "Keyframe easing")}>
                <option value="">Ease: auto</option>
                {EASE_OPTS.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            )}
          </div>
          <button
            className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm"
            aria-label="Delete keyframe"
            disabled={times.length <= 2}
            onClick={() => {
              const r = removeKeyframeAt(anim, t);
              if (r) onChange(r, "Delete keyframe");
            }}
          >
            ×
          </button>
        </div>
      ))}
      <div className="st-row">
        <button
          className="st-btn"
          disabled={atPlayhead <= 0 || atPlayhead >= 1}
          title={atPlayhead <= 0 || atPlayhead >= 1 ? "Move the playhead inside this animation" : "Add a keyframe where the playhead is"}
          onClick={() => {
            const r = addKeyframeAt(anim, atPlayhead, (tt) => sampleLayer({ animations: [{ ...anim, start: 0, duration: 1 }] }, tt));
            if (r) onChange(r, "Add keyframe");
          }}
        >
          + Keyframe at playhead
        </button>
        {missing.length > 0 && (
          <select
            className="st-select"
            aria-label="Animate another property"
            value=""
            onChange={(e) => {
              const r = addTrack(anim, e.target.value as VAnimProperty);
              if (r) onChange(r, "Add property");
            }}
          >
            <option value="">+ Property…</option>
            {missing.map((p) => (
              <option key={p} value={p}>
                {PROP_LABEL[p]}
              </option>
            ))}
          </select>
        )}
      </div>
      {props.length > 1 && (
        <div className="st-inline" style={{ flexWrap: "wrap", gap: 4 }}>
          {props.map((p) => (
            <button key={p} className="st-btn st-btn--ghost" style={{ height: 22, padding: "0 6px", fontSize: 11 }} title={`Stop animating ${PROP_LABEL[p]}`} onClick={() => {
              const r = removeTrack(anim, p);
              if (r) onChange(r, "Remove property");
            }}>
              × {PROP_LABEL[p]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
