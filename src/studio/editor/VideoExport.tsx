import { useEffect, useRef, useState } from "react";
import { Film, X } from "lucide-react";
import { useEditor, currentArtboard } from "../store";
import { exportVideo, probeCapabilities, type ExportCapabilities } from "../export/exporter";
import { sceneTimeline } from "@vastcr/engine/core";

/** Browser-side video export (no server rendering). Shows only formats this browser can encode. */
export function VideoExport() {
  const doc = useEditor((s) => s.doc)!;
  const current = useEditor(currentArtboard)!;
  const notify = useEditor((s) => s.notify);
  const [artboardId, setArtboardId] = useState(current.id);
  const [size, setSize] = useState<720 | 1080 | 1440>(1080);
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [caps, setCaps] = useState<ExportCapabilities | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const ab = doc.artboards.find((a) => a.id === artboardId) ?? current;
  const seconds = sceneTimeline(doc).total / 1000;

  useEffect(() => {
    probeCapabilities(ab.width, ab.height).then(setCaps).catch(() => setCaps({ webcodecs: false, formats: [] }));
  }, [ab.width, ab.height]);

  const start = async () => {
    abort.current = new AbortController();
    setProgress(0);
    try {
      const { blob, ext } = await exportVideo(doc, { artboard: ab, maxDimension: size, fps, onProgress: setProgress, signal: abort.current.signal });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${doc.meta.title.replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}-${ab.id}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      notify("success", `Video exported (${(blob.size / 1024 / 1024).toFixed(1)} MB)`);
    } catch (e) {
      if ((e as Error).name !== "AbortError") notify("error", `Export failed: ${(e as Error).message}`);
    } finally {
      setProgress(null);
    }
  };

  if (caps && !caps.webcodecs) {
    return <p className="st-hint">This browser can’t encode video. Use a current version of Chrome, Edge or Safari to export video files.</p>;
  }
  return (
    <div>
      <div className="st-row">
        <label className="st-field">
          <span className="st-label">Format</span>
          <select className="st-select" value={artboardId} onChange={(e) => setArtboardId(e.target.value)} disabled={progress !== null}>
            {doc.artboards.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.width}×{a.height}
              </option>
            ))}
          </select>
        </label>
        <label className="st-field">
          <span className="st-label">Resolution</span>
          <select className="st-select" value={size} onChange={(e) => setSize(Number(e.target.value) as 720 | 1080 | 1440)} disabled={progress !== null}>
            <option value={720}>720p</option>
            <option value={1080}>1080p</option>
            <option value={1440}>1440p</option>
          </select>
        </label>
      </div>
      <div className="st-row">
        <label className="st-field">
          <span className="st-label">Frame rate</span>
          <select className="st-select" value={fps} onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)} disabled={progress !== null}>
            {[24, 30, 60].map((f) => (
              <option key={f} value={f}>
                {f} fps
              </option>
            ))}
          </select>
        </label>
        <div className="st-field">
          <span className="st-label">Encoder</span>
          <div className="st-hint" style={{ paddingTop: 6 }}>
            {caps === null ? "Checking…" : caps.formats.length ? `${caps.formats[0].container.toUpperCase()} · ${caps.formats[0].video}${caps.formats[0].audio !== "none" ? ` + ${caps.formats[0].audio}` : ""}` : "No supported encoder for this size"}
          </div>
        </div>
      </div>
      <p className="st-hint" style={{ margin: "6px 0 14px" }}>
        {seconds.toFixed(1)} s · all scenes in order · rendered entirely in your browser. Video layers export their poster frame.
      </p>
      {progress === null ? (
        <button className="st-btn st-btn--primary" onClick={start} disabled={!caps?.formats.length}>
          <Film /> Export video
        </button>
      ) : (
        <div className="st-inline">
          <div style={{ flex: 1, height: 8, borderRadius: 8, background: "var(--st-raised)", overflow: "hidden" }}>
            <div style={{ width: `${Math.round(progress * 100)}%`, height: "100%", background: "var(--st-accent)", transition: "width .2s" }} />
          </div>
          <span className="st-hint" style={{ width: 40, textAlign: "right" }}>
            {Math.round(progress * 100)}%
          </span>
          <button className="st-btn st-btn--ghost st-icon-btn" aria-label="Cancel export" onClick={() => abort.current?.abort()}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
