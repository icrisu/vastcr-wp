import type { VArtboard, VAsset, VFill, VFrame, VLayer, VTextStyle, VDocument } from "@vastcr/engine/core";

/**
 * Layout conventions shared by Studio's canvas and the PHP server renderer
 * (app/Services/Renderer.php mirrors these functions, so keep them in sync).
 *
 * Everything is expressed in container-query width units (cqw) of the stage, so one
 * artboard scales fluidly with its container and text keeps its proportions:
 *   value_cqw = value_px / artboard.width * 100
 */
export function cq(px: number, artboardWidth: number): string {
  return `${round((px / artboardWidth) * 100)}cqw`;
}

export function round(n: number, digits = 4): number {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
}

export function frameStyle(f: VFrame, ab: VArtboard): Record<string, string> {
  return {
    left: cq(f.x, ab.width),
    top: cq(f.y, ab.width),
    width: cq(f.w, ab.width),
    height: cq(f.h, ab.width),
    transform: f.rotation ? `rotate(${round(f.rotation, 2)}deg)` : "none",
    opacity: String(f.opacity ?? 1),
  };
}

export function assetUrl(assets: VDocument["assets"], id?: string): string | null {
  if (!id) return null;
  return assets[id]?.src ?? null;
}

export function fillCss(fill: VFill | undefined, assets: Record<string, VAsset>): Record<string, string> {
  if (!fill || fill.type === "none") return {};
  if (fill.type === "solid") return { background: fill.color };
  if (fill.type === "gradient") {
    const stops = fill.stops.map((s) => `${s.color} ${round(s.at * 100, 2)}%`).join(", ");
    return { background: fill.kind === "radial" ? `radial-gradient(circle at center, ${stops})` : `linear-gradient(${fill.angle}deg, ${stops})` };
  }
  if (fill.type === "image") {
    const src = assets[fill.assetId]?.src;
    if (!src) return {};
    const overlay = fill.overlay ? `linear-gradient(${fill.overlay}, ${fill.overlay}), ` : "";
    return {
      backgroundImage: `${overlay}url("${src.replace(/"/g, "%22")}")`,
      backgroundSize: fill.fit === "contain" ? "contain" : "cover",
      backgroundPosition: `${round(fill.focalX * 100, 2)}% ${round(fill.focalY * 100, 2)}%`,
      backgroundRepeat: "no-repeat",
    };
  }
  return {};
}

const SYSTEM_FALLBACK: Record<string, string> = {
  sans: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
  display: "ui-serif, Georgia, serif",
};

export function fontStack(family: string, category: "sans" | "serif" | "display" = "sans"): string {
  return `'${family.replace(/'/g, "")}', ${SYSTEM_FALLBACK[category]}`;
}

export function textCss(style: Partial<VTextStyle>, ab: VArtboard, fontCategory?: (family: string) => "sans" | "serif" | "display"): Record<string, string> {
  const family = style.fontFamily ?? "Inter";
  return {
    fontFamily: fontStack(family, fontCategory?.(family) ?? "sans"),
    fontSize: cq(style.fontSize ?? 32, ab.width),
    fontWeight: String(style.fontWeight ?? 400),
    lineHeight: String(style.lineHeight ?? 1.2),
    letterSpacing: `${round(style.letterSpacing ?? 0, 3)}em`,
    color: style.color ?? "#111111",
    textAlign: style.align ?? "left",
    textTransform: style.transform ?? "none",
    fontStyle: style.italic ? "italic" : "normal",
  };
}

export function shadowCss(layer: VLayer, ab: VArtboard): string | undefined {
  const s = layer.shadow;
  if (!s) return undefined;
  return `${cq(s.x, ab.width)} ${cq(s.y, ab.width)} ${cq(s.blur, ab.width)} ${cq(s.spread ?? 0, ab.width)} ${s.color}`;
}

/** camelCase style object → CSS declaration string (for SSR-identical inline styles). */
export function toCssText(style: Record<string, string | undefined>): string {
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${v}`)
    .join(";");
}
