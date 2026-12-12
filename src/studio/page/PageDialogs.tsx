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
  const products = usePageData((p) => [...p.products.values()]);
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
      notify("success", "Page settings saved.");
      onClose();
    } catch (e) {
      notify("error", (e as Error).message);
    }
  };
  const exportCsv = () => {
    if (!subs?.length) return;
    const cols = [...new Set(subs.flatMap((x) => Object.keys(x.fields)))];
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [["Date", ...cols].map(esc).join(","), ...subs.map((x) => [x.date, ...cols.map((c) => x.fields[c] ?? "")].map(esc).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${s.slug || "page"}-submissions.csv`;
    a.click();
  };
  const titleLen = (s.seo.title || project.title).length;
  return (
    <Dialog
      title="Page settings"
      onClose={onClose}
      width={640}
      footer={
        <>
          <button className="st-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="st-btn st-btn--primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="st-insp-tabs" role="tablist" style={{ margin: "0 0 14px" }}>
        {(["general", "seo", "submissions"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {k === "seo" ? "SEO & sharing" : k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      {tab === "general" && (
        <>
          <Field label="Address">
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
          <Field label="Layout">
            <div className="st-choice">
              <button aria-pressed={s.layout === "canvas"} onClick={() => setS({ ...s, layout: "canvas" })}>
                <b>Full canvas</b>
                <small>Only your page, no theme header or footer. Best for landing pages.</small>
              </button>
              <button aria-pressed={s.layout === "theme"} onClick={() => setS({ ...s, layout: "theme" })}>
                <b>Inside the theme</b>
                <small>Keeps your theme's header, footer and menus around the page.</small>
              </button>
            </div>
          </Field>
          {boot().woocommerce && (
            <Field label="Page product (live data for bound blocks)">
              <select className="st-select" value={s.productId} onChange={(e) => setS({ ...s, productId: Number(e.target.value) })}>
                <option value={0}>None</option>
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
              <input type="checkbox" checked={s.frontPage} onChange={(e) => setS({ ...s, frontPage: e.target.checked })} /> Use as the site's homepage
            </label>
          )}
        </>
      )}
      {tab === "seo" && (
        <>
          <Field label={`Title for search engines (${titleLen}/60)`}>
            <input className="st-input" value={s.seo.title} placeholder={project.title} onChange={(e) => setS({ ...s, seo: { ...s.seo, title: e.target.value } })} />
          </Field>
          <Field label={`Description (${s.seo.description.length}/160)`}>
            <textarea className="st-textarea" rows={3} value={s.seo.description} onChange={(e) => setS({ ...s, seo: { ...s.seo, description: e.target.value } })} />
          </Field>
          <Field label="Social image URL">
            <input className="st-input" value={s.seo.image} placeholder="https://…" onChange={(e) => setS({ ...s, seo: { ...s.seo, image: e.target.value } })} />
          </Field>
          <div className="st-serp">
            <small>{(s.url || boot().siteUrl).replace(/^https?:\/\//, "")}</small>
            <b>{s.seo.title || project.title}</b>
            <span>{s.seo.description || "Add a description so search engines show your message, not a random excerpt."}</span>
          </div>
          <label className="st-check">
            <input type="checkbox" checked={s.seo.noindex} onChange={(e) => setS({ ...s, seo: { ...s.seo, noindex: e.target.checked } })} /> Hide from search engines (noindex, removed from the sitemap)
          </label>
          <p className="st-hint" style={{ marginTop: 10 }}>
            Yoast, Rank Math, AIOSEO and SEOPress manage titles and descriptions when active; VASTCR still adds product and FAQ structured data.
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
                <Download /> Export CSV ({subs.length})
              </button>
              <div className="st-table">
                {subs.slice(0, 100).map((x) => (
                  <div key={x.id}>
                    <small>{new Date(x.date).toLocaleString()}</small>
                    <span>{Object.entries(x.fields).map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="st-hint">No form submissions yet.</p>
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
      if (s.dispatch(replaceDocOps(s.doc!, doc as VDocument), `Restore version ${rev}`)) notify("success", `Restored version ${rev}. Undo brings you back.`);
      onClose();
    } catch (e) {
      notify("error", (e as Error).message);
    }
  };
  return (
    <Dialog title="Version history" onClose={onClose} width={520}>
      <p className="st-hint" style={{ marginBottom: 12 }}>
        Every save is a version (the last 30 are kept). Restoring is undoable.
      </p>
      {items === null ? (
        <div className="st-spinner" />
      ) : (
        <div className="st-table">
          {items.map((r) => (
            <div key={r.revision}>
              <span>
                <b>v{r.revision}</b> · {new Date(r.created_at + "Z").toLocaleString()} <small>({r.source})</small>
              </span>
              <button className="st-btn st-btn--ghost" disabled={r.revision === project.revision} onClick={() => restore(r.revision)}>
                <RotateCcw /> Restore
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
  { type: "click", label: "Clicks a button or link" },
  { type: "form", label: "Submits a form" },
  { type: "add_to_cart", label: "Adds to cart", needsWoo: true },
  { type: "purchase", label: "Completes a purchase", needsWoo: true },
  { type: "scroll", label: "Scrolls the page" },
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
      <Dialog title="A/B test" onClose={onClose} width={560}>
        {e?.status === "completed" && (
          <p className="st-hint" style={{ marginBottom: 12 }}>
            Last test “{e.name}” ended. Winner: <b>{e.variants.find((v) => v.id === e.winner)?.name}</b>.
          </p>
        )}
        <NewExperiment
          busy={busy}
          clickable={clickable.map((h) => ({ id: h.node.id, label: nodeLabel(h.node) }))}
          onCreate={(name, goals) =>
            run(async () => {
              if (e) await api.deleteExperiment(project.id);
              await api.createExperiment(project.id, { name, goals });
            }, "A/B test created with a copy of this page as variant B.")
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
      title={`A/B test · ${e.name}`}
      onClose={onClose}
      width={720}
      footer={
        <>
          {e.status === "draft" && (
            <button className="st-btn st-btn--danger" disabled={busy} onClick={async () => (await confirmDialog({ title: "Delete this A/B test?", text: "The test and its variants will be deleted.", confirmLabel: "Delete test", danger: true })) && run(() => api.deleteExperiment(project.id), "Test deleted.")}>
              <Trash2 /> Delete
            </button>
          )}
          <span style={{ flex: 1 }} />
          {e.status === "running" ? (
            <button className="st-btn" disabled={busy} onClick={() => run(() => api.experimentAction(project.id, "pause"), "Paused. Everyone sees the original.")}>
              <Pause /> Pause
            </button>
          ) : (
            <button className="st-btn st-btn--primary" disabled={busy || e.variants.length < 2} onClick={() => run(() => api.experimentAction(project.id, "start"), "Test is live. Visitors are split between variants.")}>
              <Play /> {e.status === "paused" ? "Resume" : "Publish & start"}
            </button>
          )}
        </>
      }
    >
      <div className="st-abstatus" data-status={e.status}>
        <FlaskConical size={14} /> {e.status === "running" ? `Running since ${new Date(e.startedAt!).toLocaleDateString()}` : e.status === "paused" ? "Paused" : "Draft: edit the variants, then start"}
        <span style={{ marginLeft: "auto" }}>
          Primary goal:{" "}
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
          <span>Variant</span>
          <span>Traffic</span>
          <span>Visitors</span>
          <span>Conversions</span>
          <span>Rate</span>
          <span>Chance to beat original</span>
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
              <span>{p === null ? "n/a" : <span className="st-meter"><i style={{ width: pct(p) }} />{pct(p)}</span>}</span>
              <span className="st-abrow__actions">
                {v.docId ? (
                  <button className="st-btn st-btn--ghost" title="Edit this variant" onClick={() => (onClose(), navigate(`/project/${v.docId}`))}>
                    Edit
                  </button>
                ) : (
                  <small>this page</small>
                )}
                {e.status !== "draft" && (
                  <button className="st-btn st-btn--ghost" title="End the test and keep this version" disabled={busy} onClick={async () => (await confirmDialog({ title: "End the test?", text: `“${v.name}” becomes the page for everyone and the test ends.`, confirmLabel: "Use this version" })) && run(() => api.declareWinner(project.id, v.id), "Winner applied and published.")}>
                    <Trophy />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {e.status === "draft" && e.variants.length < 4 && (
        <button className="st-btn st-btn--ghost" disabled={busy} onClick={() => run(() => api.addVariant(project.id, "a"), "Variant added.")}>
          <Plus /> Add variant
        </button>
      )}
      <div className="st-abverdict">
        {!verdict.enoughData
          ? "Collecting data. Results become reliable after at least 100 visitors per variant and 10 conversions."
          : verdict.decisive && verdict.leader
            ? `${e.variants.find((v) => v.id === verdict.leader)?.name} is the clear winner (≥ 95% probability). You can end the test with the trophy button.`
            : "No clear winner yet. Keep the test running."}
      </div>
      <p className="st-hint">
        Goals: {e.goals.map((g) => g.label).join(" · ")}. Visitors keep their variant (first-party cookie, no personal data); search engines and bots always see the original. Page caching is bypassed while the test runs.
      </p>
    </Dialog>
  );
}

function NewExperiment({ onCreate, busy, clickable }: { onCreate: (name: string, goals: Partial<ExperimentGoal>[]) => void; busy: boolean; clickable: { id: string; label: string }[] }) {
  const [name, setName] = useState("Headline test");
  const [goals, setGoals] = useState<Partial<ExperimentGoal>[]>([{ type: "click", label: "Clicks a button or link" }]);
  const woo = boot().woocommerce;
  return (
    <>
      <p className="st-hint" style={{ marginBottom: 14 }}>
        Test two to four versions of this page. VASTCR splits visitors, keeps each one on the same version and tells you which converts better.
      </p>
      <Field label="Test name">
        <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <span className="st-label">Goals (the first is the primary goal)</span>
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
              <option value="">Any on the page</option>
              {clickable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : g.type === "scroll" ? (
            <select className="st-select" value={g.depth ?? 75} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, depth: Number(e.target.value), label: `Scrolls ${e.target.value}% of the page` } : x)))}>
              {[25, 50, 75, 100].map((d) => (
                <option key={d} value={d}>
                  {d}% of the page
                </option>
              ))}
            </select>
          ) : (
            <span />
          )}
          <button className="st-btn st-btn--ghost st-icon-btn--sm" disabled={goals.length < 2} onClick={() => setGoals(goals.filter((_, j) => j !== i))} aria-label="Remove goal">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button className="st-btn st-btn--ghost" disabled={goals.length >= 8} onClick={() => setGoals([...goals, { type: woo ? "purchase" : "form", label: woo ? "Completes a purchase" : "Submits a form" }])}>
        <Plus /> Add goal
      </button>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <button className="st-btn st-btn--primary" disabled={busy || !name.trim()} onClick={() => onCreate(name.trim(), goals)}>
          <Copy /> Create test
        </button>
      </div>
    </>
  );
}
