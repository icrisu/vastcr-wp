import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBlankDocument } from "@vastcr/engine/build";
import { api, ApiError } from "../../src/studio/api";
import { useEditor } from "../../src/studio/store";

const s = () => useEditor.getState();
const open = (id: number, revision = 1) => s().load({ id, title: "P", revision, publishedRevision: null, doc: createBlankDocument("landing", "P") } as unknown as Parameters<ReturnType<typeof s>["load"]>[0]);
const edit = (name: string) => s().dispatch([{ op: "updateScene", sceneId: s().doc!.scenes[0].id, patch: { name } }], "Rename");

/** A server that, like the real one, refuses a save based on an old revision. */
let server: { revision: number; name: string; calls: number };

beforeEach(() => {
  vi.useFakeTimers();
  server = { revision: 1, name: "", calls: 0 };
  vi.spyOn(api, "saveProject").mockImplementation(async (id, doc, revision) => {
    server.calls++;
    const accepted = revision === server.revision;
    if (accepted) {
      server.revision++;
      server.name = doc.scenes[0].name;
    }
    const current = server.revision;
    await new Promise((r) => setTimeout(r, 3000)); // Slower than the autosave delay.
    if (!accepted) throw new ApiError(409, "vastcr_conflict", "Changed elsewhere");
    return { id, revision: current };
  });
  open(1);
});

afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("autosave", () => {
  it("saves an edit made while a save is running, without a conflict", async () => {
    edit("A");
    await vi.advanceTimersByTimeAsync(1300);
    expect(server.calls).toBe(1);
    edit("B");
    await vi.runAllTimersAsync();
    expect(s().saveState).toBe("saved");
    expect(server).toEqual({ revision: 3, name: "B", calls: 2 });
  });

  it("makes an explicit save wait until the latest edit is stored", async () => {
    edit("A");
    void s().save();
    edit("B");
    let done = false;
    void Promise.all([s().save(), s().save()]).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(3100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBe(true);
    expect(s().saveState).toBe("saved");
    expect(server).toEqual({ revision: 3, name: "B", calls: 2 });
  });

  it("still reports a real conflict", async () => {
    server.revision = 9;
    edit("A");
    await vi.runAllTimersAsync();
    expect(s().saveState).toBe("conflict");
  });

  it("does not apply a finished save to a project opened meanwhile", async () => {
    edit("A");
    void s().save();
    open(2, 40);
    await vi.runAllTimersAsync();
    expect(s()).toMatchObject({ revision: 40, saveState: "saved" });
    expect(s().project?.id).toBe(2);
  });
});
