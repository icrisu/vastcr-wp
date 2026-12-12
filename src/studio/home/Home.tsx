import { formatDate } from "../dates";
import { __, sprintf } from "@wordpress/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, FolderOpen, MoreHorizontal, Plus, Search, Sparkles, Trash2, PanelsTopLeft } from "lucide-react";
import type { VDocument } from "@vastcr/engine/core";
import { api, type ProjectSummary } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { confirmDialog } from "../ui/Confirm";
import { PROJECT_TYPES, typeMeta } from "../projectTypes";
import { StageView } from "../editor/StageView";
import { NewWizard } from "./NewWizard";
import { flowCss, renderFlowSection } from "@vastcr/engine/render";
import { HomeNav } from "./HomeNav";

export function Home({ route }: { route: string }) {
  const [items, setItems] = useState<ProjectSummary[] | null>(null);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const isNew = route === "/new" || route.startsWith("/new?");
  const [creating, setCreating] = useState(isNew);
  useEffect(() => {
    if (isNew) setCreating(true);
  }, [isNew, route]);
  const notify = useEditor((s) => s.notify);

  const load = useCallback(() => {
    api
      .listProjects({ search, type })
      .then((r) => setItems(r.items))
      .catch((e) => {
        setItems([]);
        notify("error", e.message);
      });
  }, [search, type, notify]);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  return (
    <div className="st-home">
      <HomeNav active="projects" />
      <main className="st-home__main">
        <div className="st-home__inner">
          <div className="st-home__hero">
            <div>
              <h1>{__("Projects", "vastcr")}</h1>
              <p>{sprintf(__("Lookbooks, landing pages, sliders and social creatives for %s.", "vastcr"), boot().siteName)}</p>
            </div>
            <button className="st-btn st-btn--primary st-btn--lg" onClick={() => setCreating(true)}>
              <Plus /> {__("New project", "vastcr")}
            </button>
          </div>

          <div className="st-toolbar">
            <label className="st-inline" style={{ position: "relative", width: 280 }}>
              <Search size={14} style={{ position: "absolute", left: 10, color: "var(--st-faint)" }} />
              <input className="st-input" style={{ paddingLeft: 30, height: 34 }} placeholder={__("Search projects", "vastcr")} aria-label={__("Search projects", "vastcr")} value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <select className="st-select" style={{ width: 180, height: 34 }} aria-label={__("Filter by type", "vastcr")} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{__("All types", "vastcr")}</option>
              {PROJECT_TYPES.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {items === null ? (
            <div className="st-grid">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="st-card" style={{ cursor: "default" }}>
                  <div className="st-card__thumb" />
                  <div className="st-card__body">
                    <div style={{ height: 14, width: "60%", background: "var(--st-raised)", borderRadius: 4 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 && !search && !type ? (
            <div className="st-empty">
              <Sparkles size={28} color="#c9bfff" />
              <h2>{__("Create your first project", "vastcr")}</h2>
              <p>{__("Design a lookbook, landing page or campaign on a real canvas, or connect VASTCR Cloud and ask your AI assistant to create one for you.", "vastcr")}</p>
              <button className="st-btn st-btn--primary st-btn--lg" onClick={() => setCreating(true)}>
                <Plus /> {__("New project", "vastcr")}
              </button>
            </div>
          ) : items.length === 0 ? (
            <p style={{ color: "var(--st-muted)" }}>{__("No projects match your filters.", "vastcr")}</p>
          ) : (
            <div className="st-grid">
              {items.map((p) => (
                <ProjectCard key={p.id} project={p} onChanged={load} />
              ))}
            </div>
          )}
        </div>
      </main>
      {creating && (
        <NewWizard
          onClose={() => {
            setCreating(false);
            if (isNew) navigate("/");
          }}
        />
      )}
    </div>
  );
}

function ProjectCard({ project, onChanged }: { project: ProjectSummary; onChanged: () => void }) {
  const [menu, setMenu] = useState(false);
  const notify = useEditor((s) => s.notify);
  const meta = typeMeta(project.type);
  const Icon = meta.icon;
  const modified = useMemo(() => formatDate(project.modified), [project.modified]);
  return (
    <div className="st-card" role="button" tabIndex={0} onClick={() => navigate(`/project/${project.id}`)} onKeyDown={(e) => e.key === "Enter" && navigate(`/project/${project.id}`)} aria-label={sprintf(__("Open %s", "vastcr"), project.title)}>
      <div className="st-card__thumb">
        <Thumb doc={project.preview ?? null} />
      </div>
      <div className="st-card__body">
        <p className="st-card__title">{project.title}</p>
        <div className="st-card__meta">
          <Icon size={13} />
          <span>{meta.name}</span>
          <span>·</span>
          <span>{modified}</span>
          <span style={{ marginLeft: "auto" }}>
            {project.status === "published" ? (
              <span className={`st-badge ${project.hasUnpublished ? "st-badge--warn" : "st-badge--success"}`}>
                <span className="st-dot" />
                {project.hasUnpublished ? __("Changes", "vastcr") : __("Live", "vastcr")}
              </span>
            ) : (
              <span className="st-badge">{__("Draft", "vastcr")}</span>
            )}
          </span>
        </div>
      </div>
      <div className="st-card__menu" onClick={(e) => e.stopPropagation()}>
        <button className="st-btn st-icon-btn" aria-label={__("Project actions", "vastcr")} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal />
        </button>
        {menu && (
          <div style={{ position: "absolute", right: 0, top: 36, width: 200, padding: 6, background: "var(--st-panel-2)", border: "1px solid var(--st-border-strong)", borderRadius: 10, boxShadow: "0 20px 40px -10px rgba(0,0,0,.7)", zIndex: 5 }}>
            <button className="st-btn st-btn--ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => navigate(`/project/${project.id}`)}>
              <FolderOpen /> {__("Open", "vastcr")}
            </button>
            {project.isPage ? (
              project.status === "published" &&
              project.url && (
                <a className="st-btn st-btn--ghost" style={{ width: "100%", justifyContent: "flex-start" }} href={project.url} target="_blank" rel="noreferrer">
                  <ExternalLink /> {__("View page", "vastcr")}
                </a>
              )
            ) : (
              <button
                className="st-btn st-btn--ghost"
                style={{ width: "100%", justifyContent: "flex-start" }}
                onClick={async () => {
                  await navigator.clipboard.writeText(project.shortcode);
                  notify("success", __("Shortcode copied", "vastcr"));
                  setMenu(false);
                }}
              >
                <Copy /> {__("Copy shortcode", "vastcr")}
              </button>
            )}
            {!project.isPage && ["landing", "campaign"].includes(project.type) && (
              <button
                className="st-btn st-btn--ghost"
                style={{ width: "100%", justifyContent: "flex-start" }}
                title={__("Creates a page with its own URL from this project (the original stays)", "vastcr")}
                onClick={async () => {
                  try {
                    const page = await api.convertToPage(project.id);
                    notify("success", __("Page created. Its motion sections stay editable.", "vastcr"));
                    navigate(`/project/${page.id}`);
                  } catch (e) {
                    notify("error", (e as Error).message);
                  }
                }}
              >
                <PanelsTopLeft /> {__("Convert to page", "vastcr")}
              </button>
            )}
            <button
              className="st-btn st-btn--ghost st-btn--danger"
              style={{ width: "100%", justifyContent: "flex-start" }}
              onClick={async () => {
                if (!(await confirmDialog({ title: __("Move to trash?", "vastcr"), text: sprintf(__("“%s” will be moved to the trash.", "vastcr"), project.title), confirmLabel: __("Move to trash", "vastcr"), danger: true }))) return;
                try {
                  await api.trashProject(project.id);
                  notify("success", __("Project moved to trash", "vastcr"));
                  onChanged();
                } catch (e) {
                  notify("error", (e as Error).message);
                }
              }}
            >
              <Trash2 /> {__("Move to trash", "vastcr")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Thumb({ doc }: { doc: VDocument | null }) {
  if (!doc || !doc.scenes[0]) return null;
  if (doc.scenes[0].layout === "flow") return <FlowThumb doc={doc} />;
  const ab = doc.artboards[0];
  // Fit the artboard into the 16:10 thumbnail.
  const ratio = ab.width / ab.height;
  const style = ratio >= 1.6 ? { width: "100%" } : { height: "100%", width: `${ratio * 62.5}%` };
  return (
    <div style={{ ...style, maxHeight: "100%", overflow: "hidden" }}>
      <StageView doc={doc} scene={doc.scenes[0]} artboard={ab} time={null} />
    </div>
  );
}

function FlowThumb({ doc }: { doc: VDocument }) {
  const scope = `vx-th${doc.id.replace(/[^a-z0-9]/gi, "")}`;
  const { css, html } = useMemo(() => ({ css: flowCss(doc, scope), html: renderFlowSection(doc.scenes[0], { doc, scope }) }), [doc, scope]);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: doc.tokens?.color?.background ?? "#fff" }}>
      <div className={`vx-root vx-page ${scope}`} style={{ width: 1280, transform: "scale(0.25)", transformOrigin: "0 0", pointerEvents: "none" }}>
        <style>{css}</style>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}

export function BackToWp() {
  return (
    <a className="st-btn st-btn--primary st-backwp" href={boot().adminUrl}>
      <ArrowLeft /> {__("WordPress admin", "vastcr")}
    </a>
  );
}

export { ExternalLink };
