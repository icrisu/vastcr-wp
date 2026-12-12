import { __, sprintf } from "@wordpress/i18n";
import { memo, type CSSProperties, type ReactNode } from "react";
import type { VArtboard, VDocument, VLayer, VScene } from "@vastcr/engine/core";
import { baseArtboard, clipInsets, isHiddenOn, PERSPECTIVE, resolveFontSize, resolveFrame, sampleLayer, sceneHeight, sceneTimeline, splitPlan, splitTokens, stateTransform, type LayerState, type SplitPlan } from "@vastcr/engine/core";
import { cq, fillCss, frameStyle, shadowCss, textCss } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";
import { EffectView } from "./EffectView";

type Props = {
  doc: VDocument;
  scene: VScene;
  artboard: VArtboard;
  /** Scene time for animated preview; null renders the resting state. */
  time: number | null;
  /** Editor-only hooks for pointer interaction. */
  layerProps?: (layer: VLayer) => Record<string, unknown>;
  editingTextId?: string | null;
  renderTextEditor?: (layer: Extract<VLayer, { type: "text" }>) => ReactNode;
  width?: number;
};

function css(obj: Record<string, string | undefined>): CSSProperties {
  return obj as unknown as CSSProperties;
}

/**
 * React rendering of a scene. Mirrors the website renderer's DOM and class names
 * (.vx-stage/.vx-layer/.vx-a) so what you see in Studio is what visitors get.
 */
export const StageView = memo(function StageView({ doc, scene, artboard, time, layerProps, editingTextId, renderTextEditor, width }: Props) {
  const base = baseArtboard(doc);
  const H = sceneHeight(scene, artboard);
  const W = artboard.width;
  return (
    <div className="vx-root" style={{ width: width ?? "100%" }}>
      <div className="vx-stage" style={{ height: cq(H, W) }} data-scene={scene.id}>
        <div className="vx-bg" style={css(fillCss(scene.background, doc.assets))}>
          {scene.background.type === "video" && doc.assets[scene.background.assetId] && (
            <video src={doc.assets[scene.background.assetId].src} muted loop autoPlay playsInline />
          )}
        </div>
        {scene.layers.map((layer) => (
          <LayerView
            key={layer.id}
            doc={doc}
            layer={layer}
            base={base}
            artboard={artboard}
            time={time}
            layerProps={layerProps}
            editingTextId={editingTextId}
            renderTextEditor={renderTextEditor}
          />
        ))}
        {/* Global layers sit above every scene and run on project time (they play once). */}
        {doc.globals?.layers.map((layer) => (
          <LayerView
            key={layer.id}
            doc={doc}
            layer={layer}
            base={base}
            artboard={artboard}
            time={time === null ? null : time + sceneStart(doc, scene.id)}
            layerProps={layerProps}
            editingTextId={editingTextId}
            renderTextEditor={renderTextEditor}
          />
        ))}
      </div>
    </div>
  );
});

/** Project time at which a scene starts (0 for the first, and for scenes not in the document). */
export function sceneStart(doc: VDocument, sceneId: string): number {
  const i = doc.scenes.findIndex((s) => s.id === sceneId);
  return i > 0 ? sceneTimeline(doc).starts[i] : 0;
}

function LayerView({
  doc,
  layer,
  base,
  artboard,
  time,
  layerProps,
  editingTextId,
  renderTextEditor,
}: {
  doc: VDocument;
  layer: VLayer;
  base: VArtboard;
  artboard: VArtboard;
  time: number | null;
  layerProps?: Props["layerProps"];
  editingTextId?: string | null;
  renderTextEditor?: Props["renderTextEditor"];
}) {
  if (isHiddenOn(layer, artboard.id)) return null;
  const f = resolveFrame(layer, base, artboard);
  const W = artboard.width;
  const outer: Record<string, string | undefined> = { ...frameStyle(f, artboard), zIndex: undefined };
  if (layer.blendMode && layer.blendMode !== "normal") outer.mixBlendMode = layer.blendMode;
  const st = time === null ? null : sampleLayer(layer, time);
  const u = (px: number) => cq(px, base.width);
  const [ct, cr, cb, cl] = st ? clipInsets(st) : [0, 0, 0, 0];
  const animStyle: Record<string, string | undefined> = st
    ? {
        transform: stateTransform(st, u, undefined, u(base.width * PERSPECTIVE)),
        opacity: String(st.opacity),
        filter: st.blur > 0 ? `blur(${u(st.blur)})` : undefined,
        clipPath: st.clip > 0 ? `inset(${ct}% ${cr}% ${cb}% ${cl}%)` : undefined,
      }
    : {};
  // Non-frame sizes (radius, shadow, motion offsets) scale like the frame: in base units.
  const radius = layer.radius ? cq(layer.radius, base.width) : undefined;
  const inner: Record<string, string | undefined> = { ...animStyle, borderRadius: radius, boxShadow: shadowCss(layer, base), overflow: radius ? "hidden" : undefined };

  return (
    <div className={`vx-layer vx-t-${layer.type}`} data-layer={layer.id} style={css(outer)} {...(layerProps?.(layer) ?? {})}>
      <div className="vx-a" style={css(inner)}>
        <LayerContent doc={doc} layer={layer} artboard={artboard} base={base} time={time} editing={editingTextId === layer.id} renderTextEditor={renderTextEditor} />
      </div>
    </div>
  );
}

