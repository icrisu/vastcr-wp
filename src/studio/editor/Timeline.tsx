import { __, sprintf, _x } from "@wordpress/i18n";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Pause, Play, Plus, Repeat, SkipBack, Trash2, Music, Volume2, VolumeX, ZoomIn, ZoomOut, Eye, EyeOff, Lock, Unlock, GripVertical } from "lucide-react";
import type { VAnimation, VAudioTrack, VLayer, VScene } from "@vastcr/engine/core";
import { PRESET_LABELS, animationTracks, newId, sampleLayer, splitEnd, countUnits, layerTexts, sceneTimeline } from "@vastcr/engine/core";
import { addKeyframeAt, moveKeyframeTime } from "./keyframes";
import { MAX_SCENE, MIN_SCENE, motionEnd, setSceneLength, warnCutMotions } from "./sceneLength";
import { useEditor, currentScene, selectedAnimationLayer } from "../store";
import { confirmDialog } from "../ui/Confirm";
import { NumField } from "../ui/fields";
import { layerIcon } from "./LeftPanel";
import { pickMedia } from "../media";
import { useAudioInfo, type AudioInfo } from "../audioPlayback";
import { sourcePosition } from "../export/audio";
import { SoundButton } from "../ui/SoundButton";
import { boot } from "../bootstrap";

const NAME_W = 220;
/** Room after the scene end, so its grip can be dragged to the right (px). */
const END_PAD = 48;
/** Dragging the scene end this close to the edge of the timeline scrolls it (px). */
const EDGE = 24;

