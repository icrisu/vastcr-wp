import { __ } from "@wordpress/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VArtboard, VDocument } from "@vastcr/engine/core";
import { colorResolver, drawEffect, marqueeFont, type DrawEnv, type EffectLayer } from "../../shared/effects";
import { fontStack } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";
import { wireCompare } from "../../shared/compare";
import { useEditor } from "../store";

const font = (family: string) => fontStack(family, fontCategory(family));

/** Loads an effect's images (crossOrigin so the video exporter can read the canvas back). */
export function useEffectImages(doc: VDocument, ids: string[]): Map<string, HTMLImageElement> {
  const [map, setMap] = useState(() => new Map<string, HTMLImageElement>());
  const key = ids.map((id) => doc.assets[id]?.src ?? "").join("|");
  useEffect(() => {
    let alive = true;
    const next = new Map<string, HTMLImageElement>();
    let pending = 0;
    for (const id of ids) {
      const src = doc.assets[id]?.src;
      if (!src) continue;
      const img = new Image();
      img.crossOrigin = "anonymous";
      pending++;
      img.onload = img.onerror = () => {
        if (img.naturalWidth) next.set(id, img);
        if (--pending === 0 && alive) setMap(new Map(next));
      };
      img.src = src;
    }
    if (!pending) setMap(next);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}

/** Canvas effect drawn at `time` (ms; null = the editor's resting frame, t = 0). */
function EffectCanvas({ doc, layer, base, time }: { doc: VDocument; layer: EffectLayer; base: VArtboard; time: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const images = useEffectImages(doc, layer.fx.kind === "filmstrip" ? layer.assetIds : []);
  const [fontsTick, setFontsTick] = useState(0);

  useEffect(() => {
    if (layer.fx.kind !== "marquee" || !document.fonts?.load) return;
    let alive = true;
    void document.fonts.load(marqueeFont(layer.fx.style, 1, font(layer.fx.style.fontFamily))).then(() => alive && setFontsTick((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [layer.fx]);

  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const env: DrawEnv = { color: colorResolver(c), images, font };
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(c.clientWidth * dpr));
      const h = Math.max(1, Math.round(c.clientHeight * dpr));
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      // 1 base-artboard px = root width / base width CSS px, on every artboard (cqw units).
      const root = c.closest<HTMLElement>(".vx-root") ?? c.closest<HTMLElement>(".vx-stage");
      const k = ((root?.clientWidth ?? c.clientWidth) * dpr) / base.width;
      drawEffect(ctx, layer, time ?? 0, w, h, k, env);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [layer, time, images, base.width, fontsTick]);

  return <canvas ref={ref} className="vx-fx" data-fx={layer.fx.kind} aria-hidden="true" />;
}

/**
 * Before/after compare: same DOM as app/Services/Renderer.php::effect(). Static while designing (a drag
 * moves the layer); draggable in Preview, where the position is only local and never saved.
 */
function BeforeAfter({ doc, layer }: { doc: VDocument; layer: EffectLayer }) {
  const interactive = useEditor((s) => s.mode === "preview");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (interactive && ref.current ? wireCompare(ref.current) : undefined), [interactive]);
  if (layer.fx.kind !== "beforeAfter") return null;
  const fx = layer.fx;
  const [b, a] = layer.assetIds;
  const pos = `${Math.round(fx.position * 10000) / 100}%`;
  const img = (id: string | undefined, alt: string) => (id && doc.assets[id] ? <img className="vx-ba__img" src={doc.assets[id].src} alt={alt} draggable={false} /> : null);
  return (
    <div ref={ref} className="vx-ba" style={{ ["--vx-ba" as string]: pos, ["--vx-ba-c" as string]: fx.handleColor }}>
      {img(b, fx.beforeLabel ?? "")}
      <div className="vx-ba__after">{img(a, fx.afterLabel ?? "")}</div>
      {fx.beforeLabel ? (
        <span className="vx-ba__label" data-side="before">
          {fx.beforeLabel}
        </span>
      ) : null}
      {fx.afterLabel ? (
        <span className="vx-ba__label" data-side="after">
          {fx.afterLabel}
        </span>
      ) : null}
      {interactive ? (
        <span className="vx-ba__handle" role="slider" tabIndex={0} aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fx.position * 100)} aria-label={__("Compare before and after", "vastcr")} />
      ) : (
        <span className="vx-ba__handle" aria-hidden="true" />
      )}
    </div>
  );
}

export function EffectView({ doc, layer, base, time }: { doc: VDocument; layer: EffectLayer; base: VArtboard; time: number | null }) {
  if (layer.fx.kind === "beforeAfter") return <BeforeAfter doc={doc} layer={layer} />;
  return <EffectCanvas doc={doc} layer={layer} base={base} time={time} />;
}
