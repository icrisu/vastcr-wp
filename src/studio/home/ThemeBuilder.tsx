import { typeMeta } from "../projectTypes";
import { __, _n, sprintf } from "@wordpress/i18n";
import { useEffect, useState } from "react";
import { Download, Paintbrush, RotateCcw, ShieldCheck, Wand2 } from "lucide-react";
import { HomeNav } from "./HomeNav";
import { api, type ProjectSummary } from "../api";
import { boot } from "../bootstrap";
import { useEditor } from "../store";

type Status = { blockTheme: boolean; name: string; stylesheet: string; canInstall: boolean; backup: boolean };

/**
 * Theme builder: turns your design tokens and VASTCR header/footer sections into a
 * WordPress block theme: files are style.css, theme.json and HTML templates only (no
 * PHP), downloaded as a zip or applied to the active block theme in the database.
 */
export function ThemeBuilder() {
  const notify = useEditor((s) => s.notify);
  const [status, setStatus] = useState<Status | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState<string>(sprintf(__("%s by VASTCR", "vastcr"), boot().siteName));
  const [headerId, setHeaderId] = useState(0);
  const [footerId, setFooterId] = useState(0);
  const [tokensFrom, setTokensFrom] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.request<Status>("GET", "theme").then(setStatus).catch((e) => notify("error", e.message));
    api.listProjects().then((r) => setProjects(r.items)).catch(() => undefined);
  }, [notify]);
  const pages = projects.filter((p) => p.isPage);
  const body = { name, headerId, footerId, tokensFrom };

  const download = async () => {
    setBusy(true);
    try {
      const r = await api.request<{ filename: string; base64: string; files: string[] }>("POST", "theme/zip", body);
      const bin = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bin], { type: "application/zip" }));
      a.download = r.filename;
      a.click();
      notify("success", sprintf(_n("%1$s: %2$d file, no PHP. Upload it in Appearance → Themes → Add New.", "%1$s: %2$d files, no PHP. Upload it in Appearance → Themes → Add New.", r.files.length, "vastcr"), r.filename, r.files.length));
    } catch (e) {
      notify("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = async (path: "theme/install" | "theme/revert", ok: string) => {
    setBusy(true);
    try {
      setStatus(await api.request<Status>("POST", path, body));
      notify("success", ok);
    } catch (e) {
      notify("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const select = (value: number, set: (v: number) => void, label: string, none: string) => (
    <div>
      <label className="st-label">{label}</label>
      <select className="st-select" value={value} onChange={(e) => set(Number(e.target.value))}>
        <option value={0}>{none}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} ({typeMeta(p.type).name})
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="st-home">
      <HomeNav active="theme" />
      <main className="st-home__main">
        <div className="st-home__inner" style={{ maxWidth: 880 }}>
          <div className="st-home__hero">
            <div>
              <h1>{__("Theme", "vastcr")}</h1>
              <p>{__("Use your VASTCR design everywhere on the site, as a real WordPress block theme.", "vastcr")}</p>
            </div>
          </div>
          <section className="st-panel-card">
            <div className="st-row">
              <div>
                <label className="st-label">{__("Theme name", "vastcr")}</label>
                <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="st-label">{__("Design tokens from", "vastcr")}</label>
                <select className="st-select" value={tokensFrom} onChange={(e) => setTokensFrom(Number(e.target.value))}>
                  <option value={0}>{__("Site brand", "vastcr")}</option>
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {sprintf(__("Page: %s", "vastcr"), p.title)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="st-row">
              {select(headerId, setHeaderId, __("Header", "vastcr"), __("Site title + menu", "vastcr"))}
              {select(footerId, setFooterId, __("Footer", "vastcr"), __("Site title + ©", "vastcr"))}
            </div>
            <p className="st-hint" style={{ margin: "4px 0 16px" }}>
              <ShieldCheck size={12} /> {__("The theme contains only style.css, theme.json, HTML templates and the fonts you use. Never PHP. Header and footer sections stay editable in VASTCR and update everywhere when you republish them.", "vastcr")}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="st-btn st-btn--primary st-btn--lg" disabled={busy} onClick={download}>
                <Download /> {__("Download block theme", "vastcr")}
              </button>
              <button
                className="st-btn st-btn--lg"
                disabled={busy || !status?.blockTheme || !status.canInstall}
                title={status?.blockTheme ? __("Applies colours, fonts, sizes and header/footer to the active theme", "vastcr") : __("The active theme is not a block theme", "vastcr")}
                onClick={() => act("theme/install", sprintf(__("Applied to %s. You can fine-tune it in Appearance → Editor.", "vastcr"), status?.name ?? ""))}
              >
                <Paintbrush /> {status?.name ? sprintf(__("Apply to %s", "vastcr"), status.name) : __("Apply to active theme", "vastcr")}
              </button>
              {status?.backup && (
                <button className="st-btn st-btn--ghost st-btn--lg" disabled={busy} onClick={() => act("theme/revert", __("Restored the theme's previous styles and parts.", "vastcr"))}>
                  <RotateCcw /> {__("Undo apply", "vastcr")}
                </button>
              )}
            </div>
            {status && !status.blockTheme && (
              <p className="st-hint" style={{ marginTop: 12 }}>
                <Wand2 size={12} /> {sprintf(__("“%s” is a classic theme, so it can't take styles from the database. Download the block theme and activate it, or keep using VASTCR pages in “Full canvas” layout.", "vastcr"), status.name)}
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
