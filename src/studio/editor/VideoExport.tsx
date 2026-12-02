import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Film, Music, Pause, Play, Square as SquareIcon, RectangleHorizontal, RectangleVertical, Smartphone, Frame, X, TriangleAlert } from "lucide-react";
import type { VAsset, VExportPrefs } from "@vastcr/engine/core";
import { sceneTimeline } from "@vastcr/engine/core";
import { useEditor, currentArtboard } from "../store";
import { boot } from "../bootstrap";
import { pickMedia } from "../media";
import { Seg } from "../ui/fields";
import { exportVideo, VideoExportError, type ExportProgress } from "../export/exporter";
import { encoderSupport, type EncoderSupport } from "../export/encode";
import { decodeAudio, mixAudio } from "../export/audio";
import { EXPORT_FORMATS, FORMAT_KEYS, formatLabel, formatSize, lengthWarnings, pickArtboard, sameShape, type FitMode, type FormatKey } from "../export/formats";

type CloudTrack = { id: string; title: string; artist?: string; mood?: string; duration?: number; url: string };
type MusicChoice = { source: "none" } | { source: "media"; asset: VAsset } | { source: "cloud"; track: CloudTrack };
type Result = { key: FormatKey; url: string; filename: string; size: number; width: number; height: number };
type Phase = { kind: "idle" } | { kind: "rendering"; index: number; count: number; progress: ExportProgress | null; step: string } | { kind: "done"; silent: boolean; warnings: string[] } | { kind: "error"; message: string };

const ICONS: Record<FormatKey, typeof Film> = { vertical: Smartphone, youtube: RectangleHorizontal, feed: RectangleVertical, square: SquareIcon, custom: Frame };

function slug(s: string) {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "video"
  );
}

