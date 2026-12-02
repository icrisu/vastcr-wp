import registry from "../../assets/fonts/fonts.json";

export type FontFace = { file: string; weight: string; style: string };
export type FontEntry = { family: string; category: "sans" | "serif" | "display"; faces: FontFace[] };

/** Bundled, OFL-licensed fonts (assets/fonts). Served locally — no third-party font CDN. */
export const FONTS = registry as FontEntry[];

export function fontCategory(family: string): "sans" | "serif" | "display" {
  return FONTS.find((f) => f.family === family)?.category ?? "sans";
}

export function fontFaceCss(baseUrl: string, families?: string[]): string {
  return FONTS.filter((f) => !families || families.includes(f.family))
    .flatMap((f) =>
      f.faces.map(
        (face) =>
          `@font-face{font-family:'${f.family}';src:url('${baseUrl}fonts/${face.file}') format('woff2');font-weight:${face.weight};font-style:${face.style};font-display:swap}`,
      ),
    )
    .join("\n");
}
