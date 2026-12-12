import { beforeEach, describe, expect, it } from "vitest";
import { revealDelta } from "../../src/studio/editor/reveal";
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

  it("closes them when the selected layer is clicked again, also from one of its motions", () => {
    s().select(["l1"]);
    expect(s().inspectorSection).toBeNull();
    s().selectAnimation("l1", "a1");
    s().select(["l1"]);
    expect(s()).toMatchObject({ selection: ["l1"], animationId: null, inspectorSection: null });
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

  it("selecting the same animation again asks for focus again", () => {
    s().selectAnimation("l1", "a1");
    const before = s().animationFocus;
    s().selectAnimation("l1", "a1");
    expect(s().animationFocus).toBe(before + 1);
  });
});

describe("scene inspector accordion", () => {
  beforeEach(() => useEditor.setState({ inspectorSection: null, selection: [], animationId: null, mode: "design" }));

  it("opens one section at a time and keeps it when the scene or artboard changes", () => {
    s().setInspectorSection("scene");
    s().setInspectorSection("project");
    expect(s().inspectorSection).toBe("project");
    s().setScene("s2");
    s().setArtboard("mobile");
    expect(s().inspectorSection).toBe("project");
  });

  it("closes them when clicking outside any layer, or on one", () => {
    s().setInspectorSection("brand");
    s().select([]);
    expect(s().inspectorSection).toBeNull();
    s().setInspectorSection("brand");
    s().select(["l1"]);
    expect(s().inspectorSection).toBeNull();
  });
});

describe("revealDelta", () => {
  it("scrolls only as far as needed", () => {
    expect(revealDelta(10, 200, 400)).toBe(0); // visible
    expect(revealDelta(-50, 100, 400)).toBe(-50); // above
    expect(revealDelta(300, 500, 400)).toBe(100); // below
    expect(revealDelta(150, 700, 400)).toBe(150); // taller than the view: its top
  });
});
