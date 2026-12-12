import { createInterpolateElement } from "@wordpress/element";
import { __ } from "@wordpress/i18n";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize2, X } from "lucide-react";
import type { VArtboard, VFrame, VLayer, VScene } from "@vastcr/engine/core";
import { baseArtboard, resolveFrame, sceneHeight, isHiddenOn, sceneTimeline } from "@vastcr/engine/core";
import type { VOperation } from "@vastcr/engine/ops";
import { useEditor, currentArtboard, currentScene } from "../store";
import { stopAudio, syncAudio } from "../audioPlayback";
import { StageView } from "./StageView";
import { TextEditor } from "./TextEditor";

type Box = { x: number; y: number; w: number; h: number };
type Guide = { kind: "v" | "h"; pos: number };
const SNAP_PX = 6;

/** Inspector fields commit on blur. Selecting on pointerdown can unmount them first, so blur before that. */
function commitInspectorField() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.closest(".st-right")) el.blur();
}

export function Canvas() {
  const doc = useEditor((s) => s.doc)!;
  const scene = useEditor(currentScene)!;
  const artboard = useEditor(currentArtboard)!;
  const mode = useEditor((s) => s.mode);
  const zoomSetting = useEditor((s) => s.zoom);
  const setZoom = useEditor((s) => s.setZoom);
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.5);

  const H = sceneHeight(scene, artboard);
  const W = artboard.width;

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const compute = () => {
      const pad = mode === "preview" ? 48 : 128;
      const sx = (el.clientWidth - pad) / W;
      const sy = (el.clientHeight - pad) / Math.min(H, mode === "preview" ? H : Math.max(H, artboard.height));
      setFit(Math.max(0.05, Math.min(sx, sy, 2)));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H, artboard.height, mode]);

  const zoom = zoomSetting === "fit" ? fit : zoomSetting;
  usePlayback(scene, playing, mode !== "preview");

  if (mode === "preview") return <Preview fit={fit} viewportRef={viewportRef} />;

  return (
    <section className="st-canvas" aria-label={__("Canvas", "vastcr")}>
      <div className="st-canvas__dots" />
      <div
        className="st-canvas__viewport"
        ref={viewportRef}
        onPointerDownCapture={commitInspectorField}
        onPointerDown={(e) => e.target === e.currentTarget && useEditor.getState().select([])}
      >
        <Artboard doc={doc} scene={scene} artboard={artboard} zoom={zoom} time={mode === "animate" || mode === "audio" || playhead > 0 ? playhead : null} />
      </div>
      <div className="st-zoom" role="group" aria-label={__("Zoom", "vastcr")}>
        <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={__("Zoom out", "vastcr")} onClick={() => setZoom(Math.max(0.05, zoom / 1.25))}>
          <Minus size={14} />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={__("Zoom in", "vastcr")} onClick={() => setZoom(Math.min(4, zoom * 1.25))}>
          <Plus size={14} />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={__("Fit to screen", "vastcr")} title={__("Fit", "vastcr")} onClick={() => setZoom("fit")}>
          <Maximize2 size={13} />
        </button>
      </div>
    </section>
  );
}

/** Plays the project's audio at a project time, unless Studio sound is off. */
function playSound(projectMs: number) {
  const { doc, sound } = useEditor.getState();
  if (doc && sound) syncAudio(doc, projectMs);
  else stopAudio();
}

/** Advances the playhead while playing (loops the scene). `audible` is off in Preview, which plays the sound on its own clock. */
function usePlayback(scene: VScene, playing: boolean, audible: boolean) {
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const s = useEditor.getState();
      const dt = now - last;
      last = now;
      let next = s.playhead + dt;
      if (next > scene.duration) next = 0;
      s.setPlayhead(next);
      if (audible && s.doc) playSound((sceneTimeline(s.doc).starts[s.doc.scenes.findIndex((x) => x.id === scene.id)] ?? 0) + next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (audible) stopAudio();
    };
  }, [playing, scene.id, scene.duration, audible]);
}

