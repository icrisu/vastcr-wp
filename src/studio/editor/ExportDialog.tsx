import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, FileJson, LayoutTemplate } from "lucide-react";
import { api } from "../api";
import { Dialog } from "../ui/Dialog";
import { useEditor } from "../store";
import { confirmDialog } from "../ui/Confirm";
import { VideoExport } from "./VideoExport";

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const doc = useEditor((s) => s.doc)!;
  const project = useEditor((s) => s.project)!;
  const notify = useEditor((s) => s.notify);
  const [tab, setTab] = useState<"embed" | "video">(doc.settings.presentation === "video" ? "video" : "embed");
  const [busy, setBusy] = useState(false);
  // Closing mid-render would throw the video away: ask first.
  const rendering = useRef(busy);
  useEffect(() => {
    rendering.current = busy;
  }, [busy]);
  const close = useCallback(async () => {
    if (rendering.current) {
      const stop = await confirmDialog({ title: "Stop creating the video?", text: "The video is not finished. If you stop now, you will have to start again.", confirmLabel: "Stop", cancelLabel: "Keep going", danger: true });
      // The render goes on behind the question: if it finished meanwhile, keep the video on screen.
      if (!stop || !rendering.current) return;
    }
    onClose();
  }, [onClose]);
  const shortcode = `[vastcr id="${project.id}"]`;
  return (
    <Dialog title="Export & embed" onClose={close} width={tab === "video" ? 720 : 620}>
      <div className="st-seg" style={{ marginBottom: 16 }}>
        <button aria-pressed={tab === "embed"} onClick={() => setTab("embed")} disabled={busy}>
          Website embed
        </button>
        <button aria-pressed={tab === "video"} onClick={() => setTab("video")}>
          Video file
        </button>
      </div>
      {tab === "embed" ? (
        <>
          <p className="st-hint" style={{ marginBottom: 10 }}>
            Publish the project, then add the <b>VASTCR Project</b> block in the block editor, or paste this shortcode anywhere:
          </p>
          <div className="st-inline" style={{ marginBottom: 18 }}>
            <div className="st-copybox" style={{ flex: 1 }}>
              {shortcode}
            </div>
            <button
              className="st-btn"
              onClick={async () => {
                await navigator.clipboard.writeText(shortcode);
                notify("success", "Shortcode copied");
              }}
            >
              <Copy /> Copy
            </button>
          </div>
          <button
            className="st-btn"
            onClick={() => {
              const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `${doc.meta.title.replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.vastcr.json`;
              a.click();
              URL.revokeObjectURL(a.href);
            }}
          >
            <FileJson /> Download project file (.vastcr.json)
          </button>
          <button
            className="st-btn"
            style={{ marginLeft: 8 }}
            onClick={async () => {
              const name = window.prompt("Template name", doc.meta.title);
              if (!name) return;
              try {
                await useEditor.getState().save();
                await api.request("POST", "templates", { projectId: project.id, name });
                notify("success", "Saved as template");
              } catch (e) {
                notify("error", (e as Error).message);
              }
            }}
          >
            <LayoutTemplate /> Save as template
          </button>
        </>
      ) : (
        <VideoExport onBusyChange={setBusy} />
      )}
    </Dialog>
  );
}
