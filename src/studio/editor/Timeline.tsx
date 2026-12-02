import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Pause, Play, Plus, SkipBack, Trash2, Music, Volume2, VolumeX } from "lucide-react";
import type { VAnimation, VAudioTrack, VLayer, VScene } from "@vastcr/engine/core";
import { animationTracks, newId } from "@vastcr/engine/core";
import { useEditor, currentScene } from "../store";
import { layerIcon } from "./LeftPanel";
import { pickMedia } from "../media";
import { boot } from "../bootstrap";

const NAME_W = 220;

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
  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(300, el.clientWidth - NAME_W - 16)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const pxPerMs = width / Math.max(scene.duration, 1000);
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(Math.floor((ms % 1000) / 10)).padStart(2, "0")}`;

  const addScene = () => {
    const ns: VScene = { id: newId("s"), name: `Scene ${doc.scenes.length + 1}`, duration: scene.duration, background: scene.background, trigger: scene.trigger, layers: [] };
    if (dispatch([{ op: "addScene", scene: ns, index: doc.scenes.indexOf(scene) + 1 }], "Add scene")) setScene(ns.id);
  };

  return (
    <footer className="st-time" data-collapsed={!open} aria-label="Timeline">
      <div className="st-time__bar">
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label="Back to start" onClick={() => setPlayhead(0)}>
          <SkipBack />
        </button>
        <button className="st-btn st-icon-btn" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)} title="Play / pause (Space in Animate mode)">
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="st-time__clock">
          {fmt(playhead)} <span>/ {fmt(scene.duration)}</span>
        </span>
        <div className="st-scenes" role="tablist" aria-label="Scenes">
          {doc.scenes.map((s, i) => (
            <button key={s.id} role="tab" className="st-scene-chip" aria-pressed={s.id === scene.id} onClick={() => setScene(s.id)}>
              {i + 1}. {s.name} <small>{(s.duration / 1000).toFixed(1)}s</small>
            </button>
          ))}
          <button className="st-scene-chip" onClick={addScene} aria-label="Add scene">
            <Plus size={13} />
          </button>
        </div>
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label="Duplicate scene" title="Duplicate scene" onClick={() => {
          const id = newId("s");
          if (dispatch([{ op: "duplicateScene", sceneId: scene.id, newId: id }], "Duplicate scene")) setScene(id);
        }}>
          <Copy />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn st-btn--danger" aria-label="Delete scene" title="Delete scene" disabled={doc.scenes.length < 2} onClick={() => {
          const idx = doc.scenes.indexOf(scene);
          if (dispatch([{ op: "deleteScene", sceneId: scene.id }], "Delete scene")) setScene(doc.scenes[Math.max(0, idx - 1)].id === scene.id ? doc.scenes[idx + 1].id : doc.scenes[Math.max(0, idx - 1)].id);
        }}>
          <Trash2 />
        </button>
        <div className="st-vsep" />
        <button className="st-btn st-btn--ghost st-icon-btn" aria-label={open ? "Collapse timeline" : "Expand timeline"} title={open ? "Collapse timeline (maximise canvas)" : "Expand timeline"} onClick={toggle}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
      </div>
      {open && (
        <div className="st-time__body" ref={bodyRef}>
          <div className="st-track-names">
            <div className="st-track-name st-track-name--head" />
            {mode === "audio" ? <AudioNames /> : [...scene.layers].reverse().map((l) => <TrackName key={l.id} layer={l} />)}
          </div>
          <div className="st-tracks" style={{ width: width + 16 }}>
            <Ruler duration={scene.duration} pxPerMs={pxPerMs} onScrub={setPlayhead} />
            {mode === "audio"
              ? <AudioTracks pxPerMs={pxPerMs} sceneStart={doc.scenes.slice(0, doc.scenes.indexOf(scene)).reduce((s, x) => s + x.duration, 0)} />
              : [...scene.layers].reverse().map((l) => <LayerTrack key={l.id} layer={l} pxPerMs={pxPerMs} scene={scene} />)}
            <div className="st-scene-end" style={{ left: scene.duration * pxPerMs }} />
            <div className="st-playhead" style={{ left: playhead * pxPerMs }} />
          </div>
        </div>
      )}
    </footer>
  );
}

function TrackName({ layer }: { layer: VLayer }) {
  const selected = useEditor((s) => s.selection.includes(layer.id));
  const select = useEditor((s) => s.select);
  const Icon = layerIcon(layer);
  return (
    <div className="st-track-name" aria-selected={selected} onClick={() => select([layer.id])}>
      <Icon />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{layer.name}</span>
    </div>
  );
}

function Ruler({ duration, pxPerMs, onScrub }: { duration: number; pxPerMs: number; onScrub: (ms: number) => void }) {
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
    <div className="st-ruler" onPointerDown={scrub} role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration}>
      {ticks.map((t) => (
        <span key={t}>
          <i style={{ left: t * pxPerMs, height: t % 1000 === 0 ? 12 : 6, top: t % 1000 === 0 ? 14 : 20 }} />
          {t % 1000 === 0 && <b style={{ left: t * pxPerMs }}>{t / 1000}s</b>}
        </span>
      ))}
    </div>
  );
}

function LayerTrack({ layer, pxPerMs, scene }: { layer: VLayer; pxPerMs: number; scene: VScene }) {
  const selected = useEditor((s) => s.selection.includes(layer.id));
  const select = useEditor((s) => s.select);
  const dispatch = useEditor((s) => s.dispatch);
  const setMode = useEditor((s) => s.setMode);

  const drag = (e: React.PointerEvent, a: VAnimation, edge: "move" | "l" | "r") => {
    e.stopPropagation();
    select([layer.id]);
    const x0 = e.clientX;
    const key = `tl-${a.id}-${Date.now()}`;
    const snap = (ms: number) => Math.round(ms / 50) * 50;
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / pxPerMs;
      let { start, duration } = a;
      if (edge === "move") start = Math.max(0, snap(a.start + d));
      if (edge === "l") {
        start = Math.max(0, Math.min(a.start + a.duration - 50, snap(a.start + d)));
        duration = a.duration - (start - a.start);
      }
      if (edge === "r") duration = Math.max(50, snap(a.duration + d));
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

  return (
    <div className="st-track" aria-selected={selected} onPointerDown={() => select([layer.id])} onDoubleClick={() => setMode("animate")}>
      {(layer.animations ?? []).map((a) => {
        const end = a.kind === "loop" ? scene.duration : a.start + a.duration;
        const kfTimes = new Set<number>();
        for (const tr of animationTracks(a)) for (const k of tr.keyframes) kfTimes.add(k.t);
        return (
          <div key={a.id} className="st-anim" data-kind={a.kind} style={{ left: a.start * pxPerMs, width: Math.max(14, (end - a.start) * pxPerMs) }} onPointerDown={(e) => drag(e, a, "move")} title={`${a.preset ?? "custom"} · ${a.start}–${a.start + a.duration} ms`}>
            <span className="st-anim__grip st-anim__grip--l" onPointerDown={(e) => drag(e, a, "l")} />
            {a.preset ?? "custom"}
            {a.kind !== "loop" && [...kfTimes].map((t) => <span key={t} className="st-kf" style={{ left: `${t * 100}%` }} />)}
            <span className="st-anim__grip st-anim__grip--r" onPointerDown={(e) => drag(e, a, "r")} />
          </div>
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
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label={t.muted ? "Unmute" : "Mute"} onClick={() => dispatch([{ op: "setAudioTrack", track: { ...t, muted: !t.muted } }], "Mute")}>
            {t.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
          </button>
          <button className="st-btn st-btn--ghost st-icon-btn st-icon-btn--sm" aria-label="Remove track" onClick={() => dispatch([{ op: "removeAudioTrack", trackId: t.id }], "Remove audio")}>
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
              const [a] = await pickMedia({ type: "audio", title: "Add audio" });
              if (!a) return;
              const s = useEditor.getState();
              const track: VAudioTrack = { id: newId("au"), name: a.alt || "Audio", kind: "music", assetId: a.id, start: 0, offset: 0, volume: 0.8, fadeIn: 800, fadeOut: 1500, loop: false };
              s.dispatch([...(s.doc!.assets[a.id] ? [] : [{ op: "addAsset" as const, asset: { ...a, kind: "audio" as const } }]), { op: "setAudioTrack", track }], "Add audio");
            }}
          >
            <Plus size={12} /> Add audio track
          </button>
        </div>
      )}
    </>
  );
}

function AudioTracks({ pxPerMs, sceneStart }: { pxPerMs: number; sceneStart: number }) {
  const doc = useEditor((s) => s.doc)!;
  const dispatch = useEditor((s) => s.dispatch);
  return (
    <>
      {doc.audio.tracks.map((t) => {
        const src = doc.assets[t.assetId]?.src;
        const left = (t.start - sceneStart) * pxPerMs;
        const len = (t.duration ?? doc.assets[t.assetId]?.duration ?? 8000) * pxPerMs;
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
          <div key={t.id} className="st-track">
            <div className="st-audio-clip" style={{ left, width: Math.max(20, len) }} onPointerDown={drag} title={`Start ${t.start} ms · volume ${Math.round(t.volume * 100)}%`}>
              {src && <Waveform src={src} />}
              <span style={{ position: "relative" }}>{t.name}</span>
            </div>
          </div>
        );
      })}
      <div className="st-track" />
    </>
  );
}

const peaksCache = new Map<string, Float32Array>();

/** Draws decoded peaks with the Web Audio API (cached per source). */
function Waveform({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(peaksCache.get(src) ?? null);
  useEffect(() => {
    if (peaks) return;
    let alive = true;
    (async () => {
      try {
        const buf = await (await fetch(src, { credentials: "same-origin" })).arrayBuffer();
        const ctx = new OfflineAudioContext(1, 1, 44100);
        const audio = await ctx.decodeAudioData(buf);
        const data = audio.getChannelData(0);
        const n = 400;
        const out = new Float32Array(n);
        const block = Math.floor(data.length / n);
        for (let i = 0; i < n; i++) {
          let m = 0;
          for (let j = 0; j < block; j += 16) m = Math.max(m, Math.abs(data[i * block + j]));
          out[i] = m;
        }
        peaksCache.set(src, out);
        if (alive) setPeaks(out);
      } catch {
        // Undecodable or cross-origin audio: no waveform, clip still works.
      }
    })();
    return () => {
      alive = false;
    };
  }, [src, peaks]);
  const draw = useMemo(() => peaks, [peaks]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !draw) return;
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const h = (c.height = c.clientHeight * devicePixelRatio);
    const g = c.getContext("2d")!;
    g.fillStyle = "#3ddc97";
    for (let x = 0; x < w; x++) {
      const v = draw[Math.floor((x / w) * draw.length)] ?? 0;
      const bh = Math.max(1, v * h * 0.9);
      g.fillRect(x, (h - bh) / 2, 1, bh);
    }
  }, [draw]);
  return <canvas ref={ref} aria-hidden />;
}
