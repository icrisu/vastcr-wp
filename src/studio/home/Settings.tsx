import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Cloud, Link2Off, ShieldCheck } from "lucide-react";
import { HomeNav } from "./HomeNav";
import { api, ApiError } from "../api";
import { boot } from "../bootstrap";
import { useEditor } from "../store";
import { confirmDialog } from "../ui/Confirm";

type Status = { connected: boolean; account?: string | null; connectedAt?: string | null; actsAs?: string | null; cloudUrl?: string };

export function Settings({ route }: { route: string }) {
  const notify = useEditor((s) => s.notify);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteOnUninstall, setDeleteOnUninstall] = useState<boolean | null>(null);
  const [general, setGeneral] = useState<{ pageBase: string; formWebhook: string } | null>(null);
  const completing = useRef(false);

  useEffect(() => {
    const q = new URLSearchParams(route.split("?")[1] ?? "");
    const code = q.get("vastcr_code");
    const state = q.get("state");
    if (code && state && !completing.current) {
      completing.current = true;
      setBusy(true);
      api
        .request<Status>("POST", "connection/complete", { code, state })
        .then((s) => {
          setStatus(s);
          notify("success", "Connected to VASTCR Cloud");
        })
        .catch((e: ApiError) => notify("error", e.message))
        .finally(() => {
          setBusy(false);
          window.location.hash = "/settings";
        });
      return;
    }
    if (q.get("vastcr_cancelled")) notify("info", "Connection cancelled");
    api.connection().then((s) => setStatus(s as Status)).catch((e) => notify("error", e.message));
    api
      .request<{ deleteOnUninstall: boolean; pageBase: string; formWebhook: string }>("GET", "settings")
      .then((r) => {
        setDeleteOnUninstall(r.deleteOnUninstall);
        setGeneral({ pageBase: r.pageBase, formWebhook: r.formWebhook });
      })
      .catch(() => {});
  }, [route, notify]);

  const connect = async () => {
    setBusy(true);
    try {
      const r = await api.startConnection();
      window.location.assign(r.authorizeUrl);
    } catch (e) {
      notify("error", (e as Error).message);
      setBusy(false);
    }
  };
  const disconnect = async () => {
    if (!(await confirmDialog({ title: "Disconnect from VASTCR Cloud?", text: "AI assistants will no longer be able to work on this site. Your projects stay here.", confirmLabel: "Disconnect", danger: true }))) return;
    setBusy(true);
    try {
      await api.disconnect();
      setStatus({ connected: false, cloudUrl: status?.cloudUrl });
      notify("success", "Disconnected");
    } catch (e) {
      notify("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="st-home">
      <HomeNav active="settings" />
      <main className="st-home__main">
        <div className="st-home__inner" style={{ maxWidth: 860 }}>
          <div className="st-home__hero">
            <div>
              <h1>Settings</h1>
              <p>Connect {boot().siteName} to VASTCR Cloud to create with Claude, ChatGPT and other AI assistants.</p>
            </div>
          </div>

          <section className="st-panel-card">
            <div className="st-inline" style={{ justifyContent: "space-between", marginBottom: 14 }}>
              <div className="st-inline">
                <span className="st-type__icon">
                  <Cloud />
                </span>
                <div>
                  <div style={{ fontWeight: 650, fontSize: 15, color: "#fff" }}>VASTCR Cloud</div>
                  <div className="st-hint">{status?.cloudUrl}</div>
                </div>
              </div>
              {status?.connected ? (
                <span className="st-badge st-badge--success">
                  <span className="st-dot" /> Connected
                </span>
              ) : (
                <span className="st-badge">Not connected</span>
              )}
            </div>
            {status === null ? (
              <div className="st-spinner" />
            ) : status.connected ? (
              <>
                <dl style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "8px 12px", margin: "0 0 18px" }}>
                  <dt className="st-hint">VASTCR account</dt>
                  <dd style={{ margin: 0 }}>{status.account ?? "Not set"}</dd>
                  <dt className="st-hint">Acts as WordPress user</dt>
                  <dd style={{ margin: 0 }}>{status.actsAs ?? "Not set"}</dd>
                  <dt className="st-hint">Connected</dt>
                  <dd style={{ margin: 0 }}>{status.connectedAt ? new Date(status.connectedAt).toLocaleString() : "Not set"}</dd>
                </dl>
                <p className="st-hint" style={{ marginBottom: 14 }}>
                  <ShieldCheck size={13} style={{ verticalAlign: -2 }} /> AI assistants can only do what this WordPress user is allowed to do. Everything they create is saved as a draft.
                </p>
                <button className="st-btn st-btn--danger" onClick={disconnect} disabled={busy}>
                  <Link2Off /> Disconnect
                </button>
              </>
            ) : (
              <>
                <ul style={{ margin: "0 0 18px", padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                  {["Ask Claude or ChatGPT to create lookbooks, campaigns and ads from your products.", "Projects and media stay on this site. VASTCR Cloud never stores them.", "Disconnect at any time."].map((t) => (
                    <li key={t} className="st-inline" style={{ alignItems: "flex-start" }}>
                      <CheckCircle2 size={15} color="var(--st-accent)" style={{ marginTop: 2, flex: "none" }} /> {t}
                    </li>
                  ))}
                </ul>
                <button className="st-btn st-btn--primary st-btn--lg" onClick={connect} disabled={busy}>
                  <Cloud /> {busy ? "Connecting…" : "Connect to VASTCR Cloud"}
                </button>
                <p className="st-hint" style={{ marginTop: 10 }}>
                  You’ll sign in to VASTCR to approve. Connecting sends this site’s URL and basic technical details to VASTCR Cloud.
                </p>
              </>
            )}
          </section>

          <h2 className="st-section-title">Pages</h2>
          <section className="st-panel-card">
            {general && (
              <>
                <label className="st-label">Page address prefix</label>
                <div className="st-urlfield" style={{ maxWidth: 480, marginBottom: 6 }}>
                  <span>{boot().siteUrl.replace(/\/$/, "")}/</span>
                  <input className="st-input" value={general.pageBase} onChange={(e) => setGeneral({ ...general, pageBase: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
                  <span>/my-page</span>
                </div>
                <p className="st-hint" style={{ marginBottom: 14 }}>Changing it moves every page's address (old links stop working).</p>
                <label className="st-label">Form webhook (optional)</label>
                <input className="st-input" style={{ maxWidth: 480, marginBottom: 6 }} placeholder="https://hooks.zapier.com/…" value={general.formWebhook} onChange={(e) => setGeneral({ ...general, formWebhook: e.target.value })} />
                <p className="st-hint" style={{ marginBottom: 14 }}>Every page form submission is also sent here as JSON (Zapier, Make, your CRM).</p>
                <button
                  className="st-btn"
                  onClick={async () => {
                    try {
                      const r = await api.request<{ pageBase: string; formWebhook: string }>("POST", "settings", general);
                      setGeneral({ pageBase: r.pageBase, formWebhook: r.formWebhook });
                      notify("success", "Saved");
                    } catch (err) {
                      notify("error", (err as Error).message);
                    }
                  }}
                >
                  Save
                </button>
              </>
            )}
          </section>

          <h2 className="st-section-title">Data</h2>
          <section className="st-panel-card">
            <label className="st-inline" style={{ alignItems: "flex-start" }}>
              <input
                type="checkbox"
                disabled={deleteOnUninstall === null}
                checked={!!deleteOnUninstall}
                onChange={async (e) => {
                  const v = e.target.checked;
                  setDeleteOnUninstall(v);
                  try {
                    await api.request("POST", "settings", { deleteOnUninstall: v });
                    notify("success", "Saved");
                  } catch (err) {
                    notify("error", (err as Error).message);
                  }
                }}
              />
              <span>
                <b style={{ color: "#fff" }}>Delete all VASTCR projects when the plugin is uninstalled</b>
                <br />
                <span className="st-hint">Off by default, so projects survive reinstalling. Media in your Media Library is never deleted.</span>
              </span>
            </label>
          </section>
        </div>
      </main>
    </div>
  );
}
