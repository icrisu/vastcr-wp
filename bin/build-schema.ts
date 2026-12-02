// Generates app/Schema/document.schema.json from the engine's zod schema.
// The PHP plugin validates every saved document against this file.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { documentJsonSchema } from "../packages/engine/src/schema/index";

const out = resolve(__dirname, "../app/Schema/document.schema.json");
writeFileSync(out, JSON.stringify(documentJsonSchema()));
console.log("wrote", out);
