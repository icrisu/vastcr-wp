import { createRoot } from "react-dom/client";
import { StrictMode, useEffect, useState } from "react";
import { App } from "./App";
import { boot } from "./bootstrap";
import { fontFaceCss } from "../shared/fonts";
import "../shared/stage.css";
import "../shared/flow.css";
import "./studio.css";

function injectFonts() {
  const style = document.createElement("style");
  style.id = "vastcr-fonts";
  style.textContent = fontFaceCss(boot().assetsUrl);
  document.head.appendChild(style);
}

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => setHash(window.location.hash.slice(1) || "/");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function Root() {
  const route = useHashRoute();
  return <App route={route} />;
}

const el = document.getElementById("vastcr-app");
if (el) {
  injectFonts();
  el.removeAttribute("data-loading");
  createRoot(el).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
