import { useEffect, useState } from "react";
import { ArrowLeft, Check, Command as CommandIcon, ExternalLink, FlaskConical, History, Link2, Settings2, LayoutTemplate, CloudOff, Eye, Loader2, Monitor, Redo2, Smartphone, Square, Tablet, Undo2, Upload, AlertTriangle, RectangleVertical, RectangleHorizontal, Pause, Play, Download, X, PenTool, Film, Music, MonitorSmartphone } from "lucide-react";
import { useEditor, currentArtboard } from "../store";
import { navigate } from "../App";
import type { Mode } from "../store";
import { Seg } from "../ui/fields";
import { ExportDialog } from "./ExportDialog";
import { api } from "../api";

const ARTBOARD_ICON: Record<string, typeof Monitor> = { desktop: Monitor, tablet: Tablet, mobile: Smartphone, square: Square, portrait: RectangleVertical, story: Smartphone, landscape: RectangleHorizontal, custom: Square };

export function TopBar({ onPageDialog }: { onPageDialog?: (d: "settings" | "experiment" | "snapshots" | "palette") => void } = {}) {
  const doc = useEditor((s) => s.doc)!;
  const project = useEditor((s) => s.project)!;
  const mode = useEditor((s) => s.mode);
  const setMode = useEditor((s) => s.setMode);
  const exitPreview = useEditor((s) => s.exitPreview);
  const artboard = useEditor(currentArtboard)!;
  const setArtboard = useEditor((s) => s.setArtboard);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const dispatch = useEditor((s) => s.dispatch);
  const publish = useEditor((s) => s.publish);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const [title, setTitle] = useState(doc.meta.title);
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const motionSceneId = useEditor((s) => s.motionSceneId);
  const setMotionScene = useEditor((s) => s.setMotionScene);
  const notify = useEditor((s) => s.notify);
  const isPage = doc.type === "page";
  const pageMode = isPage && !motionSceneId;

  useEffect(() => setTitle(doc.meta.title), [doc.meta.title]);

  // Narrow screens show the icon, wider ones the name (see .st-top in studio.css).
  const modeTab = (value: Mode, Icon: typeof Monitor, name: string) => ({
    value,
    title: name,
    label: (
      <>
        <Icon className="st-top__mode-icon" />
        <span className="st-top__mode-text">{name}</span>
      </>
    ),
  });
  const modes = [modeTab("design", PenTool, "Design"), modeTab("animate", Film, "Animate"), modeTab("audio", Music, "Audio"), modeTab("responsive", MonitorSmartphone, "Responsive")];

  return (
    <header className="st-top">
      <div className="st-top__group">
        <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => navigate("/")} aria-label="Back to projects" title="Back to projects">
          <ArrowLeft />
        </button>
        <a className="st-logo st-top__logo" href="#/">
          VAST<b>CR</b>
        </a>
        <div className="st-top__title">
          <input
            aria-label="Project name"
            title={title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== doc.meta.title && dispatch([{ op: "updateMeta", patch: { title: title.trim() } }], "Rename")}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <small>
            <SaveIndicator />
          </small>
        </div>
      </div>

      <div className="st-top__center">
        {isPage && motionSceneId && (
          <button className="st-btn" onClick={() => setMotionScene(null)} title="Back to the page editor" aria-label="Back to page">
            <LayoutTemplate /> <span className="st-top__backtext">Back to page</span>
          </button>
        )}
        {pageMode ? null : mode === "preview" ? (
          <span className="st-top__pill">
            <Seg label="Preview" value="preview" options={[{ value: "preview", label: "Preview" }]} onChange={() => {}} />
          </span>
        ) : (
          <Seg label="Workspace mode" value={mode} options={modes} onChange={setMode} />
        )}
        {!pageMode && <div className={mode === "preview" ? "st-vsep st-top__pill" : "st-vsep"} />}
        <Seg
          label="Artboard"
          value={artboard.id}
          onChange={setArtboard}
          options={doc.artboards.map((a) => {
            const Icon = ARTBOARD_ICON[a.preset] ?? Square;
            return { value: a.id, label: <Icon />, title: `${a.name} · ${a.width}×${a.height}` };
          })}
        />
        {!pageMode && (
          <>
            <div className="st-vsep st-top__plays" />
            <span className="st-top__label" aria-hidden="true">
              Plays as
            </span>
            <select
              className="st-select st-top__presentation st-top__plays"
              aria-label="Presentation on the website"
              title="How this project plays on the website"
              value={doc.settings.presentation}
              onChange={(e) => dispatch([{ op: "updateSettings", patch: { presentation: e.target.value as typeof doc.settings.presentation } }], "Presentation")}
            >
              <option value="scroll">Scroll story</option>
              <option value="slider">Slider</option>
              <option value="single">Single scene</option>
              <option value="video">Video</option>
            </select>
          </>
        )}
      </div>

      <div className="st-top__right">
        <button className="st-btn st-btn--ghost st-icon-btn st-top__history" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (⌘Z)">
          <Undo2 />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn st-top__history" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (⇧⌘Z)">
          <Redo2 />
        </button>
        <div className="st-vsep st-top__history" />
        {pageMode && onPageDialog && (
          <>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("palette")} title="Command palette (⌘K)" aria-label="Command palette">
              <CommandIcon />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("snapshots")} title="Version history" aria-label="Version history">
              <History />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("experiment")} title="A/B test" aria-label="A/B test">
              <FlaskConical />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("settings")} title="Page settings: URL, SEO, layout" aria-label="Page settings">
              <Settings2 />
            </button>
            <button
              className="st-btn"
              aria-label="Preview"
              title="Open a preview of the saved draft (shareable link copied)"
              onClick={async () => {
                await useEditor.getState().save();
                const r = await api.previewLink(project.id);
                await navigator.clipboard?.writeText(r.url).catch(() => undefined);
                window.open(r.url, "_blank", "noopener");
                notify("info", "Preview opened. The link is copied and works for 7 days.");
              }}
            >
              <Link2 /> <span className="st-top__text">Preview</span>
            </button>
            {project.status === "published" && project.url && (
              <a className="st-btn st-btn--ghost st-icon-btn" href={project.url} target="_blank" rel="noreferrer" title="View live page" aria-label="View live page">
                <ExternalLink />
              </a>
            )}
          </>
        )}
        {pageMode ? null : mode === "preview" ? (
          <>
            <button className="st-btn" onClick={() => setPlaying(!playing)} title={playing ? "Pause (Space)" : "Play (Space)"} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <Pause /> : <Play />} <span className="st-top__text">{playing ? "Pause" : "Play"}</span>
            </button>
            <button className="st-btn st-btn--primary" onClick={exitPreview} title="Back to editing (Esc)">
              <X /> Exit preview
              <span className="st-kbd" aria-hidden="true">
                Esc
              </span>
            </button>
          </>
        ) : (
          <button
            className="st-btn"
            onClick={() => {
              setMode("preview");
              setPlaying(true);
            }}
            title="Preview"
            aria-label="Preview"
          >
            <Eye /> <span className="st-top__text">Preview</span>
          </button>
        )}
        {!pageMode && (
          <button className="st-btn" onClick={() => setExporting(true)} title="Export" aria-label="Export">
            <Download /> <span className="st-top__text">Export</span>
          </button>
        )}
        {/* One primary button at a time: while previewing it is Exit preview. */}
        <button
          className={pageMode || mode !== "preview" ? "st-btn st-btn--primary" : "st-btn"}
          disabled={!project.canPublish || publishing}
          title={project.canPublish ? "Publish to the website" : "Your WordPress role cannot publish"}
          onClick={async () => {
            setPublishing(true);
            await publish();
            setPublishing(false);
          }}
        >
          <Upload /> {project.status === "published" && !project.hasUnpublished ? "Published" : "Publish"}
        </button>
      </div>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </header>
  );
}

