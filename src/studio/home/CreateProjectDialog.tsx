import { useState } from "react";
import type { VProjectType } from "@vastcr/engine/core";
import { createBlankDocument } from "@vastcr/engine/build";
import { Dialog } from "../ui/Dialog";
import { PROJECT_TYPES } from "../projectTypes";
import { api } from "../api";
import { navigate } from "../App";
import { useEditor } from "../store";

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<VProjectType>("lookbook");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useEditor((s) => s.notify);

  async function create() {
    setBusy(true);
    try {
      const name = title.trim() || `Untitled ${PROJECT_TYPES.find((t) => t.type === type)?.name.toLowerCase()}`;
      const project = await api.createProject(createBlankDocument(type, name));
      navigate(`/project/${project.id}`);
    } catch (e) {
      notify("error", (e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="New project"
      onClose={onClose}
      footer={
        <>
          <button className="st-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="st-btn st-btn--primary" onClick={create} disabled={busy}>
            {busy ? "Creating…" : "Create project"}
          </button>
        </>
      }
    >
      <label className="st-label" htmlFor="vx-new-title">
        Name
      </label>
      <input
        id="vx-new-title"
        className="st-input"
        style={{ height: 36, fontSize: 14, marginBottom: 18 }}
        placeholder="e.g. Autumn/Winter Lookbook"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && create()}
      />
      <span className="st-label">Type</span>
      <div className="st-types">
        {PROJECT_TYPES.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.type} type="button" className="st-type" aria-pressed={type === t.type} onClick={() => setType(t.type)} onDoubleClick={create}>
              <span className="st-type__icon">
                <Icon />
              </span>
              <span className="st-type__name">{t.name}</span>
              <span className="st-type__desc">{t.desc}</span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
