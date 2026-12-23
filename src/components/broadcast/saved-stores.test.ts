import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { sharedSettings } from "@/store/shared-storage";
import { savedStores } from "./saved-stores";

/** What one browser keeps for all of its windows. */
const disk = new Map<string, string>();
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
vi.stubGlobal("localStorage", storage);

interface Settings {
  place: string;
  clock: string;
}
const DEFAULTS: Settings = { place: "Norman", clock: "auto" };

/** One window's copy of the settings: the Pro view's save all of theirs, the others' only what was changed there. */
function open() {
  const pro = create<{ layout: string }>()(persist(() => ({ layout: "2x2" }), { name: "pro", storage: createJSONStorage(() => storage) }));
  const app = create<Settings & { mode: string }>()(
    persist<Settings & { mode: string }, [], [], Settings>(
      () => ({ ...DEFAULTS, mode: "severe" }),
      sharedSettings<Settings & { mode: string }, Settings>({
        name: "app",
        partialize: ({ place, clock }) => ({ place, clock }),
        merge: (saved, current) => {
          const p = (saved ?? {}) as Partial<Settings>;
          return { ...current, place: p.place ?? DEFAULTS.place, clock: p.clock ?? DEFAULTS.clock };
        },
      }),
    ),
  );
  return { pro, app, saved: savedStores({ pro, app }) };
}
type Window = ReturnType<typeof open>;
/** What the link does: one window's changes go to the other, as messages do. */
const tell = (from: Window, to: Window, keys: readonly ("pro" | "app")[] = ["pro", "app"]) => {
  const heard = vi.fn((key: string, state: unknown) => to.saved.take(key, structuredClone(state)));
  from.saved.listen(keys, heard);
  return heard;
};
const stored = (key: string) => JSON.parse(disk.get(key) ?? "null")?.state;
const told = () => new Promise((r) => setTimeout(r));

beforeEach(() => disk.clear());

describe("the settings in two windows", () => {
  it("are the controls' own in the picture, whatever another tab has saved", async () => {
    const desk = open();
    const picture = open();
    tell(desk, picture);
    const tab = open();
    tab.app.setState({ place: "Miami" });
    desk.app.setState({ clock: "24" });
    await told();
    // The picture shows what the controls say, and the tab keeps its place for the next visit.
    expect(picture.app.getState()).toMatchObject({ place: "Norman", clock: "24", mode: "severe" });
    expect(stored("app")).toEqual({ place: "Miami", clock: "24" });
  });

  it("aren't written again by the window that took them over", async () => {
    const desk = open();
    const picture = open();
    tell(desk, picture);
    desk.app.setState({ place: "Tulsa" });
    await told();
    const tab = open();
    tab.app.setState({ place: "Miami" });
    // What the picture changes itself is all it saves.
    picture.app.setState({ clock: "12" });
    expect(stored("app")).toEqual({ place: "Miami", clock: "12" });
  });

  it("are all there in a picture that opens", () => {
    const desk = open();
    desk.app.setState({ place: "Tulsa" });
    open().app.setState({ place: "Miami" });
    const picture = open();
    expect(picture.app.getState().place).toBe("Miami");
    for (const { key, state } of desk.saved.all()) picture.saved.take(key, structuredClone(state));
    expect(picture.app.getState().place).toBe("Tulsa");
    expect(stored("app").place).toBe("Miami");
  });

  it("keep the panels as they were changed in the picture's window", async () => {
    const desk = open();
    const picture = open();
    tell(picture, desk, ["pro"]);
    picture.pro.setState({ layout: "1x2" });
    await told();
    expect(desk.pro.getState().layout).toBe("1x2");
    // The next picture gets them from the controls.
    expect(desk.saved.all()).toContainEqual({ key: "pro", state: { layout: "1x2" } });
  });

  it("don't tell each other forever", async () => {
    const desk = open();
    const picture = open();
    const toDesk = tell(picture, desk, ["pro"]);
    const toPicture = tell(desk, picture);
    picture.pro.setState({ layout: "1x2" });
    await told();
    expect(toDesk).toHaveBeenCalledTimes(1);
    expect(toPicture).not.toHaveBeenCalled();
    desk.pro.setState({ layout: "3x3" });
    await told();
    expect(picture.pro.getState().layout).toBe("3x3");
    expect(toDesk).toHaveBeenCalledTimes(1);
  });

  it("are read from storage when the other window has an older version of the page open", () => {
    const desk = open();
    const picture = open();
    desk.app.setState({ clock: "24" });
    picture.saved.take("app", undefined);
    expect(picture.app.getState().clock).toBe("24");
  });

  it("are only taken where they're known", () => {
    expect(() => open().saved.take("constructor", {})).not.toThrow();
  });
});
