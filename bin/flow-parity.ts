// TS ⇄ PHP parity for flow rendering and validation.
//   npm run parity            (needs WP-CLI and the plugin active on a local site)
// Renders tests/engine/flow-fixture.ts with packages/engine/src/render/flow.ts and with
// app/Services/FlowRenderer.php, then compares CSS and HTML byte for byte.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { flowFixture, PARITY_CTX } from "../tests/engine/flow-fixture";
import { validateDocument } from "../packages/engine/src/schema/index";
import { flowCss, renderFlowSection } from "../packages/engine/src/render/index";

const doc = flowFixture();
const v = validateDocument(doc);
if (!v.ok) throw new Error("fixture invalid: " + JSON.stringify(v.issues));
const ctx = { doc: v.doc, ...PARITY_CTX };
const ts = { css: flowCss(v.doc, ctx.scope), html: v.doc.scenes.map((s) => renderFlowSection(s, ctx)).join("\n") };

const dir = mkdtempSync(join(tmpdir(), "vx-parity-"));
writeFileSync(join(dir, "in.json"), JSON.stringify({ doc: v.doc, ctx: PARITY_CTX }));
const wpPath = process.env.WP_PATH ?? resolve(__dirname, "../../../..");
execFileSync("wp", ["eval-file", resolve(__dirname, "../tests/php/flow-render.php"), join(dir, "in.json"), join(dir, "out.json"), `--path=${wpPath}`], { stdio: "inherit" });
const php = JSON.parse(readFileSync(join(dir, "out.json"), "utf8")) as { css: string; html: string; valid: boolean; issues?: unknown };

let failed = false;
const diff = (name: string, a: string, b: string) => {
  if (a === b) return console.log(`✓ ${name} identical (${a.length} bytes)`);
  failed = true;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  console.log(`✗ ${name} differs at ${i}:\n  TS : …${a.slice(Math.max(0, i - 80), i + 120)}\n  PHP: …${b.slice(Math.max(0, i - 80), i + 120)}`);
};
console.log(php.valid ? "✓ PHP validator accepts the fixture" : `✗ PHP validator rejects the fixture: ${JSON.stringify(php.issues)}`);
if (!php.valid) failed = true;
diff("CSS", ts.css, php.css);
diff("HTML", ts.html, php.html);
process.exit(failed ? 1 : 0);
