import { __ } from "@wordpress/i18n";
import { createRoot } from "react-dom/client";
import type { VArtboard, VDocument, VScene } from "@vastcr/engine/core";
import { StageView } from "../editor/StageView";

export type MountedStage = {
  /** The `.vx-stage` element, laid out at the artboard's own pixel width (1 px = 1 artboard unit). */
  stage: HTMLElement;
  /** Media that failed to load (missing or blocked by the browser). */
  missing: string[];
  unmount: () => void;
};

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Renders a scene with the same React component as the Studio canvas, off-screen and at rest
 * (time = null), so the exporter rasterizes exactly what the editor shows.
 */
export async function mountStage(doc: VDocument, scene: VScene, artboard: VArtboard): Promise<MountedStage> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-30000px", top: "0", width: `${artboard.width}px`, pointerEvents: "none", zIndex: "-1" });
  document.body.appendChild(host);
  const root = createRoot(host);
  const unmount = () => {
    root.unmount();
    host.remove();
  };
  try {
    root.render(<StageView doc={doc} scene={scene} artboard={artboard} time={null} />);
    let stage: HTMLElement | null = null;
    for (let i = 0; i < 120 && !stage; i++) {
      await nextFrame();
      stage = host.querySelector<HTMLElement>(".vx-stage");
    }
    if (!stage) throw new Error(__("Scene could not be rendered", "vastcr"));
    host.querySelectorAll("video").forEach((v) => v.pause());
    await nextFrame();
    await document.fonts.ready;
    const missing: string[] = [];
    await Promise.all(
      [...host.querySelectorAll("img")].map((img) =>
        (img.complete && img.naturalWidth ? Promise.resolve() : img.decode()).catch(() => {
          missing.push(img.currentSrc || img.src);
        }),
      ),
    );
    return { stage, missing, unmount };
  } catch (e) {
    unmount();
    throw e;
  }
}
