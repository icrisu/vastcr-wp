// Fails the build when the frontend player grows past its budget (gzip).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const BUDGET = 12 * 1024;
const size = gzipSync(readFileSync(new URL("../assets/build/player.js", import.meta.url))).length;
console.log(`player.js: ${(size / 1024).toFixed(2)} KB gzip (budget ${BUDGET / 1024} KB)`);
if (size > BUDGET) {
  console.error("Player bundle exceeds its size budget.");
  process.exit(1);
}
