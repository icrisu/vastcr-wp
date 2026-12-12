import { beforeEach, describe, expect, it } from "vitest";
import { createBlankDocument } from "@vastcr/engine/build";
import { useEditor, type Mode } from "../../src/studio/store";

const s = () => useEditor.getState();
const open = (id: number) => s().load({ id, title: "P", revision: 1, publishedRevision: null, doc: createBlankDocument("landing", "P") } as unknown as Parameters<ReturnType<typeof s>["load"]>[0]);

describe("top bar mode when a project opens", () => {
  beforeEach(() => open(1));

  it.each<Mode>(["animate", "audio", "responsive", "preview"])("opens the next project in Design after %s", (mode) => {
    s().setMode(mode);
    expect(s().mode).toBe(mode);
    open(2);
    expect(s().mode).toBe("design");
  });

  it("forgets the mode Preview was opened from", () => {
    s().setMode("audio");
    s().setMode("preview");
    expect(s().previewFrom).toBe("audio");
    open(2);
    expect(s().previewFrom).toBe("design");
  });
});
