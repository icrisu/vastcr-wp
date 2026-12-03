import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, FolderOpen, MoreHorizontal, Plus, Search, Sparkles, Trash2, PanelsTopLeft } from "lucide-react";
import type { VDocument } from "@vastcr/engine/core";
import { Onboarding } from "../onboarding/Onboarding";
import { api, type ProjectSummary } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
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
  // First run: a short intro for new users (no projects yet, intro not finished or skipped).
  const [intro, setIntro] = useState(false);
  useEffect(() => {
    if (items && !items.length && !search && !type && !boot().onboarding?.done && !isNew) setIntro(true);
  }, [items, search, type, isNew]);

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
              <h1>Projects</h1>
              <p>Lookbooks, landing pages, sliders and social creatives for {boot().siteName}.</p>
            </div>
            <button className="st-btn st-btn--primary st-btn--lg" onClick={() => setCreating(true)}>
              <Plus /> New project
            </button>
          </div>

          <div className="st-toolbar">
            <label className="st-inline" style={{ position: "relative", width: 280 }}>
              <Search size={14} style={{ position: "absolute", left: 10, color: "var(--st-faint)" }} />
              <input className="st-input" style={{ paddingLeft: 30, height: 34 }} placeholder="Search projects" aria-label="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <select className="st-select" style={{ width: 180, height: 34 }} aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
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
              <h2>Create your first project</h2>
              <p>Design a lookbook, landing page or campaign on a real canvas — or connect VASTCR Cloud and ask your AI assistant to create one for you.</p>
              <button className="st-btn st-btn--primary st-btn--lg" onClick={() => setCreating(true)}>
                <Plus /> New project
              </button>
            </div>
          ) : items.length === 0 ? (
            <p style={{ color: "var(--st-muted)" }}>No projects match your filters.</p>
          ) : (
            <div className="st-grid">
              {items.map((p) => (
                <ProjectCard key={p.id} project={p} onChanged={load} />
              ))}
            </div>
          )}
        </div>
      </main>
      {intro && (
        <Onboarding
          onDone={() => {
            boot().onboarding = { ...boot().onboarding, done: true };
            setIntro(false);
          }}
        />
      )}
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
  const modified = useMemo(() => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(project.modified)), [project.modified]);
  return (
    <div className="st-card" role="button" tabIndex={0} onClick={() => navigate(`/project/${project.id}`)} onKeyDown={(e) => e.key === "Enter" && navigate(`/project/${project.id}`)} aria-label={`Open ${project.title}`}>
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
                {project.hasUnpublished ? "Changes" : "Live"}
              </span>
            ) : (
              <span className="st-badge">Draft</span>
            )}
          </span>
        </div>
      </div>
      <div className="st-card__menu" onClick={(e) => e.stopPropagation()}>
        <button className="st-btn st-icon-btn" aria-label="Project actions" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal />
        </button>
        {menu && (
          <div style={{ position: "absolute", right: 0, top: 36, width: 200, padding: 6, background: "var(--st-panel-2)", border: "1px solid var(--st-border-strong)", borderRadius: 10, boxShadow: "0 20px 40px -10px rgba(0,0,0,.7)", zIndex: 5 }}>
            <button className="st-btn st-btn--ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => navigate(`/project/${project.id}`)}>
              <FolderOpen /> Open
            </button>
            {project.isPage ? (
              project.status === "published" &&
              project.url && (
                <a className="st-btn st-btn--ghost" style={{ width: "100%", justifyContent: "flex-start" }} href={project.url} target="_blank" rel="noreferrer">
                  <ExternalLink /> View page
                </a>
              )
            ) : (
              <button
                className="st-btn st-btn--ghost"
                style={{ width: "100%", justifyContent: "flex-start" }}
                onClick={async () => {
                  await navigator.clipboard.writeText(project.shortcode);
                  notify("success", "Shortcode copied");
                  setMenu(false);
                }}
              >
                <Copy /> Copy shortcode
              </button>
            )}
            {!project.isPage && ["landing", "campaign"].includes(project.type) && (
              <button
                className="st-btn st-btn--ghost"
                style={{ width: "100%", justifyContent: "flex-start" }}
                title="Creates a page with its own URL from this project (the original stays)"
                onClick={async () => {
                  try {
                    const page = await api.convertToPage(project.id);
                    notify("success", "Page created — its motion sections stay editable.");
                    navigate(`/project/${page.id}`);
                  } catch (e) {
                    notify("error", (e as Error).message);
                  }
                }}
              >
                <PanelsTopLeft /> Convert to page
              </button>
            )}
            <button
              className="st-btn st-btn--ghost st-btn--danger"
              style={{ width: "100%", justifyContent: "flex-start" }}
              onClick={async () => {
                if (!window.confirm(`Move “${project.title}” to the trash?`)) return;
                try {
                  await api.trashProject(project.id);
                  notify("success", "Project moved to trash");
                  onChanged();
                } catch (e) {
                  notify("error", (e as Error).message);
                }
              }}
            >
              <Trash2 /> Move to trash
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
    <a className="st-navlink" href={boot().adminUrl}>
      <ArrowLeft /> WordPress admin
    </a>
  );
}

export { ExternalLink };
