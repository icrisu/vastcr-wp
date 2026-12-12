import { beforeEach, describe, expect, it } from "vitest";
import { useEditor } from "../../src/studio/store";

const s = () => useEditor.getState();

describe("layer inspector accordion", () => {
  beforeEach(() => useEditor.setState({ inspectorSection: "appearance", selection: ["l1"], animationId: null, mode: "design" }));

  it("closes every section when another layer is selected", () => {
    s().select(["l2"]);
    expect(s().inspectorSection).toBeNull();
  });

  it("closes them when the same layer is selected again after deselecting", () => {
    s().select([]);
    s().select(["l1"]);
    expect(s().inspectorSection).toBeNull();
  });

  it("keeps the open section when the selected layer is pressed again", () => {
    s().select(["l1"]);
    expect(s().inspectorSection).toBe("appearance");
  });

  it("opens Motion for a timeline animation and in Animate mode", () => {
    s().selectAnimation("l2", "a1");
    expect(s().inspectorSection).toBe("motion");
    s().setInspectorSection(null);
    s().selectAnimation("l2", "a1");
    expect(s().inspectorSection).toBe("motion");
    s().setInspectorSection("layout");
    s().setMode("design");
    expect(s().inspectorSection).toBe("layout");
    s().setMode("animate");
    expect(s().inspectorSection).toBe("motion");
  });
});
