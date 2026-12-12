import { __ } from "@wordpress/i18n";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Command as CommandIcon, ExternalLink, FlaskConical, History, Link2, Settings2, LayoutTemplate, CloudOff, Eye, Loader2, Monitor, Redo2, Smartphone, Square, Tablet, Undo2, Upload, AlertTriangle, RectangleVertical, RectangleHorizontal, Pause, Play, Download, X, PenTool, Film, Music, MonitorSmartphone } from "lucide-react";
import { useEditor, currentArtboard } from "../store";
import { navigate } from "../App";
import type { Mode } from "../store";
import { Seg } from "../ui/fields";
import { SoundButton } from "../ui/SoundButton";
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
  const modes = [modeTab("design", PenTool, __("Design", "vastcr")), modeTab("animate", Film, __("Animate", "vastcr")), modeTab("audio", Music, __("Audio", "vastcr")), modeTab("responsive", MonitorSmartphone, __("Responsive", "vastcr"))];

  return (
    <header className="st-top">
      <div className="st-top__group">
        <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => navigate("/")} aria-label={__("Back to projects", "vastcr")} title={__("Back to projects", "vastcr")}>
          <ArrowLeft />
        </button>
        <a className="st-logo st-top__logo" href="#/">
          VAST<b>CR</b>
        </a>
        <div className="st-top__title">
          <input
            aria-label={__("Project name", "vastcr")}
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
          <button className="st-btn" onClick={() => setMotionScene(null)} title={__("Back to the page editor", "vastcr")} aria-label={__("Back to page", "vastcr")}>
            <LayoutTemplate /> <span className="st-top__backtext">{__("Back to page", "vastcr")}</span>
          </button>
        )}
        {pageMode ? null : mode === "preview" ? (
          <span className="st-top__pill">
            <Seg label={__("Preview", "vastcr")} value="preview" options={[{ value: "preview", label: __("Preview", "vastcr") }]} onChange={() => {}} />
          </span>
        ) : (
          <Seg label={__("Workspace mode", "vastcr")} value={mode} options={modes} onChange={setMode} />
        )}
        {!pageMode && <div className={mode === "preview" ? "st-vsep st-top__pill" : "st-vsep"} />}
        <Seg
          label={__("Artboard", "vastcr")}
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
              {__("Plays as", "vastcr")}
            </span>
            <select
              className="st-select st-top__presentation st-top__plays"
              aria-label={__("Presentation on the website", "vastcr")}
              title={__("How this project plays on the website", "vastcr")}
              value={doc.settings.presentation}
              onChange={(e) => dispatch([{ op: "updateSettings", patch: { presentation: e.target.value as typeof doc.settings.presentation } }], "Presentation")}
            >
              <option value="scroll">{__("Scroll story", "vastcr")}</option>
              <option value="slider">{__("Slider", "vastcr")}</option>
              <option value="single">{__("Single scene", "vastcr")}</option>
              <option value="video">{__("Video", "vastcr")}</option>
            </select>
          </>
        )}
      </div>

      <div className="st-top__right">
        <button className="st-btn st-btn--ghost st-icon-btn st-top__history" onClick={undo} disabled={!canUndo} aria-label={__("Undo", "vastcr")} title={__("Undo (⌘Z)", "vastcr")}>
          <Undo2 />
        </button>
        <button className="st-btn st-btn--ghost st-icon-btn st-top__history" onClick={redo} disabled={!canRedo} aria-label={__("Redo", "vastcr")} title={__("Redo (⇧⌘Z)", "vastcr")}>
          <Redo2 />
        </button>
        <div className="st-vsep st-top__history" />
        {pageMode && onPageDialog && (
          <>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("palette")} title={__("Command palette (⌘K)", "vastcr")} aria-label={__("Command palette", "vastcr")}>
              <CommandIcon />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("snapshots")} title={__("Version history", "vastcr")} aria-label={__("Version history", "vastcr")}>
              <History />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("experiment")} title={__("A/B test", "vastcr")} aria-label={__("A/B test", "vastcr")}>
              <FlaskConical />
            </button>
            <button className="st-btn st-btn--ghost st-icon-btn" onClick={() => onPageDialog("settings")} title={__("Page settings: URL, SEO, layout", "vastcr")} aria-label={__("Page settings", "vastcr")}>
              <Settings2 />
            </button>
            <button
              className="st-btn"
              aria-label={__("Preview", "vastcr")}
              title={__("Open a preview of the saved draft (shareable link copied)", "vastcr")}
              onClick={async () => {
                await useEditor.getState().save();
                const r = await api.previewLink(project.id);
                await navigator.clipboard?.writeText(r.url).catch(() => undefined);
                window.open(r.url, "_blank", "noopener");
                notify("info", __("Preview opened. The link is copied and works for 7 days.", "vastcr"));
              }}
            >
              <Link2 /> <span className="st-top__text">{__("Preview", "vastcr")}</span>
            </button>
            {project.status === "published" && project.url && (
              <a className="st-btn st-btn--ghost st-icon-btn" href={project.url} target="_blank" rel="noreferrer" title={__("View live page", "vastcr")} aria-label={__("View live page", "vastcr")}>
                <ExternalLink />
              </a>
            )}
          </>
        )}
        {pageMode ? null : mode === "preview" ? (
          <>
            <button className="st-btn" onClick={() => setPlaying(!playing)} title={playing ? __("Pause (Space)", "vastcr") : __("Play (Space)", "vastcr")} aria-label={playing ? __("Pause", "vastcr") : __("Play", "vastcr")}>
              {playing ? <Pause /> : <Play />} <span className="st-top__text">{playing ? __("Pause", "vastcr") : __("Play", "vastcr")}</span>
            </button>
            <SoundButton />
            <button className="st-btn st-btn--primary" onClick={exitPreview} title={__("Back to editing (Esc)", "vastcr")}>
              <X /> {__("Exit preview", "vastcr")}
              <span className="st-kbd" aria-hidden="true">
                {__("Esc", "vastcr")}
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
            title={__("Preview", "vastcr")}
            aria-label={__("Preview", "vastcr")}
          >
            <Eye /> <span className="st-top__text">{__("Preview", "vastcr")}</span>
          </button>
        )}
        {!pageMode && (
          <button className="st-btn" onClick={() => (setPlaying(false), setExporting(true))} title={__("Export", "vastcr")} aria-label={__("Export", "vastcr")}>
            <Download /> <span className="st-top__text">{__("Export", "vastcr")}</span>
          </button>
        )}
        {/* One primary button at a time: while previewing it is Exit preview. */}
        <button
          className={pageMode || mode !== "preview" ? "st-btn st-btn--primary" : "st-btn"}
          disabled={!project.canPublish || publishing}
          title={project.canPublish ? __("Publish to the website", "vastcr") : __("Your WordPress role cannot publish", "vastcr")}
          onClick={async () => {
            setPublishing(true);
            await publish();
            setPublishing(false);
          }}
        >
          <Upload /> {project.status === "published" && !project.hasUnpublished ? __("Published", "vastcr") : __("Publish", "vastcr")}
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
        <Loader2 size={11} className="st-spin" /> {__("Saving…", "vastcr")}
      </span>
    );
  if (state === "conflict")
    return (
      <span className="st-save" data-state={state} title={err || __("Changed elsewhere, reload to continue", "vastcr")}>
        <AlertTriangle size={11} /> <span className="st-save__detail">{__("Changed elsewhere", "vastcr")}</span>{" "}
        <button className="st-btn st-btn--ghost" style={{ height: 18, padding: "0 4px", color: "inherit" }} onClick={() => window.location.reload()}>
          {__("Reload", "vastcr")}
        </button>
      </span>
    );
  if (state === "error")
    return (
      <span className="st-save" data-state={state} title={err ?? ""}>
        <CloudOff size={11} />{" "}
        <button className="st-btn st-btn--ghost" style={{ height: 18, padding: "0 4px", color: "inherit" }} onClick={() => save()}>
          {__("Retry save", "vastcr")}
        </button>
      </span>
    );
  if (state === "dirty") return <span className="st-save">{__("Unsaved changes", "vastcr")}</span>;
  return (
    <span className="st-save">
      <Check size={11} /> {project?.status !== "published" ? __("Saved · draft", "vastcr") : project.hasUnpublished ? __("Saved · unpublished changes", "vastcr") : __("Saved · live", "vastcr")}
    </span>
  );
}
