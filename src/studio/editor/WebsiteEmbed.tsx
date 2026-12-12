import { __ } from "@wordpress/i18n";
import { useEffect, useState } from "react";
import { Copy, ExternalLink, TriangleAlert, Upload } from "lucide-react";
import { api, type EmbedSettings } from "../api";
import { useEditor } from "../store";
import { Field } from "../ui/fields";

/** Other computers cannot reach these addresses. */
const isLocal = (url: string) => /^(localhost|127\.|10\.|192\.168\.|\[::1\])|\.(local|test|localhost)$/.test(new URL(url).hostname);

/** Export & embed → Other website: the code that shows this project outside WordPress. */
export function WebsiteEmbed() {
  const project = useEditor((s) => s.project)!;
  const publish = useEditor((s) => s.publish);
  const notify = useEditor((s) => s.notify);
  const [embed, setEmbed] = useState<EmbedSettings | null>(null);
  const [domains, setDomains] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const published = project.status === "published";

  // The code contains the published title and size: read it again after publishing.
  useEffect(() => {
    let gone = false;
    api.embed(project.id).then(
      (e) => {
        if (gone) return;
        setEmbed(e);
        setDomains(e.domains.join("\n"));
      },
      (e: Error) => !gone && setError(e.message),
    );
    return () => {
      gone = true;
    };
  }, [project.id, project.publishedRevision]);

  const save = async (patch: { enabled?: boolean; domains?: string[] }) => {
    setBusy(true);
    setError(null);
    try {
      const e = await api.saveEmbed(project.id, patch);
      setEmbed(e);
      if (patch.domains) {
        setDomains(e.domains.join("\n"));
        notify("success", __("Saved", "vastcr"));
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const publishButton = (
    <button
      className="st-btn"
      disabled={busy || !project.canPublish}
      onClick={async () => {
        setBusy(true);
        await publish();
        setBusy(false);
      }}
    >
      <Upload /> {__("Publish", "vastcr")}
    </button>
  );

  return (
    <div className="st-wembed">
      <p className="st-hint">{__("Show this project on a website that is not this WordPress site, such as Shopify, Webflow or a plain HTML page. It adapts to the space it gets on desktop, tablet and mobile, and updates there every time you publish.", "vastcr")}</p>
      {error && (
        <p className="st-wembed__warn" role="alert">
          <TriangleAlert /> <span>{error}</span>
        </p>
      )}
      {!published ? (
        <>
          <p className="st-hint">{__("Publish the project first. Other websites only show the published version.", "vastcr")}</p>
          {publishButton}
        </>
      ) : !embed ? (
        !error && <p className="st-hint">{__("Loading…", "vastcr")}</p>
      ) : (
        <>
          <label className="st-check">
            <input type="checkbox" checked={embed.enabled} disabled={busy || !project.canPublish} onChange={(e) => void save({ enabled: e.target.checked })} /> {__("Allow on other websites", "vastcr")}
          </label>
          {!project.canPublish && <p className="st-hint">{__("Your WordPress role cannot change this.", "vastcr")}</p>}
          {embed.enabled ? (
            <>
              <Field label={__("Paste this code where the project should appear", "vastcr")}>
                <div className="st-copybox">{embed.snippet}</div>
              </Field>
              <div className="st-inline">
                <button
                  className="st-btn st-btn--primary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(embed.snippet);
                      notify("success", __("Code copied", "vastcr"));
                    } catch {
                      notify("error", __("Your browser blocked copying. Select the code and copy it yourself.", "vastcr"));
                    }
                  }}
                >
                  <Copy /> {__("Copy code", "vastcr")}
                </button>
                <a className="st-btn" href={embed.url} target="_blank" rel="noreferrer">
                  <ExternalLink /> {__("Open", "vastcr")}
                </a>
              </div>
              <p className="st-hint">{__("Keep both lines. The script sets the right height: if a website builder removes it, the project still shows, but the height can be wrong on small screens.", "vastcr")}</p>
              {isLocal(embed.url) && (
                <p className="st-wembed__warn">
                  <TriangleAlert /> <span>{__("This WordPress site runs on your computer, so visitors of other websites cannot load the project. Copy the code again from the live site.", "vastcr")}</span>
                </p>
              )}
              {project.hasUnpublished && (
                <div className="st-wembed__warn">
                  <TriangleAlert /> <span>{__("Your latest changes are not published, so other websites still show the previous version.", "vastcr")}</span> {publishButton}
                </div>
              )}
              <Field label={__("Allowed websites (optional)", "vastcr")}>
                <textarea className="st-textarea" rows={3} placeholder="example.com" aria-label={__("Allowed websites (optional)", "vastcr")} value={domains} disabled={!project.canPublish} onChange={(e) => setDomains(e.target.value)} />
              </Field>
              <div className="st-inline">
                <button className="st-btn" disabled={busy || !project.canPublish || domains.trim() === embed.domains.join("\n")} onClick={() => void save({ domains: domains.split(/[\s,]+/).filter(Boolean) })}>
                  {__("Save websites", "vastcr")}
                </button>
                <span className="st-hint">{__("One per line. Leave it empty to allow every website.", "vastcr")}</span>
              </div>
            </>
          ) : (
            <p className="st-hint">{__("Off: the project only appears on this WordPress site.", "vastcr")}</p>
          )}
        </>
      )}
    </div>
  );
}