function Artboard({ doc, scene, artboard, zoom, time }: { doc: ReturnType<typeof useEditor.getState>["doc"] & object; scene: VScene; artboard: VArtboard; zoom: number; time: number | null }) {
  const selection = useEditor((s) => s.selection);
  const editingTextId = useEditor((s) => s.editingTextId);
  const select = useEditor((s) => s.select);
  const dispatch = useEditor((s) => s.dispatch);
  const setEditingText = useEditor((s) => s.setEditingText);
  const base = baseArtboard(doc);
  const W = artboard.width;
  const H = sceneHeight(scene, artboard);
  const stageRef = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const abOverride = artboard.id !== base.id ? artboard.id : undefined;

  // Scene layers plus the global ones drawn above them (both are selectable and movable).
  const globalLayers = doc.globals?.layers;
  const canvasLayers = useMemo(() => (globalLayers?.length ? [...scene.layers, ...globalLayers] : scene.layers), [scene.layers, globalLayers]);
  const frames = useMemo(() => {
    const m = new Map<string, VFrame>();
    for (const l of canvasLayers) if (!isHiddenOn(l, artboard.id)) m.set(l.id, resolveFrame(l, base, artboard));
    return m;
  }, [canvasLayers, base, artboard]);

  const toArtboard = useCallback(
    (clientX: number, clientY: number) => {
      const r = stageRef.current!.getBoundingClientRect();
      return { x: (clientX - r.left) / zoom, y: (clientY - r.top) / zoom };
    },
    [zoom],
  );

  /** Snaps a moving box to the stage and sibling layers; returns delta + guides. */
  const snap = useCallback(
    (box: Box, ignore: Set<string>) => {
      const th = SNAP_PX / zoom;
      const xs = [0, W / 2, W];
      const ys = [0, H / 2, H];
      frames.forEach((f, id) => {
        if (ignore.has(id)) return;
        xs.push(f.x, f.x + f.w / 2, f.x + f.w);
        ys.push(f.y, f.y + f.h / 2, f.y + f.h);
      });
      let dx = 0;
      let dy = 0;
      const g: Guide[] = [];
      let best = th;
      for (const edge of [box.x, box.x + box.w / 2, box.x + box.w]) {
        for (const x of xs) {
          const d = x - edge;
          if (Math.abs(d) < best) {
            best = Math.abs(d);
            dx = d;
          }
        }
      }
      if (best < th) g.push({ kind: "v", pos: xs.find((x) => [box.x + dx, box.x + dx + box.w / 2, box.x + dx + box.w].some((e) => Math.abs(e - x) < 0.01))! });
      best = th;
      for (const edge of [box.y, box.y + box.h / 2, box.y + box.h]) {
        for (const y of ys) {
          const d = y - edge;
          if (Math.abs(d) < best) {
            best = Math.abs(d);
            dy = d;
          }
        }
      }
      if (best < th) g.push({ kind: "h", pos: ys.find((y) => [box.y + dy, box.y + dy + box.h / 2, box.y + dy + box.h].some((e) => Math.abs(e - y) < 0.01))! });
      return { dx, dy, guides: g.filter((x) => x.pos !== undefined) };
    },
    [frames, W, H, zoom],
  );

  const startMove = useCallback(
    (e: React.PointerEvent, layer: VLayer) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const state = useEditor.getState();
      let ids = state.selection;
      if (e.shiftKey) {
        ids = ids.includes(layer.id) ? ids.filter((x) => x !== layer.id) : [...ids, layer.id];
        select(ids);
        return;
      }
      if (!ids.includes(layer.id)) {
        ids = [layer.id];
        select(ids);
      } else if (state.animationId) select(ids); // Back to the layer from a timeline bar.
      const movable = ids.map((id) => canvasLayers.find((l) => l.id === id)).filter((l): l is VLayer => !!l && !l.locked);
      if (!movable.length) return;
      const start = toArtboard(e.clientX, e.clientY);
      const startFrames = movable.map((l) => ({ id: l.id, f: frames.get(l.id)! })).filter((x) => x.f);
      const union = unionBox(startFrames.map((x) => x.f));
      const ignore = new Set(movable.map((l) => l.id));
      let moved = false;
      const key = `move-${Date.now()}`;
      const move = (ev: PointerEvent) => {
        const p = toArtboard(ev.clientX, ev.clientY);
        let dx = p.x - start.x;
        let dy = p.y - start.y;
        if (!moved && Math.hypot(dx * zoom, dy * zoom) < 3) return;
        moved = true;
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const s = ev.altKey ? { dx: 0, dy: 0, guides: [] } : snap({ ...union, x: union.x + dx, y: union.y + dy }, ignore);
        setGuides(s.guides);
        dispatch(
          startFrames.map(({ id, f }) => ({ op: "updateLayer", layerId: id, artboardId: abOverride, patch: { frame: { x: Math.round(f.x + dx + s.dx), y: Math.round(f.y + dy + s.dy) } } }) as VOperation),
          "Move",
          { coalesce: key },
        );
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setGuides([]);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [frames, canvasLayers, select, dispatch, toArtboard, snap, zoom, abOverride],
  );

  const layerProps = useCallback(
    (layer: VLayer) => ({
      onPointerDown: (e: React.PointerEvent) => startMove(e, layer),
      onPointerEnter: () => setHover(layer.id),
      onPointerLeave: () => setHover((h) => (h === layer.id ? null : h)),
      onDoubleClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        if (layer.type === "text" && !layer.locked) setEditingText(layer.id);
      },
    }),
    [startMove, setEditingText],
  );

  const startMarquee = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest(".vx-layer") || target.closest(".st-handle")) return;
    const start = toArtboard(e.clientX, e.clientY);
    select([]);
    const move = (ev: PointerEvent) => {
      const p = toArtboard(ev.clientX, ev.clientY);
      const box = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      setMarquee(box);
      const hit: string[] = [];
      frames.forEach((f, id) => {
        if (f.x < box.x + box.w && f.x + f.w > box.x && f.y < box.y + box.h && f.y + f.h > box.y) hit.push(id);
      });
      useEditor.setState({ selection: hit, inspectorSection: null });
    };
    const up = () => {
      setMarquee(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const selected = selection.map((id) => ({ id, f: frames.get(id) })).filter((x): x is { id: string; f: VFrame } => !!x.f);

  return (
    <div className="st-artboard" style={{ width: W * zoom, height: H * zoom }}>
      <div className="st-artboard__label">
        <b>{scene.name}</b>
        <span>
          {artboard.name} · {W}×{H}
        </span>
      </div>
      <div ref={stageRef} style={{ position: "absolute", inset: 0 }} onPointerDown={startMarquee}>
        <div>
          <StageView
            doc={doc}
            scene={scene}
            artboard={artboard}
            time={time}
            width={W * zoom}
            layerProps={layerProps}
            editingTextId={editingTextId}
            renderTextEditor={(layer) => <TextEditor layer={layer} artboard={artboard} />}
          />
        </div>
        {hover && !selection.includes(hover) && frames.get(hover) && <div className="st-sel st-sel--hover" style={boxStyle(frames.get(hover)!, zoom)} />}
        {selected.map(({ id, f }) => (
          <div key={id} className="st-sel" style={{ ...boxStyle(f, zoom), transform: f.rotation ? `rotate(${f.rotation}deg)` : undefined }} />
        ))}
        {selected.length === 1 && !editingTextId && (
          <Handles
            layer={canvasLayers.find((l) => l.id === selected[0].id)!}
            frame={selected[0].f}
            zoom={zoom}
            toArtboard={toArtboard}
            abOverride={abOverride}
          />
        )}
        {guides.map((g, i) => (
          <div key={i} className={`st-guide st-guide--${g.kind}`} style={g.kind === "v" ? { left: g.pos * zoom } : { top: g.pos * zoom }} />
        ))}
        {marquee && <div className="st-marquee" style={boxStyle({ ...marquee, rotation: 0, opacity: 1 }, zoom)} />}
      </div>
    </div>
  );
}

function boxStyle(f: Pick<VFrame, "x" | "y" | "w" | "h"> & Partial<VFrame>, zoom: number) {
  return { left: f.x * zoom, top: f.y * zoom, width: f.w * zoom, height: f.h * zoom };
}

function unionBox(fs: Pick<VFrame, "x" | "y" | "w" | "h">[]): Box {
  const x = Math.min(...fs.map((f) => f.x));
  const y = Math.min(...fs.map((f) => f.y));
  const r = Math.max(...fs.map((f) => f.x + f.w));
  const b = Math.max(...fs.map((f) => f.y + f.h));
  return { x, y, w: r - x, h: b - y };
}

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const CURSORS: Record<(typeof HANDLES)[number], string> = { nw: "nwse-resize", n: "ns-resize", ne: "nesw-resize", e: "ew-resize", se: "nwse-resize", s: "ns-resize", sw: "nesw-resize", w: "ew-resize" };

function Handles({ layer, frame, zoom, toArtboard, abOverride }: { layer: VLayer; frame: VFrame; zoom: number; toArtboard: (x: number, y: number) => { x: number; y: number }; abOverride?: string }) {
  const dispatch = useEditor((s) => s.dispatch);
  const [live, setLive] = useState<string | null>(null);
  if (layer.locked) return null;
  const keepRatio = layer.type === "image" || layer.type === "video" || layer.type === "product-card";

  const startResize = (e: React.PointerEvent, h: (typeof HANDLES)[number]) => {
    e.stopPropagation();
    const start = toArtboard(e.clientX, e.clientY);
    const f0 = { ...frame };
    const ratio = f0.w / f0.h;
    const key = `resize-${Date.now()}`;
    const move = (ev: PointerEvent) => {
      const p = toArtboard(ev.clientX, ev.clientY);
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      let { x, y, w, h: hh } = f0;
      if (h.includes("e")) w = f0.w + dx;
      if (h.includes("w")) {
        w = f0.w - dx;
        x = f0.x + dx;
      }
      if (h.includes("s")) hh = f0.h + dy;
      if (h.includes("n")) {
        hh = f0.h - dy;
        y = f0.y + dy;
      }
      if ((keepRatio !== ev.shiftKey) && h.length === 2) {
        if (Math.abs(dx) > Math.abs(dy)) {
          const nh = w / ratio;
          if (h.includes("n")) y = f0.y + (f0.h - nh);
          hh = nh;
        } else {
          const nw = hh * ratio;
          if (h.includes("w")) x = f0.x + (f0.w - nw);
          w = nw;
        }
      }
      if (ev.altKey) {
        // Resize from centre.
        x = f0.x - (w - f0.w) / 2;
        y = f0.y - (hh - f0.h) / 2;
      }
      w = Math.max(4, w);
      hh = Math.max(4, hh);
      setLive(`${Math.round(w)} × ${Math.round(hh)}`);
      dispatch([{ op: "updateLayer", layerId: layer.id, artboardId: abOverride, patch: { frame: { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) } } }], "Resize", { coalesce: key });
    };
    const up = () => {
      setLive(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    const cx = frame.x + frame.w / 2;
    const cy = frame.y + frame.h / 2;
    const key = `rotate-${Date.now()}`;
    const move = (ev: PointerEvent) => {
      const p = toArtboard(ev.clientX, ev.clientY);
      let deg = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      else if (Math.abs(deg) < 2) deg = 0;
      setLive(`${Math.round(deg)}°`);
      dispatch([{ op: "updateLayer", layerId: layer.id, artboardId: abOverride, patch: { frame: { rotation: Math.round(deg * 10) / 10 } } }], "Rotate", { coalesce: key });
    };
    const up = () => {
      setLive(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const pos = (h: string) => ({
    left: `${h.includes("w") ? 0 : h.includes("e") ? 100 : 50}%`,
    top: `${h.includes("n") ? 0 : h.includes("s") ? 100 : 50}%`,
  });

  return (
    <div style={{ position: "absolute", ...boxStyle(frame, zoom), transform: frame.rotation ? `rotate(${frame.rotation}deg)` : undefined, zIndex: 21, pointerEvents: "none" }}>
      {HANDLES.map((h) => (
        <span key={h} className="st-handle" style={{ ...pos(h), cursor: CURSORS[h] }} onPointerDown={(e) => startResize(e, h)} />
      ))}
      <span className="st-handle st-handle--rot" style={{ left: "50%", top: -24 }} onPointerDown={startRotate} title={__("Rotate (Shift snaps to 15°)", "vastcr")} />
      <span className="st-sel__size">{live ?? `${Math.round(frame.w)} × ${Math.round(frame.h)}`}</span>
    </div>
  );
}

/** Preview: slider/video play scenes in sequence; scroll projects stack sections. */
function Preview({ fit, viewportRef }: { fit: number; viewportRef: React.RefObject<HTMLDivElement | null> }) {
  const doc = useEditor((s) => s.doc)!;
  const artboard = useEditor(currentArtboard)!;
  const playing = useEditor((s) => s.playing);
  const [t, setT] = useState(0);
  const time = useRef(0);
  const [hintClosed, setHintClosed] = useState(false);
  const { starts, total } = useMemo(() => sceneTimeline(doc), [doc]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      time.current = (time.current + now - last) % Math.max(1, total);
      last = now;
      setT(time.current);
      playSound(time.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stopAudio();
    };
  }, [playing, total]);

  const scroll = doc.settings.presentation === "scroll";
  const idx = starts.reduce((acc, s, i) => (t >= s ? i : acc), 0);
  const width = Math.min(artboard.width * fit, artboard.width);
  return (
    <section className="st-canvas" aria-label={__("Preview", "vastcr")}>
      {scroll && doc.scenes.length > 1 && !hintClosed && (
        <div className="st-preview-hint" role="note">
          <span>
            {createInterpolateElement(__("<b>Scroll story:</b> scroll down to see the next scene. For a slideshow, switch <em>Scroll story</em> to <em>Slider</em> in the top bar.", "vastcr"), { b: <strong />, em: <em /> })}
          </span>
          <button type="button" className="st-preview-hint__close" aria-label={__("Dismiss hint", "vastcr")} onClick={() => setHintClosed(true)}>
            <X size={14} />
          </button>
        </div>
      )}
      <div className="st-canvas__viewport" ref={viewportRef} style={{ placeItems: scroll ? "start center" : "center" }}>
        {scroll ? (
          <div style={{ width, display: "flex", flexDirection: "column" }}>
            {doc.scenes.map((sc) => (
              <ScrollScene key={sc.id} doc={doc} scene={sc} artboard={artboard} width={width} />
            ))}
          </div>
        ) : (
          <div style={{ width, boxShadow: "0 40px 120px -30px rgba(0,0,0,.9)" }}>
            <StageView doc={doc} scene={doc.scenes[idx]} artboard={artboard} time={t - starts[idx]} width={width} />
          </div>
        )}
      </div>
    </section>
  );
}

function ScrollScene({ doc, scene, artboard, width }: { doc: NonNullable<ReturnType<typeof useEditor.getState>["doc"]>; scene: VScene; artboard: VArtboard; width: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<number>(0);
  useEffect(() => {
    let raf = 0;
    let startAt = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !startAt) {
          startAt = performance.now();
          const tick = (now: number) => {
            setT(now - startAt);
            if (now - startAt < scene.duration + 4000) raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
        }
      },
      { threshold: 0.25 },
    );
    if (ref.current) io.observe(ref.current);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [scene.duration]);
  return (
    <div ref={ref}>
      <StageView doc={doc} scene={scene} artboard={artboard} time={t} width={width} />
    </div>
  );
}
