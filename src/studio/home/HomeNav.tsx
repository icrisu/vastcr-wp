import { __ } from "@wordpress/i18n";
import { LayoutGrid, Settings2, LayoutTemplate, Paintbrush } from "lucide-react";
import { boot } from "../bootstrap";
import { BackToWp } from "./Home";

export function HomeNav({ active }: { active: "projects" | "templates" | "settings" | "theme" }) {
  const b = boot();
  return (
    <nav className="st-home__nav" aria-label={__("VASTCR", "vastcr")}>
      <a className="st-logo" href="#/">
        VAST<b>CR</b>
      </a>
      <a className="st-navlink" href="#/" aria-current={active === "projects" ? "page" : undefined}>
        <LayoutGrid /> {__("Projects", "vastcr")}
      </a>
      <a className="st-navlink" href="#/templates" aria-current={active === "templates" ? "page" : undefined}>
        <LayoutTemplate /> {__("Templates", "vastcr")}
      </a>
      {b.user.canManage && (
        <a className="st-navlink" href="#/theme" aria-current={active === "theme" ? "page" : undefined}>
          <Paintbrush /> {__("Theme", "vastcr")}
        </a>
      )}
      {b.user.canManage && (
        <a className="st-navlink" href="#/settings" aria-current={active === "settings" ? "page" : undefined}>
          <Settings2 /> {__("Settings", "vastcr")}
        </a>
      )}
      <div className="st-home__navfoot">
        <BackToWp />
        <span className="st-hint" style={{ padding: "6px 10px" }}>
          VASTCR {b.version}
        </span>
      </div>
    </nav>
  );
}
