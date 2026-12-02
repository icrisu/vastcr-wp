// Copies browser-only vendor files that are loaded on demand (never bundled into studio.js).
// The AAC encoder (WASM, ~1.1 MB) is only fetched by browsers without a native AAC encoder (Firefox).
import { copyFileSync, mkdirSync } from "node:fs";

const out = new URL("../assets/build/vendor/", import.meta.url);
mkdirSync(out, { recursive: true });
copyFileSync(new URL("../node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js", import.meta.url), new URL("mediabunny-aac-encoder.min.js", out));
console.log("vendor: mediabunny-aac-encoder.min.js");