export function Timeline() {
  const doc = useEditor((s) => s.doc)!;
  const scene = useEditor(currentScene)!;
  const open = useEditor((s) => s.timelineOpen);
  const toggle = useEditor((s) => s.toggleTimeline);
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const setScene = useEditor((s) => s.setScene);
  const dispatch = useEditor((s) => s.dispatch);
  const mode = useEditor((s) => s.mode);
  const animationId = useEditor((s) => s.animationId);
  const animLayer = useEditor(selectedAnimationLayer);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  const tracksRef = useRef<HTMLDivElement>(null);
  /** While the scene end is dragged: the scale stays fixed and the tracks only grow, so the grip stays under the pointer. */
  const [endDrag, setEndDrag] = useState<{ pxPerMs: number; width: number } | null>(null);
  const stopEndDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopEndDrag.current?.(), []);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(300, el.clientWidth - NAME_W - END_PAD)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const pxPerMs = endDrag?.pxPerMs ?? (width * zoom) / Math.max(scene.duration, 1000);
  const tracksWidth = Math.max(width * zoom, Math.max(scene.duration, motionEnd(scene)) * pxPerMs, endDrag?.width ?? 0) + END_PAD;
  const zoomBy = (f: number) => setZoom((z) => Math.min(16, Math.max(1, Math.round(z * f * 100) / 100)));
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(Math.floor((ms % 1000) / 10)).padStart(2, "0")}`;

  const dragEnd = (e: React.PointerEvent) => {
    e.stopPropagation();
    const body = bodyRef.current;
    const tracks = tracksRef.current;
    if (e.button !== 0 || !body || !tracks) return;
    stopEndDrag.current?.();
    setPlaying(false);
    const from = scene.duration;
    const key = `scene-end-${Date.now()}`;
    const targets = [...snapTargets(scene, "", playhead).filter((t) => t !== from), motionEnd(scene)];
    const x0 = e.clientX;
    const grab = x0 - tracks.getBoundingClientRect().left - from * pxPerMs;
    let x = x0;
    let free = false;
    let raf = 0;
    const apply = () => {
      const ms = (x - grab - tracks.getBoundingClientRect().left) / pxPerMs;
      setSceneLength(snapTo(ms, targets, pxPerMs, free), key);
      const reached = useEditor.getState().doc?.scenes.find((s) => s.id === scene.id)?.duration ?? from;
      setEndDrag((d) => ({ pxPerMs, width: Math.max(d?.width ?? tracks.offsetWidth - END_PAD, reached * pxPerMs) }));
    };
    const scroll = () => {
      const r = body.getBoundingClientRect();
      const before = body.scrollLeft;
      if (x > x0 + 4 && x > r.right - EDGE) body.scrollLeft += 6;
      else if (x < x0 - 4 && x < r.left + NAME_W + EDGE) body.scrollLeft -= 6;
      if (body.scrollLeft !== before) apply();
      raf = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      x = ev.clientX;
      free = ev.altKey;
      apply();
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      stopEndDrag.current = null;
    };
    const up = () => {
      stop();
      setEndDrag(null);
      warnCutMotions(from);
    };
    stopEndDrag.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    raf = requestAnimationFrame(scroll);
  };

  const fitToMotions = () => {
    const end = motionEnd(scene);
    if (end) setSceneLength(end);
    else useEditor.getState().notify("info", __("This scene has no motions to fit to.", "vastcr"));
  };

  const addScene = () => {
    const ns: VScene = { id: newId("s"), name: sprintf(__("Scene %d", "vastcr"), doc.scenes.length + 1), duration: scene.duration, background: scene.background, trigger: scene.trigger, layers: [] };
    if (dispatch([{ op: "addScene", scene: ns, index: doc.scenes.indexOf(scene) + 1 }], "Add scene")) setScene(ns.id);
  };

  return (
    <footer className="st-time" data-collapsed={!open} aria-label={__("Timeline", "vastcr")}>
      <div className="st-time__bar">
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Back to start", "vastcr")} onClick={() => setPlayhead(0)}>
          <SkipBack />
        </button>
        <button className="st-btn st-icon-btn" aria-label={playing ? __("Pause", "vastcr") : __("Play", "vastcr")} onClick={() => setPlaying(!playing)} title={__("Play / pause (Space in Animate mode)", "vastcr")}>
          {playing ? <Pause /> : <Play />}
        </button>
        <SoundButton />
        <span className="st-time__clock">
          {fmt(playhead)} <span>/</span>
          <NumField key={scene.id} label="⟷" title={__("Scene length (seconds)", "vastcr")} value={scene.duration / 1000} min={MIN_SCENE / 1000} max={MAX_SCENE / 1000} step={0.25} precision={3} onChange={(v, done) => setSceneLength(v * 1000, done ? undefined : `scene-length-${scene.id}`)} />
          <span>s</span>
        </span>
        <div className="st-scenes" role="tablist" aria-label={__("Scenes", "vastcr")}>
          {doc.scenes.map((s, i) => (
            <button key={s.id} role="tab" className="st-scene-chip" aria-pressed={s.id === scene.id} onClick={() => setScene(s.id)}>
              {i + 1}. {s.name} <small>{+(s.duration / 1000).toFixed(2)}s</small>
            </button>
          ))}
          <button className="st-scene-chip" onClick={addScene} aria-label={__("Add scene", "vastcr")}>
            <Plus size={13} />
          </button>
        </div>
        {open && mode !== "audio" && animLayer && animationId && (
          <span className="st-tipwrap" style={{ flex: "none" }} title={animLayer.locked ? __("Unlock the layer to delete its animation.", "vastcr") : __("Delete the selected animation (Delete)", "vastcr")}>
            <button className="st-btn st-btn--danger-solid" style={{ height: 24, padding: "0 8px", gap: 5, fontSize: 12 }} disabled={!!animLayer.locked} onClick={() => dispatch([{ op: "removeAnimation", layerId: animLayer.id, animationId }], "Remove animation")}>
              <Trash2 style={{ width: 13, height: 13 }} /> {__("Delete motion", "vastcr")}
            </button>
          </span>
        )}
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Duplicate scene", "vastcr")} title={__("Duplicate scene", "vastcr")} onClick={() => {
          const id = newId("s");
          if (dispatch([{ op: "duplicateScene", sceneId: scene.id, newId: id }], "Duplicate scene")) setScene(id);
        }}>
          <Copy />
        </button>
        {/* Disabled buttons get no pointer events, so the tooltip lives on the wrapper. */}
        <span className="st-tipwrap" title={doc.scenes.length < 2 ? __("A project needs at least one scene. Add another scene to delete this one.", "vastcr") : __("Delete scene", "vastcr")}>
        <button className="st-btn st-btn--ghost st-icon-btn st-btn--danger" aria-label={doc.scenes.length < 2 ? __("Delete scene (unavailable: a project needs at least one scene)", "vastcr") : __("Delete scene", "vastcr")} disabled={doc.scenes.length < 2} onClick={async () => {
          if (!(await confirmDialog({ title: __("Delete this scene?", "vastcr"), text: sprintf(__("“%s” and its layers will be deleted. You can undo this with ⌘Z.", "vastcr"), scene.name), confirmLabel: __("Delete scene", "vastcr"), danger: true }))) return;
          const idx = doc.scenes.indexOf(scene);
          if (dispatch([{ op: "deleteScene", sceneId: scene.id }], "Delete scene")) setScene(doc.scenes[Math.max(0, idx - 1)].id === scene.id ? doc.scenes[idx + 1].id : doc.scenes[Math.max(0, idx - 1)].id);
        }}>
          <Trash2 />
        </button>
        </span>
        <div className="st-vsep" />
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Zoom out timeline", "vastcr")} title={__("Zoom out (⌘ + scroll)", "vastcr")} disabled={zoom <= 1} onClick={() => zoomBy(1 / 1.5)}>
          <ZoomOut />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Zoom in timeline", "vastcr")} title={__("Zoom in (⌘ + scroll)", "vastcr")} disabled={zoom >= 16} onClick={() => zoomBy(1.5)}>
          <ZoomIn />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={open ? __("Collapse timeline", "vastcr") : __("Expand timeline", "vastcr")} title={open ? __("Collapse timeline (maximise canvas)", "vastcr") : __("Expand timeline", "vastcr")} onClick={toggle}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
      </div>
      {open && (
        <div
          className="st-time__body"
          ref={bodyRef}
          onWheel={(e) => {
            if (!(e.metaKey || e.ctrlKey)) return;
            e.preventDefault();
            zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
          }}
        >
          <div className="st-track-names">
            <div className="st-track-name st-track-name--head" />
            {mode === "audio" ? <AudioNames /> : <TrackNames layers={scene.layers} />}
          </div>
          <div className="st-tracks" ref={tracksRef} style={{ width: tracksWidth }}>
            <Ruler duration={scene.duration} pxPerMs={pxPerMs} onScrub={setPlayhead} onDragEnd={dragEnd} onFit={fitToMotions} />
            {mode === "audio"
              ? <AudioTracks pxPerMs={pxPerMs} sceneStart={sceneTimeline(doc).starts[doc.scenes.indexOf(scene)] ?? 0} />
              : [...scene.layers].reverse().map((l) => <LayerTrack key={l.id} layer={l} pxPerMs={pxPerMs} scene={scene} />)}
            <div className="st-scene-end" data-dragging={endDrag ? "true" : undefined} style={{ left: scene.duration * pxPerMs }} />
            <div className="st-playhead" style={{ left: playhead * pxPerMs }} />
          </div>
        </div>
      )}
    </footer>
  );
}

/** Layer names column, topmost first. Drag a row to change its stacking order. */
function TrackNames({ layers }: { layers: VLayer[] }) {
  const dispatch = useEditor((s) => s.dispatch);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const end = () => (setDrag(null), setOver(null));
  const index = (id: string | null) => layers.findIndex((x) => x.id === id);
  return (
    <>
      {[...layers].reverse().map((l) => {
        const from = index(drag);
        const to = index(l.id);
        // Moving to a higher z lands above the target row, a lower z below it.
        const marker = drag && over === l.id && from >= 0 && from !== to ? (from < to ? "above" : "below") : undefined;
        return (
          <TrackName
            key={l.id}
            layer={l}
            dragging={drag === l.id}
            marker={marker}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", l.id);
              setDrag(l.id);
            }}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOver(l.id);
            }}
            onDragLeave={() => setOver((o) => (o === l.id ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              if (drag && drag !== l.id && from >= 0) dispatch([{ op: "reorderLayer", layerId: drag, index: to }], "Reorder layer");
              end();
            }}
            onDragEnd={end}
          />
        );
      })}
    </>
  );
}

type RowDrag = Pick<React.HTMLAttributes<HTMLDivElement>, "onDragStart" | "onDragOver" | "onDragLeave" | "onDrop" | "onDragEnd">;

function TrackName({ layer, dragging, marker, ...dnd }: { layer: VLayer; dragging: boolean; marker?: "above" | "below" } & RowDrag) {
  const selected = useEditor((s) => s.selection.includes(layer.id));
  const select = useEditor((s) => s.select);
  const dispatch = useEditor((s) => s.dispatch);
  const Icon = layerIcon(layer);
  return (
    <div
      className="st-track-name"
      aria-selected={selected}
      data-hidden={layer.hidden ? "true" : undefined}
      data-dragging={dragging ? "true" : undefined}
      data-dragover={marker}
      draggable
      {...dnd}
      onClick={() => select([layer.id])}
    >
      <GripVertical className="st-track-name__grip" aria-hidden="true" />
      <Icon />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", flex: 1 }}>{layer.name}</span>
      <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm st-track-name__tool" aria-label={layer.hidden ? __("Show layer", "vastcr") : __("Hide layer", "vastcr")} aria-pressed={!!layer.hidden} onClick={(e) => (e.stopPropagation(), dispatch([{ op: "updateLayer", layerId: layer.id, patch: { hidden: !layer.hidden } }], layer.hidden ? "Show layer" : "Hide layer"))}>
        {layer.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
      </button>
      <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm st-track-name__tool" aria-label={layer.locked ? __("Unlock layer", "vastcr") : __("Lock layer", "vastcr")} aria-pressed={!!layer.locked} onClick={(e) => (e.stopPropagation(), dispatch([{ op: "updateLayer", layerId: layer.id, patch: { locked: !layer.locked } }], layer.locked ? "Unlock layer" : "Lock layer"))}>
        {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
      </button>
    </div>
  );
}

type RulerProps = { duration: number; pxPerMs: number; onScrub: (ms: number) => void; onDragEnd: (e: React.PointerEvent) => void; onFit: () => void };

function Ruler({ duration, pxPerMs, onScrub, onDragEnd, onFit }: RulerProps) {
  const step = pxPerMs * 1000 > 120 ? 500 : 1000;
  const ticks = [];
  for (let t = 0; t <= duration; t += step) ticks.push(t);
  const scrub = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const set = (x: number) => onScrub(Math.max(0, Math.min(duration, (x - rect.left) / pxPerMs)));
    set(e.clientX);
    useEditor.getState().setPlaying(false);
    const move = (ev: PointerEvent) => set(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="st-ruler">
      <div className="st-ruler__scrub" onPointerDown={scrub} role="slider" aria-label={__("Playhead", "vastcr")} aria-valuemin={0} aria-valuemax={duration}>
        {ticks.map((t) => (
          <span key={t}>
            <i style={{ left: t * pxPerMs, height: t % 1000 === 0 ? 12 : 6, top: t % 1000 === 0 ? 14 : 20 }} />
            {t % 1000 === 0 && <b style={{ left: t * pxPerMs }}>{t / 1000}s</b>}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="st-scene-grip"
        style={{ left: duration * pxPerMs }}
        aria-label={sprintf(__("Scene end, %s seconds. Left and right arrows change the length.", "vastcr"), String(duration / 1000))}
        title={__("Drag to change the scene length (Alt: free). Double-click to fit the motions.", "vastcr")}
        onPointerDown={onDragEnd}
        onDoubleClick={onFit}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          // The editor nudges the selected layer with the same keys.
          e.preventDefault();
          e.stopPropagation();
          setSceneLength(duration + (e.key === "ArrowRight" ? 250 : -250));
        }}
      />
    </div>
  );
}

/** Times other bars, the playhead and the scene end offer as snap targets. */
function snapTargets(scene: VScene, except: string, playhead: number): number[] {
  const out = [0, scene.duration, playhead];
  for (const l of scene.layers) for (const a of l.animations ?? []) if (a.id !== except) out.push(a.start, a.start + a.duration);
  return out;
}

/** Snaps to a nearby target (6 px), else to a 50 ms grid. `free` (Alt) turns it off. */
function snapTo(ms: number, targets: number[], pxPerMs: number, free: boolean): number {
  if (free) return Math.round(ms);
  const near = targets.reduce((best, t) => (Math.abs(t - ms) < Math.abs(best - ms) ? t : best), Infinity);
  return Math.abs(near - ms) * pxPerMs <= 6 ? near : Math.round(ms / 50) * 50;
}

function LayerTrack({ layer, pxPerMs, scene }: { layer: VLayer; pxPerMs: number; scene: VScene }) {
  const selected = useEditor((s) => s.selection.includes(layer.id));
  const animationId = useEditor((s) => s.animationId);
  const select = useEditor((s) => s.select);
  const selectAnimation = useEditor((s) => s.selectAnimation);
  const dispatch = useEditor((s) => s.dispatch);
  const setMode = useEditor((s) => s.setMode);

  const drag = (e: React.PointerEvent, a: VAnimation, edge: "move" | "l" | "r") => {
    e.stopPropagation();
    selectAnimation(layer.id, a.id);
    if (layer.locked) return;
    const x0 = e.clientX;
    const key = `tl-${a.id}-${Date.now()}`;
    const targets = snapTargets(scene, a.id, useEditor.getState().playhead);
    const snap = (ms: number, free: boolean) => snapTo(ms, targets, pxPerMs, free);
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / pxPerMs;
      let { start, duration } = a;
      if (edge === "move") {
        start = Math.max(0, snap(a.start + d, ev.altKey));
        // Snap the end too when it lands closer to a target than the start does.
        const endSnap = snap(a.start + a.duration + d, ev.altKey) - a.duration;
        if (!ev.altKey && Math.abs(endSnap - (a.start + d)) < Math.abs(start - (a.start + d))) start = Math.max(0, endSnap);
      }
      if (edge === "l") {
        start = Math.max(0, Math.min(a.start + a.duration - 50, snap(a.start + d, ev.altKey)));
        duration = a.duration - (start - a.start);
      }
      if (edge === "r") duration = Math.max(50, snap(a.start + a.duration + d, ev.altKey) - a.start);
      if (a.kind !== "loop") start = Math.min(start, Math.max(0, scene.duration - 50));
      dispatch([{ op: "setAnimation", layerId: layer.id, animation: { ...a, start, duration } }], "Retime animation", { coalesce: key });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Drags every keyframe at time `t` (0..1 of the bar) along the bar. */
  const dragKf = (e: React.PointerEvent, a: VAnimation, t: number, barEl: HTMLElement) => {
    e.stopPropagation();
    selectAnimation(layer.id, a.id);
    if (layer.locked) return;
    const rect = barEl.getBoundingClientRect();
    const key = `kf-${a.id}-${Date.now()}`;
    let cur = t;
    const move = (ev: PointerEvent) => {
      const next = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const res = moveKeyframeTime(a, cur, ev.altKey ? next : Math.round(next * 40) / 40);
      if (!res) return;
      cur = res.t;
      dispatch([{ op: "setAnimation", layerId: layer.id, animation: res.anim }], "Move keyframe", { coalesce: key });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const units = (a: VAnimation) => (a.split ? countUnits(layerTexts(layer), a.split.by) : 0);
  return (
    <div className="st-track" aria-selected={selected} data-locked={layer.locked ? "true" : undefined} onPointerDown={() => select([layer.id])} onDoubleClick={() => setMode("animate")}>
      {(layer.animations ?? []).map((a) => {
        const end = a.kind === "loop" ? scene.duration : a.start + a.duration;
        const custom = !!a.tracks?.length;
        const kfTimes = new Set<number>();
        for (const tr of animationTracks(a)) for (const k of tr.keyframes) kfTimes.add(k.t);
        const tail = a.split && !a.split.typewriter && a.kind !== "loop" ? splitEnd(a, units(a)) - end : 0;
        return (
          <Fragment key={a.id}>
          {tail > 0 && <span className="st-anim__tail" style={{ left: end * pxPerMs, width: tail * pxPerMs }} aria-hidden title={__("Later letters/words finish here", "vastcr")} />}
          <div
            className="st-anim"
            aria-selected={selected && animationId === a.id}
            data-kind={a.kind}
            data-custom={custom ? "true" : undefined}
            style={{ left: a.start * pxPerMs, width: Math.max(14, (end - a.start) * pxPerMs) }}
            onPointerDown={(e) => drag(e, a, "move")}
            onDoubleClick={(e) => {
              // Double-click a custom bar: add a keyframe there (values sampled, so nothing jumps).
              if (!custom || layer.locked) return;
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const anim = addKeyframeAt(a, (e.clientX - r.left) / r.width, (tt) => sampleLayer({ animations: [{ ...a, start: 0, duration: 1 }] }, tt));
              if (anim) dispatch([{ op: "setAnimation", layerId: layer.id, animation: anim }], "Add keyframe");
            }}
            title={[
              a.preset ? PRESET_LABELS[a.preset] : __("Custom keyframes", "vastcr"),
              a.split && (a.split.typewriter ? __("typewriter", "vastcr") : a.split.by === "chars" ? __("by letter", "vastcr") : __("by word", "vastcr")),
              `${a.start}–${a.start + a.duration} ms`,
              custom && __("double-click to add a keyframe", "vastcr"),
              !layer.locked && __("Delete to remove", "vastcr"),
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <span className="st-anim__grip st-anim__grip--l" onPointerDown={(e) => drag(e, a, "l")} />
            {a.preset ? PRESET_LABELS[a.preset] : _x("custom", "motion", "vastcr")}
            {a.kind !== "loop" &&
              [...kfTimes].map((t) =>
                custom ? (
                  <span key={t} className="st-kf st-kf--edit" role="button" aria-label={sprintf(__("Keyframe at %d ms", "vastcr"), Math.round(a.start + t * a.duration))} title={__("Drag to retime (Alt: free)", "vastcr")} style={{ left: `${t * 100}%` }} onPointerDown={(e) => dragKf(e, a, t, e.currentTarget.parentElement as HTMLElement)} />
                ) : (
                  <span key={t} className="st-kf" style={{ left: `${t * 100}%` }} />
                ),
              )}
            <span className="st-anim__grip st-anim__grip--r" onPointerDown={(e) => drag(e, a, "r")} />
          </div>
          </Fragment>
        );
      })}
    </div>
  );
}

/* ───────── Audio ───────── */
function AudioNames() {
  const doc = useEditor((s) => s.doc)!;
  const dispatch = useEditor((s) => s.dispatch);
  return (
    <>
      {doc.audio.tracks.map((t) => (
        <div key={t.id} className="st-track-name" style={{ gap: 4 }}>
          <Music />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", flex: 1 }}>{t.name}</span>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-pressed={t.loop} aria-label={__("Loop track", "vastcr")} title={t.loop ? __("Loops until the project ends. Click to play it once.", "vastcr") : __("Loop track until the project ends", "vastcr")} onClick={() => dispatch([{ op: "setAudioTrack", track: { ...t, loop: !t.loop } }], "Loop")}>
            <Repeat size={12} />
          </button>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={t.muted ? __("Unmute", "vastcr") : __("Mute", "vastcr")} onClick={() => dispatch([{ op: "setAudioTrack", track: { ...t, muted: !t.muted } }], "Mute")}>
            {t.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
          </button>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={__("Remove track", "vastcr")} onClick={() => dispatch([{ op: "removeAudioTrack", trackId: t.id }], "Remove audio")}>
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      {boot().user.canUpload && (
        <div className="st-track-name">
          <button
            className="st-btn st-btn--ghost"
            style={{ height: 24, padding: "0 6px" }}
            onClick={async () => {
              const [a] = await pickMedia({ type: "audio", title: __("Add audio", "vastcr") });
              if (!a) return;
              const s = useEditor.getState();
              const track: VAudioTrack = { id: newId("au"), name: a.alt || __("Audio", "vastcr"), kind: "music", assetId: a.id, start: 0, offset: 0, volume: 0.8, fadeIn: 800, fadeOut: 1500, loop: false };
              s.dispatch([...(s.doc!.assets[a.id] ? [] : [{ op: "addAsset" as const, asset: { ...a, kind: "audio" as const } }]), { op: "setAudioTrack", track }], "Add audio");
            }}
          >
            <Plus size={12} /> {__("Add audio track", "vastcr")}
          </button>
        </div>
      )}
    </>
  );
}

function AudioTracks({ pxPerMs, sceneStart }: { pxPerMs: number; sceneStart: number }) {
  const doc = useEditor((s) => s.doc)!;
  const { total } = sceneTimeline(doc);
  return (
    <>
      {doc.audio.tracks.map((t) => (
        <AudioClip key={t.id} track={t} src={doc.assets[t.assetId]?.src} pxPerMs={pxPerMs} sceneStart={sceneStart} total={total} />
      ))}
      <div className="st-track" />
    </>
  );
}

/** Drawn until the file is decoded and its real length is known (ms). */
const UNKNOWN_LENGTH = 8000;

function AudioClip({ track: t, src, pxPerMs, sceneStart, total }: { track: VAudioTrack; src?: string; pxPerMs: number; sceneStart: number; total: number }) {
  const dispatch = useEditor((s) => s.dispatch);
  const info = useAudioInfo(src);
  const once = Math.max(0, (info?.duration ?? UNKNOWN_LENGTH) - t.offset);
  // A looped track plays until the project ends.
  const len = t.duration ?? (t.loop ? Math.max(0, total - t.start) : once);
  const drag = (e: React.PointerEvent) => {
    const x0 = e.clientX;
    const key = `au-${t.id}-${Date.now()}`;
    const move = (ev: PointerEvent) => dispatch([{ op: "setAudioTrack", track: { ...t, start: Math.max(0, Math.round((t.start + (ev.clientX - x0) / pxPerMs) / 50) * 50) } }], "Move audio", { coalesce: key });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="st-track">
      <div className="st-audio-clip" style={{ left: (t.start - sceneStart) * pxPerMs, width: Math.max(20, len * pxPerMs) }} onPointerDown={drag} title={sprintf(__("Start %1$d ms · volume %2$d%%", "vastcr"), t.start, Math.round(t.volume * 100))}>
        {info && <Waveform info={info} offset={t.offset} loop={t.loop} len={len} width={len * pxPerMs} />}
        <span style={{ position: "relative" }}>{t.name}</span>
      </div>
    </div>
  );
}

/** Browsers refuse very wide canvases; a longer clip stretches this one. */
const MAX_WAVE_PX = 8192;

/** Draws the part of the source the clip plays, repeated when it loops. */
function Waveform({ info, offset, loop, len, width }: { info: AudioInfo; offset: number; loop: boolean; len: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = (c.width = Math.min(MAX_WAVE_PX, c.clientWidth * devicePixelRatio));
    const h = (c.height = c.clientHeight * devicePixelRatio);
    const g = c.getContext("2d")!;
    g.fillStyle = "#3ddc97";
    for (let x = 0; x < w; x++) {
      const ms = sourcePosition({ offset, loop }, info.duration, (x / w) * len);
      const v = info.peaks[Math.floor((ms / info.duration) * info.peaks.length)] ?? 0;
      const bh = Math.max(1, v * h * 0.9);
      g.fillRect(x, (h - bh) / 2, 1, bh);
    }
  }, [info, offset, loop, len, width]);
  return <canvas ref={ref} aria-hidden />;
}
