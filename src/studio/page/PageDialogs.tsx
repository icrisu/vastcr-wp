import { formatDate, formatDateTime } from "../dates";
import { valueLabel } from "../labels";
import { createInterpolateElement } from "@wordpress/element";
import { __, sprintf } from "@wordpress/i18n";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, ExternalLink, FlaskConical, Pause, Play, Plus, RotateCcw, Trophy, Trash2 } from "lucide-react";
import type { VDocument } from "@vastcr/engine/core";
import { walkDocNodes } from "@vastcr/engine/core";
import { evaluateTest } from "@vastcr/engine/analyze";
import { Dialog } from "../ui/Dialog";
import { Field } from "../ui/fields";
import { api, type Experiment, type ExperimentGoal, type ExperimentStats, type PageSettings } from "../api";
import { useEditor, replaceDocOps } from "../store";
import { confirmDialog } from "../ui/Confirm";
import { boot } from "../bootstrap";
import { navigate } from "../App";
import { nodeLabel } from "./blocks";
import { usePageData } from "./data";

// ───────────────────────── page settings ─────────────────────────

export function PageSettingsDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project)!;
  const notify = useEditor((s) => s.notify);
  const [s, setS] = useState<PageSettings | null>(null);
  const [tab, setTab] = useState<"general" | "seo" | "submissions">("general");
  const [subs, setSubs] = useState<Awaited<ReturnType<typeof api.submissions>> | null>(null);
  // The selector returns the stored map: a new array on every call would re-render forever.
  const productMap = usePageData((p) => p.products);
  const products = [...productMap.values()];
  useEffect(() => {
    api.pageSettings(project.id).then(setS).catch((e) => notify("error", e.message));
  }, [project.id, notify]);
  useEffect(() => {
    if (tab === "submissions" && !subs) api.submissions(project.id).then(setSubs).catch(() => setSubs([]));
  }, [tab, subs, project.id]);
  if (!s) return null;
  const save = async () => {
    try {
      const next = await api.savePageSettings(project.id, { slug: s.slug, layout: s.layout, productId: s.productId, seo: s.seo, frontPage: s.frontPage });
      setS(next);
      useEditor.setState((st) => ({ project: st.project ? { ...st.project, url: next.url, slug: next.slug } : st.project }));
      notify("success", __("Page settings saved.", "vastcr"));
      onClose();
    } catch (e) {
      notify("error", (e as Error).message);
    }
  };
  const exportCsv = () => {
    if (!subs?.length) return;
    const cols = [...new Set(subs.flatMap((x) => Object.keys(x.fields)))];
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [[__("Date", "vastcr"), ...cols].map(esc).join(","), ...subs.map((x) => [x.date, ...cols.map((c) => x.fields[c] ?? "")].map(esc).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${s.slug || "page"}-submissions.csv`;
    a.click();
  };
  const titleLen = (s.seo.title || project.title).length;
  return (
    <Dialog
      title={__("Page settings", "vastcr")}
      onClose={onClose}
      width={640}
      footer={
        <>
          <button className="st-btn" onClick={onClose}>
            {__("Cancel", "vastcr")}
          </button>
          <button className="st-btn st-btn--primary" onClick={save}>
            {__("Save", "vastcr")}
          </button>
        </>
      }
    >
      <div className="st-insp-tabs" role="tablist" style={{ margin: "0 0 14px" }}>
        {(["general", "seo", "submissions"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {k === "seo" ? __("SEO & sharing", "vastcr") : k === "general" ? __("General", "vastcr") : __("Submissions", "vastcr")}
          </button>
        ))}
      </div>
      {tab === "general" && (
        <>
          <Field label={__("Address", "vastcr")}>
            <div className="st-urlfield">
              <span>{boot().siteUrl.replace(/\/$/, "")}/{s.base}/</span>
              <input className="st-input" value={s.slug} placeholder="my-page" onChange={(e) => setS({ ...s, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
            </div>
          </Field>
          {project.status === "published" && s.url && (
            <p className="st-hint" style={{ margin: "-4px 0 14px" }}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.url} <ExternalLink size={11} />
              </a>
            </p>
          )}
          <Field label={__("Layout", "vastcr")}>
            <div className="st-choice">
              <button aria-pressed={s.layout === "canvas"} onClick={() => setS({ ...s, layout: "canvas" })}>
                <b>{__("Full canvas", "vastcr")}</b>
                <small>{__("Only your page, no theme header or footer. Best for landing pages.", "vastcr")}</small>
              </button>
              <button aria-pressed={s.layout === "theme"} onClick={() => setS({ ...s, layout: "theme" })}>
                <b>{__("Inside the theme", "vastcr")}</b>
                <small>{__("Keeps your theme's header, footer and menus around the page.", "vastcr")}</small>
              </button>
            </div>
          </Field>
          {boot().woocommerce && (
            <Field label={__("Page product (live data for bound blocks)", "vastcr")}>
              <select className="st-select" value={s.productId} onChange={(e) => setS({ ...s, productId: Number(e.target.value) })}>
                <option value={0}>{__("None", "vastcr")}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} · {p.price}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {boot().user.canManage && (
            <label className="st-check" style={{ marginTop: 8 }}>
              <input type="checkbox" checked={s.frontPage} onChange={(e) => setS({ ...s, frontPage: e.target.checked })} /> {__("Use as the site's homepage", "vastcr")}
            </label>
          )}
        </>
      )}
      {tab === "seo" && (
        <>
          <Field label={sprintf(__("Title for search engines (%d/60)", "vastcr"), titleLen)}>
            <input className="st-input" value={s.seo.title} placeholder={project.title} onChange={(e) => setS({ ...s, seo: { ...s.seo, title: e.target.value } })} />
          </Field>
          <Field label={sprintf(__("Description (%d/160)", "vastcr"), s.seo.description.length)}>
            <textarea className="st-textarea" rows={3} value={s.seo.description} onChange={(e) => setS({ ...s, seo: { ...s.seo, description: e.target.value } })} />
          </Field>
          <Field label={__("Social image URL", "vastcr")}>
            <input className="st-input" value={s.seo.image} placeholder="https://…" onChange={(e) => setS({ ...s, seo: { ...s.seo, image: e.target.value } })} />
          </Field>
          <div className="st-serp">
            <small>{(s.url || boot().siteUrl).replace(/^https?:\/\//, "")}</small>
            <b>{s.seo.title || project.title}</b>
            <span>{s.seo.description || __("Add a description so search engines show your message, not a random excerpt.", "vastcr")}</span>
          </div>
          <label className="st-check">
            <input type="checkbox" checked={s.seo.noindex} onChange={(e) => setS({ ...s, seo: { ...s.seo, noindex: e.target.checked } })} /> {__("Hide from search engines (noindex, removed from the sitemap)", "vastcr")}
          </label>
          <p className="st-hint" style={{ marginTop: 10 }}>
            {__("Yoast, Rank Math, AIOSEO and SEOPress manage titles and descriptions when active; VASTCR still adds product and FAQ structured data.", "vastcr")}
          </p>
        </>
      )}
      {tab === "submissions" && (
        <>
          {subs === null ? (
            <div className="st-spinner" />
          ) : subs.length ? (
            <>
              <button className="st-btn" onClick={exportCsv} style={{ marginBottom: 10 }}>
                <Download /> {sprintf(__("Export CSV (%d)", "vastcr"), subs.length)}
              </button>
              <div className="st-table">
                {subs.slice(0, 100).map((x) => (
                  <div key={x.id}>
                    <small>{formatDateTime(x.date)}</small>
                    <span>{Object.entries(x.fields).map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="st-hint">{__("No form submissions yet.", "vastcr")}</p>
          )}
        </>
      )}
    </Dialog>
  );
}

// ───────────────────────── snapshots (revisions) ─────────────────────────

export function SnapshotsDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project)!;
  const notify = useEditor((s) => s.notify);
  const [items, setItems] = useState<{ revision: number; source: string; created_at: string }[] | null>(null);
  useEffect(() => {
    api.revisions(project.id).then(setItems).catch((e) => notify("error", e.message));
  }, [project.id, notify]);
  const restore = async (rev: number) => {
    try {
      const { doc } = await api.revision(project.id, rev);
      const s = useEditor.getState();
      if (s.dispatch(replaceDocOps(s.doc!, doc as VDocument), `Restore version ${rev}`)) notify("success", sprintf(__("Restored version %d. Undo brings you back.", "vastcr"), rev));
      onClose();
    } catch (e) {
      notify("error", (e as Error).message);
    }
  };
  return (
    <Dialog title={__("Version history", "vastcr")} onClose={onClose} width={520}>
      <p className="st-hint" style={{ marginBottom: 12 }}>
        {__("Every save is a version (the last 30 are kept). Restoring is undoable.", "vastcr")}
      </p>
      {items === null ? (
        <div className="st-spinner" />
      ) : (
        <div className="st-table">
          {items.map((r) => (
            <div key={r.revision}>
              <span>
                <b>v{r.revision}</b> · {formatDateTime(r.created_at + "Z")} <small>({valueLabel(r.source)})</small>
              </span>
              <button className="st-btn st-btn--ghost" disabled={r.revision === project.revision} onClick={() => restore(r.revision)}>
                <RotateCcw /> {__("Restore", "vastcr")}
              </button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

// ───────────────────────── A/B test ─────────────────────────

const GOAL_TYPES: { type: ExperimentGoal["type"]; label: string; needsWoo?: boolean }[] = [
  { type: "click", label: __("Clicks a button or link", "vastcr") },
  { type: "form", label: __("Submits a form", "vastcr") },
  { type: "add_to_cart", label: __("Adds to cart", "vastcr"), needsWoo: true },
  { type: "purchase", label: __("Completes a purchase", "vastcr"), needsWoo: true },
  { type: "scroll", label: __("Scrolls the page", "vastcr") },
];

export function ExperimentDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project)!;
  const doc = useEditor((s) => s.doc)!;
  const notify = useEditor((s) => s.notify);
  const [data, setData] = useState<{ experiment: Experiment | null; stats: ExperimentStats | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.experiment(project.id).then(setData).catch((e) => notify("error", e.message));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) notify("success", ok);
      await load();
    } catch (e) {
      notify("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const e = data?.experiment ?? null;
  const clickable = useMemo(() => [...walkDocNodes(doc)].filter((h) => ["button", "product-card", "add-to-cart", "form"].includes(h.node.type)), [doc]);

  if (!data) return null;
  if (!e || e.status === "completed") {
    return (
      <Dialog title={__("A/B test", "vastcr")} onClose={onClose} width={560}>
        {e?.status === "completed" && (
          <p className="st-hint" style={{ marginBottom: 12 }}>
            {createInterpolateElement(__("Last test “<name/>” ended. Winner: <winner/>.", "vastcr"), { name: <>{e.name}</>, winner: <b>{e.variants.find((v) => v.id === e.winner)?.name}</b> })}
          </p>
        )}
        <NewExperiment
          busy={busy}
          clickable={clickable.map((h) => ({ id: h.node.id, label: nodeLabel(h.node) }))}
          onCreate={(name, goals) =>
            run(async () => {
              if (e) await api.deleteExperiment(project.id);
              await api.createExperiment(project.id, { name, goals });
            }, __("A/B test created with a copy of this page as variant B.", "vastcr"))
          }
        />
      </Dialog>
    );
  }

  const totals = data.stats?.totals ?? {};
  const primary = e.goals.find((g) => g.id === e.primaryGoal) ?? e.goals[0];
  const verdict = evaluateTest(e.variants.map((v) => ({ id: v.id, visitors: totals[v.id]?.visitor ?? 0, conversions: totals[v.id]?.[`goal:${primary.id}`] ?? 0 })));
  const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 2 : 1)}%`;
  return (
    <Dialog
      title={sprintf(__("A/B test · %s", "vastcr"), e.name)}
      onClose={onClose}
      width={720}
      footer={
        <>
          {e.status === "draft" && (
            <button className="st-btn st-btn--danger" disabled={busy} onClick={async () => (await confirmDialog({ title: __("Delete this A/B test?", "vastcr"), text: __("The test and its variants will be deleted.", "vastcr"), confirmLabel: __("Delete test", "vastcr"), danger: true })) && run(() => api.deleteExperiment(project.id), __("Test deleted.", "vastcr"))}>
              <Trash2 /> {__("Delete", "vastcr")}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {e.status === "running" ? (
            <button className="st-btn" disabled={busy} onClick={() => run(() => api.experimentAction(project.id, "pause"), __("Paused. Everyone sees the original.", "vastcr"))}>
              <Pause /> {__("Pause", "vastcr")}
            </button>
          ) : (
            <button className="st-btn st-btn--primary" disabled={busy || e.variants.length < 2} onClick={() => run(() => api.experimentAction(project.id, "start"), __("Test is live. Visitors are split between variants.", "vastcr"))}>
              <Play /> {e.status === "paused" ? __("Resume", "vastcr") : __("Publish & start", "vastcr")}
            </button>
          )}
        </>
      }
    >
      <div className="st-abstatus" data-status={e.status}>
        <FlaskConical size={14} /> {e.status === "running" ? sprintf(__("Running since %s", "vastcr"), formatDate(e.startedAt!)) : e.status === "paused" ? __("Paused", "vastcr") : __("Draft: edit the variants, then start", "vastcr")}
        <span style={{ marginLeft: "auto" }}>
          {__("Primary goal:", "vastcr")}{" "}
          <select className="st-select" style={{ width: "auto", height: 24 }} value={e.primaryGoal} onChange={(ev) => run(() => api.updateExperiment(project.id, { primaryGoal: ev.target.value }))}>
            {e.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </span>
      </div>
      <div className="st-abgrid">
        <div className="st-abrow st-abrow--head">
          <span>{__("Variant", "vastcr")}</span>
          <span>{__("Traffic", "vastcr")}</span>
          <span>{__("Visitors", "vastcr")}</span>
          <span>{__("Conversions", "vastcr")}</span>
          <span>{__("Rate", "vastcr")}</span>
          <span>{__("Chance to beat original", "vastcr")}</span>
          <span />
        </div>
        {e.variants.map((v, i) => {
          const r = verdict.variants[i];
          const p = r.probBeatControl;
          return (
            <div key={v.id} className="st-abrow" data-leader={verdict.leader === v.id}>
              <span>
                <b>{v.id.toUpperCase()}</b> {v.name}
              </span>
              <span>
                {e.status === "draft" ? (
                  <input className="st-input" style={{ width: 56 }} type="number" min={0} max={100} defaultValue={v.weight} onBlur={(ev) => run(() => api.updateExperiment(project.id, { weights: { [v.id]: Number(ev.target.value) } }))} />
                ) : (
                  `${v.weight}%`
                )}
              </span>
              <span>{r.visitors}</span>
              <span>{r.conversions}</span>
              <span>
                {pct(r.rate)}
                {r.uplift !== null && <small data-up={r.uplift >= 0}> {r.uplift >= 0 ? "+" : ""}{pct(r.uplift)}</small>}
              </span>
              <span>{p === null ? __("n/a", "vastcr") : <span className="st-meter"><i style={{ width: pct(p) }} />{pct(p)}</span>}</span>
              <span className="st-abrow__actions">
                {v.docId ? (
                  <button className="st-btn st-btn--ghost" title={__("Edit this variant", "vastcr")} onClick={() => (onClose(), navigate(`/project/${v.docId}`))}>
                    {__("Edit", "vastcr")}
                  </button>
                ) : (
                  <small>{__("this page", "vastcr")}</small>
                )}
                {e.status !== "draft" && (
                  <button className="st-btn st-btn--ghost" title={__("End the test and keep this version", "vastcr")} disabled={busy} onClick={async () => (await confirmDialog({ title: __("End the test?", "vastcr"), text: sprintf(__("“%s” becomes the page for everyone and the test ends.", "vastcr"), v.name), confirmLabel: __("Use this version", "vastcr") })) && run(() => api.declareWinner(project.id, v.id), __("Winner applied and published.", "vastcr"))}>
                    <Trophy />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {e.status === "draft" && e.variants.length < 4 && (
        <button className="st-btn st-btn--ghost" disabled={busy} onClick={() => run(() => api.addVariant(project.id, "a"), __("Variant added.", "vastcr"))}>
          <Plus /> {__("Add variant", "vastcr")}
        </button>
      )}
      <div className="st-abverdict">
        {!verdict.enoughData
          ? __("Collecting data. Results become reliable after at least 100 visitors per variant and 10 conversions.", "vastcr")
          : verdict.decisive && verdict.leader
            ? sprintf(__("%s is the clear winner (≥ 95%% probability). You can end the test with the trophy button.", "vastcr"), e.variants.find((v) => v.id === verdict.leader)?.name ?? "")
            : __("No clear winner yet. Keep the test running.", "vastcr")}
      </div>
      <p className="st-hint">
        {sprintf(__("Goals: %s.", "vastcr"), e.goals.map((g) => g.label).join(" · "))} {__("Visitors keep their variant (first-party cookie, no personal data); search engines and bots always see the original. Page caching is bypassed while the test runs.", "vastcr")}
      </p>
    </Dialog>
  );
}

function NewExperiment({ onCreate, busy, clickable }: { onCreate: (name: string, goals: Partial<ExperimentGoal>[]) => void; busy: boolean; clickable: { id: string; label: string }[] }) {
  const [name, setName] = useState<string>(__("Headline test", "vastcr"));
  const [goals, setGoals] = useState<Partial<ExperimentGoal>[]>([{ type: "click", label: __("Clicks a button or link", "vastcr") }]);
  const woo = boot().woocommerce;
  return (
    <>
      <p className="st-hint" style={{ marginBottom: 14 }}>
        {__("Test two to four versions of this page. VASTCR splits visitors, keeps each one on the same version and tells you which converts better.", "vastcr")}
      </p>
      <Field label={__("Test name", "vastcr")}>
        <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <span className="st-label">{__("Goals (the first is the primary goal)", "vastcr")}</span>
      {goals.map((g, i) => (
        <div key={i} className="st-row" style={{ gridTemplateColumns: "1fr 1fr 26px" }}>
          <select className="st-select" value={g.type} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { type: e.target.value as ExperimentGoal["type"], label: GOAL_TYPES.find((t) => t.type === e.target.value)!.label } : x)))}>
            {GOAL_TYPES.filter((t) => !t.needsWoo || woo).map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
          {g.type === "click" || g.type === "form" ? (
            <select className="st-select" value={g.nodeId ?? ""} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, nodeId: e.target.value || undefined, label: e.target.value ? `${GOAL_TYPES.find((t) => t.type === x.type)!.label}: ${clickable.find((c) => c.id === e.target.value)?.label}` : GOAL_TYPES.find((t) => t.type === x.type)!.label } : x)))}>
              <option value="">{__("Any on the page", "vastcr")}</option>
              {clickable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : g.type === "scroll" ? (
            <select className="st-select" value={g.depth ?? 75} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, depth: Number(e.target.value), label: sprintf(__("Scrolls %d%% of the page", "vastcr"), Number(e.target.value)) } : x)))}>
              {[25, 50, 75, 100].map((d) => (
                <option key={d} value={d}>
                  {sprintf(__("%d%% of the page", "vastcr"), d)}
                </option>
              ))}
            </select>
          ) : (
            <span />
          )}
          <button className="st-btn st-btn--ghost st-icon-btn--sm" disabled={goals.length < 2} onClick={() => setGoals(goals.filter((_, j) => j !== i))} aria-label={__("Remove goal", "vastcr")}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button className="st-btn st-btn--ghost" disabled={goals.length >= 8} onClick={() => setGoals([...goals, { type: woo ? "purchase" : "form", label: woo ? __("Completes a purchase", "vastcr") : __("Submits a form", "vastcr") }])}>
        <Plus /> {__("Add goal", "vastcr")}
      </button>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <button className="st-btn st-btn--primary" disabled={busy || !name.trim()} onClick={() => onCreate(name.trim(), goals)}>
          <Copy /> {__("Create test", "vastcr")}
        </button>
      </div>
    </>
  );
}
