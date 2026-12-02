// Writes tests/fixtures/blank-lookbook.json from the engine (used by PHP tests).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createBlankDocument } from "../packages/engine/src/build/index";
import { applyOperations } from "../packages/engine/src/ops/index";
import { validateDocument } from "../packages/engine/src/schema/index";

const blank = createBlankDocument("lookbook", "Fixture lookbook", "p_fixture");
const { doc } = applyOperations(blank, [
  {
    op: "addLayer",
    sceneId: blank.scenes[0].id,
    layer: {
      id: "l_title",
      name: "Title",
      type: "text",
      tag: "h1",
      frame: { x: 120, y: 300, w: 800, h: 160, rotation: 0, opacity: 1 },
      paragraphs: [{ runs: [{ text: "Autumn <b>Edit</b>" }] }],
      style: { fontFamily: "Inter", fontSize: 96, fontWeight: 700, lineHeight: 1, letterSpacing: -0.02, color: "#111111", align: "left", verticalAlign: "top", transform: "none", italic: false },
      animations: [{ id: "a1", kind: "in", preset: "slideUp", intensity: 1, start: 0, duration: 900, easing: "easeOutCubic" }],
    },
  },
]);
const v = validateDocument(doc);
if (!v.ok) throw new Error(JSON.stringify(v.issues));
writeFileSync(resolve(__dirname, "../tests/fixtures/blank-lookbook.json"), JSON.stringify(v.doc, null, 2));
console.log("fixture written");