function duration(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** Browser-side video export (no server rendering): platform formats + background music. */
export function VideoExport({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const doc = useEditor((s) => s.doc)!;
  const current = useEditor(currentArtboard)!;
  const dispatch = useEditor((s) => s.dispatch);
  const notify = useEditor((s) => s.notify);
  const prefs = doc.settings.export;
  const cloud = boot().cloud;

  const [formats, setFormats] = useState<FormatKey[]>(() => prefs?.formats ?? [doc.settings.presentation === "video" ? "youtube" : "vertical"]);
  const [fit, setFit] = useState<FitMode>(prefs?.fit ?? "fit");
  const [quality, setQuality] = useState<720 | 1080 | 1440>(prefs?.quality ?? 1080);
  const [fps, setFps] = useState<24 | 30 | 60>(prefs?.fps ?? 30);
  const [music, setMusic] = useState<MusicChoice>(() => {
    const m = prefs?.music;
    if (m?.source === "media" && m.assetId && doc.assets[m.assetId]) return { source: "media", asset: doc.assets[m.assetId] };
    if (m?.source === "cloud" && m.trackId && m.url) return { source: "cloud", track: { id: m.trackId, title: m.title ?? "Track", url: m.url } };
    return { source: "none" };
  });
  const [volume, setVolume] = useState(prefs?.music?.volume ?? 0.8);
  const [fade, setFade] = useState(prefs?.music?.fade ?? 1.5);
  const [duck, setDuck] = useState(prefs?.music?.duck ?? true);
  const [library, setLibrary] = useState<CloudTrack[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [support, setSupport] = useState<EncoderSupport | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [results, setResults] = useState<Result[]>([]);
  const [previewKey, setPreviewKey] = useState<FormatKey | null>(null);
  const abort = useRef<AbortController | null>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);

  const totalMs = sceneTimeline(doc).total;
  const rendering = phase.kind === "rendering";
  const plan = useMemo(
    () =>
      formats.map((key) => {
        const ab = pickArtboard(doc, key, current);
        const size = formatSize(key, ab, quality);
        return { key, ab, size, reshaped: !sameShape(ab, size) };
      }),
    [formats, doc, current, quality],
  );
  const warnings = [...new Set(formats.flatMap((k) => lengthWarnings(k, totalMs / 1000)))];

  // Encoder check for the largest selected output.
  const probe = plan.reduce((a, p) => (p.size.width * p.size.height > a.width * a.height ? p.size : a), { width: 2, height: 2 });
  useEffect(() => {
    let live = true;
    encoderSupport(probe.width, probe.height)
      .then((s) => live && setSupport(s))
      .catch(() => live && setSupport({ video: false, container: null, audio: false }));
    return () => {
      live = false;
    };
  }, [probe.width, probe.height]);

  // The VASTCR music library is offered once the site is connected to VASTCR Cloud.
  useEffect(() => {
    if (!cloud.connected || !cloud.cloudUrl) return;
    fetch(`${cloud.cloudUrl}/api/music`, { credentials: "omit" })
      .then((r) => (r.ok ? r.json() : { tracks: [] }))
      .then((j: { tracks?: CloudTrack[] }) =>
        setLibrary(
          Array.isArray(j.tracks)
            ? j.tracks
                .filter((t) => t && typeof t.id === "string" && typeof t.url === "string" && typeof t.title === "string")
                .map((t) => ({ ...t, url: new URL(t.url, cloud.cloudUrl).href }))
                .filter((t) => /^https?:/.test(t.url))
            : [],
        ),
      )
      .catch(() => setLibrary([]));
  }, [cloud.connected, cloud.cloudUrl]);

  useEffect(() => onBusyChange?.(rendering), [rendering, onBusyChange]);
  useEffect(() => {
    if (!rendering) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [rendering]);
  // Release everything when the dialog closes.
  const resultsRef = useRef<Result[]>([]);
  resultsRef.current = results;
  useEffect(
    () => () => {
      abort.current?.abort();
      audioEl.current?.pause();
      resultsRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    },
    [],
  );

  const musicUrl = music.source === "media" ? music.asset.src : music.source === "cloud" ? music.track.url : null;
  const musicTitle = music.source === "media" ? (music.asset.alt ?? music.asset.src.split("/").pop() ?? "Audio") : music.source === "cloud" ? music.track.title : "";

  const stopPreview = () => {
    audioEl.current?.pause();
    setPlaying(false);
  };
  const togglePreview = () => {
    if (playing || !musicUrl) return stopPreview();
    audioEl.current?.pause();
    const a = new Audio(musicUrl);
    a.volume = volume;
    a.onended = () => setPlaying(false);
    audioEl.current = a;
    a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };
  useEffect(() => {
    if (audioEl.current) audioEl.current.volume = volume;
  }, [volume]);

  const chooseMedia = async () => {
    stopPreview();
    const [a] = await pickMedia({ type: "audio", title: "Background music" });
    if (a) setMusic({ source: "media", asset: a });
  };

  const toggleFormat = (k: FormatKey) => setFormats((f) => (f.includes(k) ? (f.length > 1 ? f.filter((x) => x !== k) : f) : FORMAT_KEYS.filter((x) => x === k || f.includes(x))));

  /** Remember the choices on the project (saved with it, never sent to the website). */
  const remember = () => {
    const next: VExportPrefs = {
      formats,
      fit,
      quality,
      fps,
      ...(music.source === "media"
        ? { music: { source: "media", assetId: music.asset.id, volume, fade, duck } }
        : music.source === "cloud"
          ? { music: { source: "cloud", trackId: music.track.id, url: music.track.url, title: music.track.title.slice(0, 200), volume, fade, duck } }
          : {}),
    };
    if (JSON.stringify(next) === JSON.stringify(prefs ?? null)) return;
    const ops = [];
    if (music.source === "media" && !doc.assets[music.asset.id]) ops.push({ op: "addAsset" as const, asset: music.asset });
    ops.push({ op: "updateSettings" as const, patch: { export: next } });
    dispatch(ops, "Video export settings");
  };

  const start = async () => {
    stopPreview();
    remember();
    results.forEach((r) => URL.revokeObjectURL(r.url));
    setResults([]);
    setPreviewKey(null);
    const controller = new AbortController();
    abort.current = controller;
    const count = plan.length;
    setPhase({ kind: "rendering", index: 0, count, progress: null, step: "Preparing audio…" });
    const allWarnings: string[] = [];
    let silent = false;
    try {
      let audio: AudioBuffer | null = null;
      try {
        const buffer = musicUrl ? await decodeAudio(musicUrl) : null;
        audio = await mixAudio(doc, totalMs, buffer ? { buffer, volume, fade, duck } : null);
      } catch {
        allWarnings.push(`“${musicTitle}” could not be read, so the music was left out`);
        audio = await mixAudio(doc, totalMs, null).catch(() => null);
      }
      const done: Result[] = [];
      for (let i = 0; i < count; i++) {
        const p = plan[i];
        setPhase({ kind: "rendering", index: i, count, progress: null, step: `Rendering ${formatLabel(p.key, p.ab)}…` });
        const r = await exportVideo(doc, {
          format: p.key,
          artboard: p.ab,
          fit,
          quality,
          fps,
          audio,
          signal: controller.signal,
          onProgress: (progress) => setPhase({ kind: "rendering", index: i, count, progress, step: `Rendering ${formatLabel(p.key, p.ab)}…` }),
        });
        silent ||= r.silent;
        allWarnings.push(...r.warnings);
        done.push({ key: p.key, url: URL.createObjectURL(r.blob), filename: `${slug(doc.meta.title)}-${p.key}-${r.width}x${r.height}.${r.ext}`, size: r.blob.size, width: r.width, height: r.height });
        setResults([...done]);
      }
      setPreviewKey(done[0]?.key ?? null);
      setPhase({ kind: "done", silent, warnings: [...new Set(allWarnings)] });
      notify("success", count > 1 ? `${count} videos ready` : "Video ready");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") setPhase({ kind: "idle" });
      else setPhase({ kind: "error", message: e instanceof VideoExportError && e.code === "unsupported" ? "This browser can’t create videos at this size. Use a current Chrome, Edge or Safari on a computer." : `Export failed: ${(e as Error).message}` });
    } finally {
      abort.current = null;
    }
  };

  if (support && !support.video && phase.kind !== "rendering") {
    return <p className="st-hint">This browser can’t encode video. Use a current version of Chrome, Edge or Safari on a computer to export video files.</p>;
  }

  const preview = results.find((r) => r.key === previewKey);
  const percent = phase.kind === "rendering" && phase.progress ? Math.floor((phase.progress.frame / phase.progress.total) * 100) : 0;
  const anyReshaped = plan.some((p) => p.reshaped);

  return (
    <div className="st-vexport">
      <span className="st-label">Formats</span>
      <div className="st-vexport__formats" role="group" aria-label="Formats">
        {FORMAT_KEYS.map((k) => {
          const Icon = ICONS[k];
          const ab = pickArtboard(doc, k, current);
          const on = formats.includes(k);
          return (
            <button key={k} type="button" className="st-vexport__format" aria-pressed={on} onClick={() => toggleFormat(k)} disabled={rendering}>
              <Icon />
              <b>{k === "custom" ? "Artboard" : `${EXPORT_FORMATS[k].label} ${EXPORT_FORMATS[k].ratio}`}</b>
              <small>{k === "custom" ? `${current.name} · ${current.width}×${current.height}` : EXPORT_FORMATS[k].platforms}</small>
              {k !== "custom" && <small className="st-vexport__from">from {ab.name}</small>}
            </button>
          );
        })}
      </div>

      <div className="st-row" style={{ marginTop: 12 }}>
        {anyReshaped && (
          <div className="st-field">
            <span className="st-label">Different shape</span>
            <Seg<FitMode>
              label="When the artboard shape differs"
              value={fit}
              onChange={setFit}
              options={[
                { value: "fit", label: "Fit", title: "Show everything, on a blurred background" },
                { value: "fill", label: "Fill", title: "Fill the frame, cropping the edges" },
              ]}
            />
          </div>
        )}
        <label className="st-field">
          <span className="st-label">Quality</span>
          <select className="st-select" value={quality} onChange={(e) => setQuality(Number(e.target.value) as 720 | 1080 | 1440)} disabled={rendering}>
            <option value={720}>720p</option>
            <option value={1080}>1080p</option>
            <option value={1440}>1440p</option>
          </select>
        </label>
        <label className="st-field">
          <span className="st-label">Frame rate</span>
          <select className="st-select" value={fps} onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)} disabled={rendering}>
            {[24, 30, 60].map((f) => (
              <option key={f} value={f}>
                {f} fps
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="st-vexport__music">
        <span className="st-label">
          <Music size={13} /> Background music
        </span>
        <div className="st-inline" style={{ flexWrap: "wrap" }}>
          <select
            className="st-select"
            style={{ flex: 1, minWidth: 180 }}
            disabled={rendering}
            value={music.source === "cloud" ? `cloud:${music.track.id}` : music.source}
            onChange={(e) => {
              stopPreview();
              const v = e.target.value;
              if (v === "none") setMusic({ source: "none" });
              else if (v === "media") void chooseMedia();
              else if (v.startsWith("cloud:")) {
                const t = library?.find((x) => `cloud:${x.id}` === v);
                if (t) setMusic({ source: "cloud", track: t });
              }
            }}
          >
            <option value="none">None</option>
            {music.source === "media" ? <option value="media">{musicTitle}</option> : <option value="media">Choose from Media Library…</option>}
            {music.source === "cloud" && !library?.some((t) => t.id === music.track.id) && <option value={`cloud:${music.track.id}`}>{music.track.title}</option>}
            {!!library?.length && (
              <optgroup label="VASTCR music library">
                {library.map((t) => (
                  <option key={t.id} value={`cloud:${t.id}`}>
                    {t.title}
                    {t.mood ? ` · ${t.mood}` : ""}
                    {t.duration ? ` · ${duration(t.duration * 1000)}` : ""}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {music.source === "media" && (
            <button className="st-btn" onClick={chooseMedia} disabled={rendering}>
              Change
            </button>
          )}
          {musicUrl && (
            <button className="st-btn st-btn--ghost st-icon-btn" aria-label={playing ? "Pause preview" : "Play preview"} onClick={togglePreview} disabled={rendering}>
              {playing ? <Pause /> : <Play />}
            </button>
          )}
        </div>
        {musicUrl && (
          <div className="st-row" style={{ marginTop: 8 }}>
            <label className="st-field">
              <span className="st-label">Volume {Math.round(volume * 100)}%</span>
              <input className="st-range" type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} disabled={rendering} />
            </label>
            <label className="st-field">
              <span className="st-label">Fade in/out {fade.toFixed(1)} s</span>
              <input className="st-range" type="range" min={0} max={5} step={0.5} value={fade} onChange={(e) => setFade(Number(e.target.value))} disabled={rendering} />
            </label>
            {doc.audio.tracks.some((t) => !t.muted) && (
              <label className="st-field st-vexport__check">
                <input type="checkbox" checked={duck} onChange={(e) => setDuck(e.target.checked)} disabled={rendering} />
                <span>Lower project audio</span>
              </label>
            )}
          </div>
        )}
        {cloud.connected && library !== null && library.length === 0 && <p className="st-hint">The VASTCR music library is not available right now. You can use any audio file from your Media Library.</p>}
        {support && !support.audio && musicUrl && <p className="st-hint">This browser can’t add sound to videos, so the export will be silent.</p>}
      </div>

      <p className="st-hint" style={{ margin: "10px 0 14px" }}>
        {duration(totalMs)} · {doc.scenes.length} scene{doc.scenes.length > 1 ? "s" : ""} · rendered in your browser. Keep this tab open while it renders.
      </p>
      {warnings.length > 0 && (
        <p className="st-hint st-vexport__warn">
          <TriangleAlert size={13} /> {warnings.join(" · ")}. Trim scenes, or post it as a regular video.
        </p>
      )}

      {phase.kind === "rendering" ? (
        <div>
          <div className="st-hint" style={{ marginBottom: 6 }}>
            {phase.count > 1 ? `${phase.index + 1} of ${phase.count} · ` : ""}
            {phase.step} {phase.progress?.eta != null ? `about ${duration(Math.max(1000, phase.progress.eta))} left` : ""}
          </div>
          <div className="st-inline">
            <div style={{ flex: 1, height: 8, borderRadius: 8, background: "var(--st-raised)", overflow: "hidden" }}>
              <div style={{ width: `${percent}%`, height: "100%", background: "var(--st-accent)", transition: "width .2s" }} />
            </div>
            <span className="st-hint" style={{ width: 40, textAlign: "right" }}>
              {percent}%
            </span>
            <button className="st-btn st-btn--ghost st-icon-btn" aria-label="Cancel export" onClick={() => abort.current?.abort()}>
              <X />
            </button>
          </div>
        </div>
      ) : (
        <button className="st-btn st-btn--primary" onClick={start} disabled={!support?.video}>
          <Film /> {formats.length > 1 ? `Create ${formats.length} videos` : "Create video"}
        </button>
      )}

      {phase.kind === "error" && <p className="st-hint st-vexport__warn">{phase.message}</p>}

      {results.length > 0 && (
        <div className="st-vexport__results">
          {preview && <video key={preview.url} src={preview.url} controls playsInline className="st-vexport__preview" style={{ aspectRatio: `${preview.width} / ${preview.height}` }} />}
          <div>
            {results.map((r) => (
              <div key={r.key} className="st-vexport__result" aria-current={r.key === previewKey}>
                <button className="st-btn st-btn--ghost" onClick={() => setPreviewKey(r.key)}>
                  <Play size={14} /> {r.key === "custom" ? "Artboard" : EXPORT_FORMATS[r.key].label} · {r.width}×{r.height} · {(r.size / 1024 / 1024).toFixed(1)} MB
                </button>
                <a className="st-btn" href={r.url} download={r.filename}>
                  <Download /> Download
                </a>
              </div>
            ))}
            {phase.kind === "done" && phase.silent && <p className="st-hint">This browser couldn’t add sound, so the video is silent.</p>}
            {phase.kind === "done" && phase.warnings.length > 0 && (
              <ul className="st-hint st-vexport__warn">
                {phase.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
