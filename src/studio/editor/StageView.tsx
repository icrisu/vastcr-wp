import { memo, type CSSProperties, type ReactNode } from "react";
import type { VArtboard, VDocument, VLayer, VScene } from "@vastcr/engine/core";
import { baseArtboard, isHiddenOn, resolveFontSize, resolveFrame, sampleLayer, sceneHeight, stateToCss } from "@vastcr/engine/core";
import { cq, fillCss, frameStyle, shadowCss, textCss } from "../../shared/layout";
import { fontCategory } from "../../shared/fonts";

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
      </div>
    </div>
  );
});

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
  const anim = time === null ? null : stateToCss(sampleLayer(layer, time), 1);
  const animStyle: Record<string, string | undefined> = anim
    ? { transform: anim.transform.replace(/translate\(([-\d.]+)px, ([-\d.]+)px\)/, (_m, x, y) => `translate(${cq(+x, base.width)}, ${cq(+y, base.width)})`), opacity: anim.opacity, filter: anim.filter === "none" ? undefined : anim.filter.replace(/blur\(([-\d.]+)px\)/, (_m, b) => `blur(${cq(+b, base.width)})`), clipPath: anim.clipPath === "none" ? undefined : anim.clipPath }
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
      return (
        <Tag className="vx-text" data-valign={layer.style.verticalAlign} style={css(style)}>
          {layer.paragraphs.map((p, i) => (
            <span key={i}>
              {p.runs.map((r, j) => (
                <span
                  key={j}
                  style={{ fontWeight: r.bold ? 700 : undefined, fontStyle: r.italic ? "italic" : undefined, textDecoration: r.underline ? "underline" : undefined, color: r.color, display: "inline" }}
                >
                  {r.text}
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
            {layer.show.title && <span className="vx-card__title">{snap?.title ?? `Product #${layer.product.productId}`}</span>}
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
      Missing media
    </div>
  );
}