function LayerContent({
  doc,
  layer,
  artboard,
  base,
  time,
  editing,
  renderTextEditor,
}: {
  doc: VDocument;
  layer: VLayer;
  artboard: VArtboard;
  base: VArtboard;
  time: number | null;
  editing: boolean;
  renderTextEditor?: Props["renderTextEditor"];
}) {
  // Base-unit sizes scale with the artboard; font sizes may be overridden per artboard.
  const W = base.width;
  const fs = (size: number) => resolveFontSize(layer, size, base, artboard) * (base.width / artboard.width);
  switch (layer.type) {
    case "text": {
      if (editing && renderTextEditor) return <>{renderTextEditor(layer)}</>;
      const Tag = layer.tag as "p";
      const style = { ...textCss({ ...layer.style, fontSize: fs(layer.style.fontSize) }, base, fontCategory), ...fillCss(layer.background, doc.assets), padding: layer.padding ? cq(layer.padding, W) : undefined };
      const plan = splitPlan(layer);
      const counter = { i: 0 };
      return (
        <Tag className="vx-text" data-valign={layer.style.verticalAlign} style={css(style)}>
          {layer.paragraphs.map((p, i) => (
            <span key={i}>
              {p.runs.map((r, j) => (
                <span
                  key={j}
                  style={{ fontWeight: r.bold ? 700 : undefined, fontStyle: r.italic ? "italic" : undefined, textDecoration: r.underline ? "underline" : undefined, color: r.color, display: "inline" }}
                >
                  {plan ? <SplitRun text={r.text} plan={plan} counter={counter} time={time} baseWidth={W} /> : r.text}
                </span>
              ))}
            </span>
          ))}
        </Tag>
      );
    }
    case "image": {
      const a = doc.assets[layer.assetId];
      if (!a) return <MissingAsset />;
      const f = layer.filter;
      const filter = f ? `brightness(${f.brightness}) contrast(${f.contrast}) saturate(${f.saturate}) grayscale(${f.grayscale})${f.blur ? ` blur(${cq(f.blur, W)})` : ""}` : undefined;
      return (
        <img
          className="vx-img"
          src={a.src}
          alt={layer.alt ?? a.alt ?? ""}
          draggable={false}
          style={{ objectFit: layer.fit, objectPosition: `${layer.focalX * 100}% ${layer.focalY * 100}%`, filter }}
        />
      );
    }
    case "video": {
      const a = doc.assets[layer.assetId];
      if (!a) return <MissingAsset />;
      return <video className="vx-video" src={a.src} muted loop autoPlay={time !== null} playsInline style={{ objectFit: layer.fit }} poster={layer.posterAssetId ? doc.assets[layer.posterAssetId]?.src : undefined} />;
    }
    case "shape": {
      const fill = layer.fill;
      const color = fill.type === "solid" ? fill.color : "none";
      const bg = fill.type === "gradient" || fill.type === "image" ? fillCss(fill, doc.assets) : {};
      const stroke = layer.stroke;
      if (layer.shape === "rect" || (layer.shape === "ellipse" && fill.type !== "solid")) {
        return <div className="vx-shape" style={css({ ...bg, background: fill.type === "solid" ? fill.color : bg.background, borderRadius: layer.shape === "ellipse" ? "50%" : undefined, boxShadow: stroke ? `inset 0 0 0 ${cq(stroke.width, W)} ${stroke.color}` : undefined })} />;
      }
      return (
        <svg className="vx-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {layer.shape === "ellipse" && <ellipse cx="50" cy="50" rx="50" ry="50" fill={color} stroke={stroke?.color} strokeWidth={stroke ? stroke.width : 0} vectorEffect="non-scaling-stroke" />}
          {layer.shape === "line" && <line x1="0" y1="50" x2="100" y2="50" stroke={stroke?.color ?? color} strokeWidth={stroke?.width ?? 2} vectorEffect="non-scaling-stroke" />}
          {layer.shape === "path" && <path d={layer.path} fill={color} stroke={stroke?.color} strokeWidth={stroke?.width ?? 0} vectorEffect="non-scaling-stroke" />}
        </svg>
      );
    }
    case "button": {
      const t = textCss({ fontWeight: 600, ...layer.style, fontSize: fs(layer.style?.fontSize ?? 18) }, base, fontCategory);
      const variant = layer.variant;
      const style = {
        ...t,
        color: variant === "solid" ? layer.color : layer.background,
        background: variant === "solid" ? layer.background : "transparent",
        boxShadow: variant === "outline" ? `inset 0 0 0 max(1px, ${cq(1.5, W)}) ${layer.background}` : undefined,
        textDecoration: variant === "link" ? "underline" : undefined,
        borderRadius: "inherit",
      };
      return (
        <span className="vx-btn" style={css(style)}>
          {layer.label}
        </span>
      );
    }
    case "hotspot":
      return (
        <span className="vx-hotspot">
          <span className="vx-hotspot__dot" style={{ background: layer.dotColor }} />
        </span>
      );
    case "product-card": {
      const snap = layer.product.snapshot;
      const img = snap?.imageAssetId ? doc.assets[snap.imageAssetId]?.src : undefined;
      const t = textCss({ ...layer.style, fontSize: fs(layer.style?.fontSize ?? 18) }, base, fontCategory);
      return (
        <div className="vx-card" style={css({ ...t, background: layer.theme.background, color: layer.theme.color })}>
          {layer.show.image && <div className="vx-card__img">{img ? <img src={img} alt="" draggable={false} /> : <MissingAsset />}</div>}
          <div className="vx-card__body">
            {layer.show.title && <span className="vx-card__title">{snap?.title ?? sprintf(__("Product #%d", "vastcr"), layer.product.productId)}</span>}
            {layer.show.price && snap?.price && (
              <span className="vx-card__price">
                {snap.regularPrice && <del>{snap.regularPrice}</del>}
                {snap.price}
              </span>
            )}
            {layer.show.button && (
              <span className="vx-card__cta" style={{ color: layer.theme.accent }}>
                {layer.buttonLabel}
              </span>
            )}
          </div>
        </div>
      );
    }
    case "effect":
      return <EffectView doc={doc} layer={layer} base={base} time={time} />;
    case "gallery":
      return (
        <div className="vx-gallery" data-layout={layer.layout} style={{ gridTemplateColumns: layer.layout === "strip" ? undefined : `repeat(${layer.columns}, 1fr)`, gap: cq(layer.gap, W) }}>
          {layer.assetIds.map((id) => (doc.assets[id] ? <img key={id} src={doc.assets[id].src} alt={doc.assets[id].alt ?? ""} draggable={false} /> : null))}
        </div>
      );
    case "group":
      return (
        <div className="vx-group" data-clip={layer.clip ? "true" : undefined}>
          {layer.children.map((child) => (
            <LayerView key={child.id} doc={doc} layer={child} base={base} artboard={artboard} time={time} />
          ))}
        </div>
      );
  }
}

