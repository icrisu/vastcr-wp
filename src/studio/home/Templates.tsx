import { valueLabel } from "../labels";
import { __, _n, sprintf } from "@wordpress/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { HomeNav } from "./HomeNav";
import { api } from "../api";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { useEditor } from "../store";
import { confirmDialog } from "../ui/Confirm";
import { typeMeta } from "../projectTypes";
import { RECIPES, composeFromRecipe, type TemplateRecipe } from "@vastcr/engine/build";
import type { VDocument } from "@vastcr/engine/core";
import { TemplateGallery, FORMAT_LABEL } from "./TemplateGallery";

type LocalTemplate = { id: number; name: string; type: string; source: string; description: string | null; scenes: number | null; createdAt: string };
type OfficialTemplate = { slug: string; name: string; description: string | null; type: string; previewUrl: string | null };

/**
 * One filter key for all three sections: library recipes carry a format, saved and
 * official templates carry a project type. Both map onto the same kinds.
 */
const KIND_OF: Record<string, string> = { carousel: "slider", onepage: "page", landing: "page", campaign: "page", product_ad: "ad" };
const kindOf = (v: string) => KIND_OF[v] ?? v;
const kindLabel = (k: string) => FORMAT_LABEL[k] ?? typeMeta(k as never)?.name ?? k;
const LIBRARY = RECIPES.filter((r) => r.kind !== "page");

/** Kind from "#/templates?type=<kind>", so a reload keeps the filter. */
function kindFromHash(): string | null {
  return /[?&]type=([a-z_]+)/.exec(window.location.hash)?.[1] ?? null;
}

export function Templates() {
  const notify = useEditor((s) => s.notify);
  const [items, setItems] = useState<LocalTemplate[] | null>(null);
  const [official, setOfficial] = useState<OfficialTemplate[] | null>(null);
  const cloud = boot().cloud;
  const [kind, setKindState] = useState<string | null>(kindFromHash);
  const setKind = (k: string | null) => {
    setKindState(k);
    window.history.replaceState(null, "", `#/templates${k ? `?type=${k}` : ""}`);
  };
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    const add = (v: string) => c.set(kindOf(v), (c.get(kindOf(v)) ?? 0) + 1);
    LIBRARY.forEach((r) => add(r.format));
    items?.forEach((t) => add(t.type));
    official?.forEach((t) => add(t.type));
    return [...c].sort((a, b) => b[1] - a[1]);
  }, [items, official]);
  const total = counts.reduce((n, [, v]) => n + v, 0);
  const mine = items?.filter((t) => !kind || kindOf(t.type) === kind) ?? null;
  const theirs = official?.filter((t) => !kind || kindOf(t.type) === kind) ?? null;
  const none = kind ? __("No templates of this type here yet.", "vastcr") : "";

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
              <h1>{__("Templates", "vastcr")}</h1>
              <p>{__("Original designs that fill with your brand, products and images. Hover to play, open to preview on every device.", "vastcr")}</p>
            </div>
          </div>
          <div className="st-kinds" role="group" aria-label={__("Filter templates by type", "vastcr")}>
            <button type="button" aria-pressed={!kind} onClick={() => setKind(null)}>
              {__("All", "vastcr")} <small>{total}</small>
            </button>
            {counts.map(([k, n]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
                {kindLabel(k)} <small>{n}</small>
              </button>
            ))}
          </div>
          <h2 className="st-section-title" style={{ marginTop: 0 }}>
            {__("VASTCR library", "vastcr")}
          </h2>
          <Library kind={kind} empty={none} />
          <h2 className="st-section-title">{__("Your templates", "vastcr")}</h2>
          {items === null ? (
            <div className="st-spinner" />
          ) : items.length > 0 && mine!.length === 0 ? (
            <p className="st-hint">{none}</p>
          ) : items.length === 0 ? (
            <div className="st-empty" style={{ padding: "40px 30px" }}>
              <LayoutTemplate size={26} color="#c9bfff" />
              <h2>{__("No templates yet", "vastcr")}</h2>
              <p>{__("Open a project and choose Export → Save as template to reuse its layout, type and motion.", "vastcr")}</p>
            </div>
          ) : (
            <div className="st-grid">
              {mine!.map((t) => {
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
                        {t.scenes ? <span>· {sprintf(_n("%d scene", "%d scenes", t.scenes, "vastcr"), t.scenes)}</span> : null}
                        <span className="st-badge" style={{ marginLeft: "auto" }}>
                          {valueLabel(t.source)}
                        </span>
                      </div>
                    </div>
                    <div className="st-card__menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="st-btn st-icon-btn st-btn--danger"
                        aria-label={sprintf(__("Delete template %s", "vastcr"), t.name)}
                        onClick={async () => {
                          if (!(await confirmDialog({ title: __("Delete this template?", "vastcr"), text: sprintf(__("“%s” will be deleted. Projects made from it are not affected.", "vastcr"), t.name), confirmLabel: __("Delete template", "vastcr"), danger: true }))) return;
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
          <h2 className="st-section-title">{__("Official library", "vastcr")}</h2>
          {!cloud.connected ? (
            <p className="st-hint">{__("Connect this site to VASTCR Cloud in Settings to browse the free official template library.", "vastcr")}</p>
          ) : official === null ? (
            <div className="st-spinner" />
          ) : official.length === 0 ? (
            <p className="st-hint">{__("The official library has no templates published yet.", "vastcr")}</p>
          ) : theirs!.length === 0 ? (
            <p className="st-hint">{none}</p>
          ) : (
            <div className="st-grid">
              {theirs!.map((t) => (
                <div key={t.slug} className="st-card" style={{ cursor: "default" }}>
                  <div className="st-card__thumb">{t.previewUrl ? <img src={t.previewUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Plus />}</div>
                  <div className="st-card__body">
                    <p className="st-card__title">{t.name}</p>
                    <div className="st-card__meta">
                      <span>{kindLabel(kindOf(t.type))}</span>
                      {t.description ? <span>· {t.description}</span> : null}
                    </div>
                    <p className="st-hint" style={{ marginTop: 6 }}>
                      {sprintf(__("Ask your AI assistant to “create a project from the %s template”.", "vastcr"), t.name)}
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
function Library({ kind, empty }: { kind: string | null; empty: string }) {
  const base = `${boot().assetsUrl}templates/`;
  const compose = useMemo(() => {
    const cache = new Map<string, VDocument | null>();
    return (r: TemplateRecipe) => {
      if (!cache.has(r.id)) cache.set(r.id, r.kind === "page" ? null : composeFromRecipe(r, { title: r.name, placeholderBase: base }).doc);
      return cache.get(r.id)!;
    };
  }, [base]);
  const recipes = useMemo(() => (kind ? LIBRARY.filter((r) => kindOf(r.format) === kind) : LIBRARY), [kind]);
  if (recipes.length === 0) return <p className="st-hint">{empty}</p>;
  return <TemplateGallery recipes={recipes} facets={["industry", "effect"]} onUse={(id) => navigate(`/new?template=${id}`)} compose={compose} />;
}
