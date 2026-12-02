// Copies the bundled OFL fonts into assets/fonts and writes assets/fonts/fonts.json,
// the single font registry read by Studio (JS) and the renderer (PHP).
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "assets/fonts");
mkdirSync(out, { recursive: true });

const FONTS = [
  { family: "Inter", category: "sans", pkg: "@fontsource-variable/inter", faces: [["inter-latin-wght-normal.woff2", "100 900", "normal"], ["inter-latin-wght-italic.woff2", "100 900", "italic"]] },
  { family: "Manrope", category: "sans", pkg: "@fontsource-variable/manrope", faces: [["manrope-latin-wght-normal.woff2", "200 800", "normal"]] },
  { family: "Space Grotesk", category: "sans", pkg: "@fontsource-variable/space-grotesk", faces: [["space-grotesk-latin-wght-normal.woff2", "300 700", "normal"]] },
  { family: "Fraunces", category: "serif", pkg: "@fontsource-variable/fraunces", faces: [["fraunces-latin-wght-normal.woff2", "100 900", "normal"], ["fraunces-latin-wght-italic.woff2", "100 900", "italic"]] },
  { family: "Playfair Display", category: "serif", pkg: "@fontsource-variable/playfair-display", faces: [["playfair-display-latin-wght-normal.woff2", "400 900", "normal"], ["playfair-display-latin-wght-italic.woff2", "400 900", "italic"]] },
  {
    family: "Cormorant Garamond",
    category: "serif",
    pkg: "@fontsource/cormorant-garamond",
    faces: [300, 400, 500, 600, 700].flatMap((w) => [[`cormorant-garamond-latin-${w}-normal.woff2`, String(w), "normal"], [`cormorant-garamond-latin-${w}-italic.woff2`, String(w), "italic"]]),
  },
  { family: "DM Serif Display", category: "display", pkg: "@fontsource/dm-serif-display", faces: [["dm-serif-display-latin-400-normal.woff2", "400", "normal"], ["dm-serif-display-latin-400-italic.woff2", "400", "italic"]] },
];

const registry = [];
for (const f of FONTS) {
  const faces = [];
  for (const [file, weight, style] of f.faces) {
    copyFileSync(resolve(root, "node_modules", f.pkg, "files", file), resolve(out, file));
    faces.push({ file, weight, style });
  }
  const slug = f.family.toLowerCase().replace(/\s+/g, "-");
  writeFileSync(resolve(out, `LICENSE-${slug}.txt`), readFileSync(resolve(root, "node_modules", f.pkg, "LICENSE")));
  registry.push({ family: f.family, category: f.category, faces });
}
writeFileSync(resolve(out, "fonts.json"), JSON.stringify(registry, null, 2));
console.log(`copied ${registry.length} font families`);