function MissingAsset() {
  return (
    <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: "repeating-linear-gradient(45deg,#1b1b24 0 10px,#15151d 10px 20px)", color: "#6b6b80", fontSize: 12 }}>
      {__("Missing media", "vastcr")}
    </div>
  );
}

/** Inline style of one split unit at time t (same sampler as layers). */
export function unitStyle(st: LayerState | null, baseWidth: number): CSSProperties {
  if (!st) return {};
  const u = (px: number) => cq(px, baseWidth);
  const [t, r, b, l] = clipInsets(st);
  return {
    transform: stateTransform(st, u, undefined, u(baseWidth * PERSPECTIVE)),
    opacity: st.opacity,
    filter: st.blur > 0 ? `blur(${u(st.blur)})` : undefined,
    clipPath: st.clip > 0 ? `inset(${t}% ${r}% ${b}% ${l}%)` : undefined,
  };
}

/**
 * A run split into word/letter units (`.vx-u`, numbered in document order via `counter`).
 * Letters of one word sit in a no-wrap `.vx-w` box so words never break mid-word.
 */
function SplitRun({ text, plan, counter, time, baseWidth }: { text: string; plan: SplitPlan; counter: { i: number }; time: number | null; baseWidth: number }) {
  const out: ReactNode[] = [];
  let word: ReactNode[] = [];
  const flush = () => {
    if (!word.length) return;
    out.push(
      <span key={`w${out.length}`} className="vx-w">
        {word}
      </span>,
    );
    word = [];
  };
  for (const tok of splitTokens(text, plan.by)) {
    if (!tok.unit) {
      flush();
      out.push(tok.text);
      continue;
    }
    const i = counter.i++;
    const anims = plan.units[i];
    const node = anims ? (
      <span key={`u${i}`} className="vx-u" data-u={i} style={unitStyle(time === null ? null : sampleLayer({ animations: anims }, time), baseWidth)}>
        {tok.text}
      </span>
    ) : (
      tok.text
    );
    if (plan.by === "chars") word.push(node);
    else out.push(node);
  }
  flush();
  return <>{out}</>;
}
