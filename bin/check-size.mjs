// Fails the build when a script that runs on websites grows past its budget (gzip).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const BUDGETS = { "player.js": 12, "embed.js": 2 };
for (const [file, budget] of Object.entries(BUDGETS)) {
  const size = gzipSync(readFileSync(new URL(`../assets/build/${file}`, import.meta.url))).length;
  console.log(`${file}: ${(size / 1024).toFixed(2)} KB gzip (budget ${budget} KB)`);
  if (size > budget * 1024) {
    console.error(`${file} exceeds its size budget.`);
    process.exitCode = 1;
  }
}
