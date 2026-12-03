import { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { HomeNav } from "./HomeNav";
import { api } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { typeMeta } from "../projectTypes";
import { RECIPES, composeFromRecipe, type TemplateRecipe } from "@vastcr/engine/build";
import type { VDocument } from "@vastcr/engine/core";
import { TemplateGallery } from "./TemplateGallery";

type LocalTemplate = { id: number; name: string; type: string; source: string; description: string | null; scenes: number | null; createdAt: string };
type OfficialTemplate = { slug: string; name: string; description: string | null; type: string; previewUrl: string | null };

export function Templates() {
  const notify = useEditor((s) => s.notify);
  const [items, setItems] = useState<LocalTemplate[] | null>(null);
  const [official, setOfficial] = useState<OfficialTemplate[] | null>(null);
  const cloud = boot().cloud;

  const load = useCallback(() => {
    api.request<LocalTemplate[]>("GET", "templates").then(setItems).catch((e) => notify("error", e.message));
  }, [notify]);
  useEffect(load, [load]);
  useEffect(() => {
    // The official catalog is only fetched once the site is connected to VASTCR Cloud.
    if (!cloud.connected || !cloud.cloudUrl) return;
    fetch(`${cloud.cloudUrl}/api/templates`, { credentials: "omit" })
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((j: { templates: OfficialTemplate[] }) => setOfficial(j.templates))
      .catch(() => setOfficial([]));
  }, [cloud.connected, cloud.cloudUrl]);

  const use = async (t: LocalTemplate) => {
    try {
      const p = await api.request<{ id: number }>("POST", `templates/${t.id}/use`, { title: t.name });
      navigate(`/project/${p.id}`);
    } catch (e) {
      notify("error", (e as Error).message);
    }
  };

  return (
    <div className="st-home">
      <HomeNav active="templates" />
      <main className="st-home__main">
        <div className="st-home__inner">
          <div className="st-home__hero">
            <div>
              <h1>Templates</h1>
              <p>Original designs that fill with your brand, products and images. Hover to play, open to preview on every device.</p>
            </div>
          </div>
          <h2 className="st-section-title" style={{ marginTop: 0 }}>
            VASTCR library
          </h2>
          <Library />
          <h2 className="st-section-title">Your templates</h2>
          {items === null ? (
            <div className="st-spinner" />
          ) : items.length === 0 ? (
            <div className="st-empty" style={{ padding: "40px 30px" }}>
              <LayoutTemplate size={26} color="#c9bfff" />
              <h2>No templates yet</h2>
              <p>Open a project and choose Export → Save as template to reuse its layout, type and motion.</p>
            </div>
          ) : (
            <div className="st-grid">
              {items.map((t) => {
                const Icon = typeMeta(t.type as never).icon;
                return (
                  <div key={t.id} className="st-card" role="button" tabIndex={0} onClick={() => use(t)} onKeyDown={(e) => e.key === "Enter" && use(t)}>
                    <div className="st-card__thumb" style={{ aspectRatio: "16/7" }}>
                      <Icon size={30} color="#c9bfff" />
                    </div>
                    <div className="st-card__body">
                      <p className="st-card__title">{t.name}</p>
                      <div className="st-card__meta">
                        <span>{typeMeta(t.type as never).name}</span>
                        {t.scenes ? <span>· {t.scenes} scenes</span> : null}
                        <span className="st-badge" style={{ marginLeft: "auto" }}>
                          {t.source}
                        </span>
                      </div>
                    </div>
                    <div className="st-card__menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="st-btn st-icon-btn st-btn--danger"
                        aria-label={`Delete template ${t.name}`}
                        onClick={async () => {
                          if (!window.confirm(`Delete the template “${t.name}”? Projects made from it are not affected.`)) return;
                          await api.request("DELETE", `templates/${t.id}`);
                          load();
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <h2 className="st-section-title">Official library</h2>
          {!cloud.connected ? (
            <p className="st-hint">Connect this site to VASTCR Cloud in Settings to browse the free official template library.</p>
          ) : official === null ? (
            <div className="st-spinner" />
          ) : official.length === 0 ? (
            <p className="st-hint">The official library has no templates published yet.</p>
          ) : (
            <div className="st-grid">
              {official.map((t) => (
                <div key={t.slug} className="st-card" style={{ cursor: "default" }}>
                  <div className="st-card__thumb">{t.previewUrl ? <img src={t.previewUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Plus />}</div>
                  <div className="st-card__body">
                    <p className="st-card__title">{t.name}</p>
                    <div className="st-card__meta">{t.description}</div>
                    <p className="st-hint" style={{ marginTop: 6 }}>
                      Ask your AI assistant to “create a project from the {t.name} template”.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** Built-in templates (code recipes), previewed with the bundled placeholder art. */
function Library() {
  const base = `${boot().assetsUrl}templates/`;
  const compose = useMemo(() => {
    const cache = new Map<string, VDocument | null>();
    return (r: TemplateRecipe) => {
      if (!cache.has(r.id)) cache.set(r.id, r.kind === "page" ? null : composeFromRecipe(r, { title: r.name, placeholderBase: base }).doc);
      return cache.get(r.id)!;
    };
  }, [base]);
  return <TemplateGallery recipes={RECIPES.filter((r) => r.kind !== "page")} onUse={(id) => navigate(`/new?template=${id}`)} compose={compose} />;
}
