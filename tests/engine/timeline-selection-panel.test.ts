import { beforeEach, describe, expect, it } from "vitest";
import { useEditor } from "../../src/studio/store";

const s = () => useEditor.getState();

describe("selecting on the timeline", () => {
  beforeEach(() => useEditor.setState(useEditor.getInitialState()));

  it("opens Layers with the layer selected, from any panel", () => {
    for (const panel of ["add", "ai", "layers"] as const) {
      s().setPanel(panel);
      s().selectFromTimeline("l1");
      expect(s()).toMatchObject({ panel: "layers", selection: ["l1"], animationId: null });
    }
  });

  it("opens Layers for a motion too, and Motion in the inspector", () => {
    s().setPanel("add");
    s().selectFromTimeline("l1", "a1");
    expect(s()).toMatchObject({ panel: "layers", selection: ["l1"], animationId: "a1", inspectorSection: "motion" });
  });

  it("keeps the open section of the Add panel", () => {
    s().setPanel("add");
    s().setAddGroup("media");
    s().selectFromTimeline("l1");
    expect(s().addGroup).toBe("media");
  });

  it("leaves the panel alone when selecting elsewhere", () => {
    s().setPanel("add");
    s().select(["l1"]);
    expect(s().panel).toBe("add");
    s().selectAnimation("l1", "a1");
    expect(s().panel).toBe("add");
  });
});
