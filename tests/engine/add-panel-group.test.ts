import { beforeEach, describe, expect, it } from "vitest";
import { useEditor } from "../../src/studio/store";

const s = () => useEditor.getState();

describe("Add panel accordion", () => {
  beforeEach(() => useEditor.setState(useEditor.getInitialState()));

  it("starts with every section closed", () => {
    expect(s().addGroup).toBeNull();
  });

  it("opens one section at a time, and can close them all", () => {
    for (const g of ["typography", "media", "products", "elements", "effects"] as const) {
      s().setAddGroup(g);
      expect(s().addGroup).toBe(g);
    }
    s().setAddGroup(null);
    expect(s().addGroup).toBeNull();
  });

  it("keeps the open section after adding an item, selecting a layer or changing mode", () => {
    s().setAddGroup("effects");
    s().select(["l1"]);
    s().setPanel("layers");
    s().setMode("animate");
    s().setPanel("add");
    expect(s().addGroup).toBe("effects");
  });

  it("is independent of the inspector", () => {
    s().setInspectorSection("project");
    s().setAddGroup("elements");
    expect(s().inspectorSection).toBe("project");
    s().setInspectorSection(null);
    expect(s().addGroup).toBe("elements");
  });
});
