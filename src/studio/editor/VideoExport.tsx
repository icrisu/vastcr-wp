import { __, _n, sprintf } from "@wordpress/i18n";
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
  return s < 60 ? sprintf(__("%d s", "vastcr"), s) : sprintf(__("%1$d min %2$d s", "vastcr"), Math.floor(s / 60), s % 60);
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
    if (m?.source === "cloud" && m.trackId && m.url) return { source: "cloud", track: { id: m.trackId, title: m.title ?? __("Track", "vastcr"), url: m.url } };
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
  const musicTitle = music.source === "media" ? (music.asset.alt ?? music.asset.src.split("/").pop() ?? __("Audio", "vastcr")) : music.source === "cloud" ? music.track.title : "";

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
    const [a] = await pickMedia({ type: "audio", title: __("Background music", "vastcr") });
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
    setPhase({ kind: "rendering", index: 0, count, progress: null, step: __("Preparing audio…", "vastcr") });
    const allWarnings: string[] = [];
    let silent = false;
    try {
      let audio: AudioBuffer | null = null;
      try {
        const buffer = musicUrl ? await decodeAudio(musicUrl) : null;
        audio = await mixAudio(doc, totalMs, buffer ? { buffer, volume, fade, duck } : null);
      } catch {
        allWarnings.push(sprintf(__("“%s” could not be read, so the music was left out", "vastcr"), musicTitle));
        audio = await mixAudio(doc, totalMs, null).catch(() => null);
      }
      const done: Result[] = [];
      for (let i = 0; i < count; i++) {
        const p = plan[i];
        setPhase({ kind: "rendering", index: i, count, progress: null, step: sprintf(__("Rendering %s…", "vastcr"), formatLabel(p.key, p.ab)) });
        const r = await exportVideo(doc, {
          format: p.key,
          artboard: p.ab,
          fit,
          quality,
          fps,
          audio,
          signal: controller.signal,
          onProgress: (progress) => setPhase({ kind: "rendering", index: i, count, progress, step: sprintf(__("Rendering %s…", "vastcr"), formatLabel(p.key, p.ab)) }),
        });
        silent ||= r.silent;
        allWarnings.push(...r.warnings);
        done.push({ key: p.key, url: URL.createObjectURL(r.blob), filename: `${slug(doc.meta.title)}-${p.key}-${r.width}x${r.height}.${r.ext}`, size: r.blob.size, width: r.width, height: r.height });
        setResults([...done]);
      }
      setPreviewKey(done[0]?.key ?? null);
      setPhase({ kind: "done", silent, warnings: [...new Set(allWarnings)] });
      notify("success", count > 1 ? sprintf(_n("%d video ready", "%d videos ready", count, "vastcr"), count) : __("Video ready", "vastcr"));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") setPhase({ kind: "idle" });
      else setPhase({ kind: "error", message: e instanceof VideoExportError && e.code === "unsupported" ? __("This browser can’t create videos at this size. Use a current Chrome, Edge or Safari on a computer.", "vastcr") : sprintf(__("Export failed: %s", "vastcr"), (e as Error).message) });
    } finally {
      abort.current = null;
    }
  };

  if (support && !support.video && phase.kind !== "rendering") {
    return <p className="st-hint">{__("This browser can’t encode video. Use a current version of Chrome, Edge or Safari on a computer to export video files.", "vastcr")}</p>;
  }

  const preview = results.find((r) => r.key === previewKey);
  const percent = phase.kind === "rendering" && phase.progress ? Math.floor((phase.progress.frame / phase.progress.total) * 100) : 0;
  const anyReshaped = plan.some((p) => p.reshaped);

  return (
    <div className="st-vexport">
      <span className="st-label">{__("Formats", "vastcr")}</span>
      <div className="st-vexport__formats" role="group" aria-label={__("Formats", "vastcr")}>
        {FORMAT_KEYS.map((k) => {
          const Icon = ICONS[k];
          const ab = pickArtboard(doc, k, current);
          const on = formats.includes(k);
          return (
            <button key={k} type="button" className="st-vexport__format" aria-pressed={on} onClick={() => toggleFormat(k)} disabled={rendering}>
              <Icon />
              <b>{k === "custom" ? __("Artboard", "vastcr") : `${EXPORT_FORMATS[k].label} ${EXPORT_FORMATS[k].ratio}`}</b>
              <small>{k === "custom" ? `${current.name} · ${current.width}×${current.height}` : EXPORT_FORMATS[k].platforms}</small>
              {k !== "custom" && <small className="st-vexport__from">{sprintf(__("from %s", "vastcr"), ab.name)}</small>}
            </button>
          );
        })}
      </div>

      <div className="st-row" style={{ marginTop: 12 }}>
        {anyReshaped && (
          <div className="st-field">
            <span className="st-label">{__("Different shape", "vastcr")}</span>
            <Seg<FitMode>
              label={__("When the artboard shape differs", "vastcr")}
              value={fit}
              onChange={setFit}
              options={[
                { value: "fit", label: __("Fit", "vastcr"), title: __("Show everything, on a blurred background", "vastcr") },
                { value: "fill", label: __("Fill", "vastcr"), title: __("Fill the frame, cropping the edges", "vastcr") },
              ]}
            />
          </div>
        )}
        <label className="st-field">
          <span className="st-label">{__("Quality", "vastcr")}</span>
          <select className="st-select" value={quality} onChange={(e) => setQuality(Number(e.target.value) as 720 | 1080 | 1440)} disabled={rendering}>
            <option value={720}>720p</option>
            <option value={1080}>1080p</option>
            <option value={1440}>1440p</option>
          </select>
        </label>
        <label className="st-field">
          <span className="st-label">{__("Frame rate", "vastcr")}</span>
          <select className="st-select" value={fps} onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)} disabled={rendering}>
            {[24, 30, 60].map((f) => (
              <option key={f} value={f}>
                {sprintf(__("%d fps", "vastcr"), f)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="st-vexport__music">
        <span className="st-label">
          <Music size={13} /> {__("Background music", "vastcr")}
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
            <option value="none">{__("None", "vastcr")}</option>
            {music.source === "media" ? <option value="media">{musicTitle}</option> : <option value="media">{__("Choose from Media Library…", "vastcr")}</option>}
            {music.source === "cloud" && !library?.some((t) => t.id === music.track.id) && <option value={`cloud:${music.track.id}`}>{music.track.title}</option>}
            {!!library?.length && (
              <optgroup label={__("VASTCR music library", "vastcr")}>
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
              {__("Change", "vastcr")}
            </button>
          )}
          {musicUrl && (
            <button className="st-btn st-btn--ghost st-icon-btn" aria-label={playing ? __("Pause preview", "vastcr") : __("Play preview", "vastcr")} onClick={togglePreview} disabled={rendering}>
              {playing ? <Pause /> : <Play />}
            </button>
          )}
        </div>
        {musicUrl && (
          <div className="st-row" style={{ marginTop: 8 }}>
            <label className="st-field">
              <span className="st-label">{sprintf(__("Volume %d%%", "vastcr"), Math.round(volume * 100))}</span>
              <input className="st-range" type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} disabled={rendering} />
            </label>
            <label className="st-field">
              <span className="st-label">{sprintf(__("Fade in/out %s s", "vastcr"), fade.toFixed(1))}</span>
              <input className="st-range" type="range" min={0} max={5} step={0.5} value={fade} onChange={(e) => setFade(Number(e.target.value))} disabled={rendering} />
            </label>
            {doc.audio.tracks.some((t) => !t.muted) && (
              <label className="st-field st-vexport__check">
                <input type="checkbox" checked={duck} onChange={(e) => setDuck(e.target.checked)} disabled={rendering} />
                <span>{__("Lower project audio", "vastcr")}</span>
              </label>
            )}
          </div>
        )}
        {cloud.connected && library !== null && library.length === 0 && <p className="st-hint">{__("The VASTCR music library is not available right now. You can use any audio file from your Media Library.", "vastcr")}</p>}
        {support && !support.audio && musicUrl && <p className="st-hint">{__("This browser can’t add sound to videos, so the export will be silent.", "vastcr")}</p>}
      </div>

      <p className="st-hint" style={{ margin: "10px 0 14px" }}>
        {duration(totalMs)} · {sprintf(_n("%d scene", "%d scenes", doc.scenes.length, "vastcr"), doc.scenes.length)} · {__("rendered in your browser. Keep this tab open while it renders.", "vastcr")}
      </p>
      {warnings.length > 0 && (
        <p className="st-hint st-vexport__warn">
          <TriangleAlert size={13} /> {sprintf(__("%s. Trim scenes, or post it as a regular video.", "vastcr"), warnings.join(" · "))}
        </p>
      )}

      {phase.kind === "rendering" ? (
        <div>
          <div className="st-hint" style={{ marginBottom: 6 }}>
            {phase.count > 1 ? `${sprintf(__("%1$d of %2$d", "vastcr"), phase.index + 1, phase.count)} · ` : ""}
            {phase.step} {phase.progress?.eta != null ? sprintf(__("about %s left", "vastcr"), duration(Math.max(1000, phase.progress.eta))) : ""}
          </div>
          <div className="st-inline">
            <div style={{ flex: 1, height: 8, borderRadius: 8, background: "var(--st-raised)", overflow: "hidden" }}>
              <div style={{ width: `${percent}%`, height: "100%", background: "var(--st-accent)", transition: "width .2s" }} />
            </div>
            <span className="st-hint" style={{ width: 40, textAlign: "right" }}>
              {percent}%
            </span>
            <button className="st-btn st-btn--ghost st-icon-btn" aria-label={__("Cancel export", "vastcr")} onClick={() => abort.current?.abort()}>
              <X />
            </button>
          </div>
        </div>
      ) : (
        <button className="st-btn st-btn--primary" onClick={start} disabled={!support?.video}>
          <Film /> {formats.length > 1 ? sprintf(_n("Create %d video", "Create %d videos", formats.length, "vastcr"), formats.length) : __("Create video", "vastcr")}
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
                  <Play size={14} /> {r.key === "custom" ? __("Artboard", "vastcr") : EXPORT_FORMATS[r.key].label} · {r.width}×{r.height} · {(r.size / 1024 / 1024).toFixed(1)} MB
                </button>
                <a className="st-btn" href={r.url} download={r.filename}>
                  <Download /> {__("Download", "vastcr")}
                </a>
              </div>
            ))}
            {phase.kind === "done" && phase.silent && <p className="st-hint">{__("This browser couldn’t add sound, so the video is silent.", "vastcr")}</p>}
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
