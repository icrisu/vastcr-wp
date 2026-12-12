import { describe, expect, it } from "vitest";
import type { VAsset, VLayer } from "@vastcr/engine/core";
import { LAYERS_MIME, layersText, readLayers, writeLayers } from "../../src/studio/editor/clipboard";

function fakeClipboard(init: Record<string, string> = {}) {
  const store = new Map(Object.entries(init));
  return { setData: (t: string, v: string) => void store.set(t, v), getData: (t: string) => store.get(t) ?? "" } as unknown as DataTransfer;
}

const effect = { id: "l_fx", name: "Gradient flow", type: "effect", fx: { kind: "gradientFlow" } } as unknown as VLayer;
const text = { id: "l_tx", name: "Headline", type: "text", paragraphs: [{ runs: [{ text: "Made " }, { text: "slowly" }] }, { runs: [{ text: "in Kyoto" }] }] } as unknown as VLayer;
const empty = { id: "l_em", name: "Empty text", type: "text", paragraphs: [{ runs: [{ text: "" }] }] } as unknown as VLayer;
const group = { id: "l_gr", name: "Group", type: "group", children: [text, effect] } as unknown as VLayer;

describe("layer clipboard", () => {
  it("round-trips layers with their assets", () => {
    const data = fakeClipboard();
    const assets = { a1: { id: "a1" } as unknown as VAsset };
    writeLayers(data, [group], assets);
    expect(readLayers(data)).toEqual({ layers: [group], assets });
  });

  it("puts only readable words in the plain text", () => {
    const data = fakeClipboard();
    writeLayers(data, [effect], {});
    expect(data.getData("text/plain")).toBe("Gradient flow");
    expect(layersText([text])).toBe("Made slowly\nin Kyoto");
    expect(layersText([group])).toBe("Made slowly\nin Kyoto\nGradient flow");
    expect(layersText([empty])).toBe("Empty text");
  });

  it("ignores anything that is not copied layers", () => {
    expect(readLayers(null)).toBeNull();
    expect(readLayers(fakeClipboard({ "text/plain": "Layout" }))).toBeNull();
    for (const bad of ["{oops", "null", "{}", '{"layers":[]}']) expect(readLayers(fakeClipboard({ [LAYERS_MIME]: bad }))).toBeNull();
  });
});
