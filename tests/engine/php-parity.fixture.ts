// Builds a doc the way Studio does (factory layers) for the PHP validator parity check.
import { writeFileSync } from "node:fs";
import { createBlankDocument } from "../../packages/engine/src/build/index";
import { applyOperations } from "../../packages/engine/src/ops/index";
import { validateDocument } from "../../packages/engine/src/schema/index";
import { makeButton, makeText, makeShape, makeHotspot } from "../../src/studio/editor/factory";

const doc = createBlankDocument("lookbook", "Parity");
const ab = doc.artboards[0];
const layers = [makeText(doc, ab, 810, "display"), makeText(doc, ab, 810, "body"), makeButton(doc, ab, 810), makeShape(doc, ab, 810, "rect"), makeShape(doc, ab, 810, "line"), makeHotspot(doc, ab, 810)];
const { doc: d } = applyOperations(doc, layers.map((layer) => ({ op: "addLayer" as const, sceneId: doc.scenes[0].id, layer })));
const v = validateDocument(d);
console.log("engine valid:", v.ok, v.ok ? "" : JSON.stringify(v.issues));
writeFileSync(process.argv[2], JSON.stringify(v.ok ? v.doc : d));