function SaveIndicator() {
  const state = useEditor((s) => s.saveState);
  const err = useEditor((s) => s.saveError);
  const save = useEditor((s) => s.save);
  const project = useEditor((s) => s.project);
  if (state === "saving")
    return (
      <span className="st-save" data-state={state}>
        <Loader2 size={11} className="st-spin" /> Saving…
      </span>
    );
  if (state === "conflict")
    return (
      <span className="st-save" data-state={state} title={err || "Changed elsewhere, reload to continue"}>
        <AlertTriangle size={11} /> <span className="st-save__detail">Changed elsewhere,</span>{" "}
        <button className="st-btn st-btn--ghost" style={{ height: 18, padding: "0 4px", color: "inherit" }} onClick={() => window.location.reload()}>
          reload
        </button>
      </span>
    );
  if (state === "error")
    return (
      <span className="st-save" data-state={state} title={err ?? ""}>
        <CloudOff size={11} />{" "}
        <button className="st-btn st-btn--ghost" style={{ height: 18, padding: "0 4px", color: "inherit" }} onClick={() => save()}>
          Retry save
        </button>
      </span>
    );
  if (state === "dirty") return <span className="st-save">Unsaved changes</span>;
  return (
    <span className="st-save">
      <Check size={11} /> Saved · {project?.status === "published" ? (project.hasUnpublished ? "unpublished changes" : "live") : "draft"}
    </span>
  );
}
