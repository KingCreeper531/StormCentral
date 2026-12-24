import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AirMessage, Linked } from "@/lib/broadcast/link";
import { NEW_SESSION, type AirSession } from "@/store/air-store";
import { sharedSettings } from "@/store/shared-storage";
import { connectSettings, savedStores } from "./saved-stores";

/** What one browser keeps for all of its windows. */
const disk = new Map<string, string>();
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
vi.stubGlobal("localStorage", storage);

interface Settings {
  place: string;
  clock: string;
  radar: { opacity: number; watches: boolean };
}
const DEFAULTS: Settings = { place: "Norman", clock: "auto", radar: { opacity: 80, watches: true } };

/** One window's copy of the settings: the Pro view's save all of theirs, the others' only what was changed there. */
function open() {
  const pro = create<{ layout: string }>()(persist(() => ({ layout: "2x2" }), { name: "pro", storage: createJSONStorage(() => storage) }));
  const app = create<Settings & { mode: string }>()(
    persist<Settings & { mode: string }, [], [], Settings>(
      () => ({ ...DEFAULTS, mode: "severe" }),
      sharedSettings<Settings & { mode: string }, Settings>({
        name: "app",
        partialize: ({ place, clock, radar }) => ({ place, clock, radar }),
        merge: (saved, current) => {
          const p = (saved ?? {}) as Partial<Settings>;
          return { ...current, place: p.place ?? DEFAULTS.place, clock: p.clock ?? DEFAULTS.clock, radar: { ...DEFAULTS.radar, ...p.radar } };
        },
      }),
    ),
  );
  return { pro, app, saved: savedStores({ pro, app }) };
}
type Window = ReturnType<typeof open>;
const stored = (key: string) => JSON.parse(disk.get(key) ?? "null")?.state;
/** Twice: the first timer starts before a change is even sent, so on a busy computer it can run out before the picture's own (`wait`), the second can't. */
const settled = async () => {
  for (let i = 0; i < 2; i++) await new Promise((r) => setTimeout(r, 5));
};

/** The channel all windows of the browser are on. */
let windows: { onmessage: ((e: MessageEvent) => void) | null; said: AirMessage[] }[] = [];
const channel = () => {
  const me = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    said: [] as AirMessage[],
    postMessage(data: AirMessage) {
      me.said.push(data);
      for (const c of [...windows]) if (c !== me) c.onmessage?.({ data: structuredClone(data) } as MessageEvent);
    },
    close: () => void (windows = windows.filter((c) => c !== me)),
  };
  windows.push(me);
  return me;
};
const nothing = <T,>(value: T): Linked<T> => ({ get: () => value, set: () => {}, subscribe: () => () => {} });
const closing: (() => void)[] = [];
/** Puts a window on the link, as the controls or as the picture. */
function connect(w: Window, role: "desk" | "picture") {
  const at = windows.length;
  const link = connectSettings({ role, desk: "a", session: nothing<AirSession>(NEW_SESSION), archive: nothing<{ at: number | null }>({ at: null }), channel }, w.saved, role === "picture" ? 1 : 0);
  closing.push(link.close);
  const me = windows[at]!;
  return { ...link, /** The settings it sent. */ sent: () => me.said.filter((m) => m.t === "saved").map((m) => m.key) };
}
const onAir = () => {
  const desk = open();
  const toPicture = connect(desk, "desk");
  const picture = open();
  const toDesk = connect(picture, "picture");
  return { desk, picture, toDesk, toPicture };
};

beforeEach(() => disk.clear());
afterEach(() => closing.splice(0).forEach((close) => close()));

describe("the settings in two windows", () => {
  it("are the controls' own in the picture, whatever another tab has saved", async () => {
    const { desk, picture } = onAir();
    const tab = open();
    tab.app.setState({ place: "Miami" });
    desk.app.setState({ clock: "24" });
    await settled();
    // The picture shows what the controls say, and the tab keeps its place for the next visit.
    expect(picture.app.getState()).toMatchObject({ place: "Norman", clock: "24", mode: "severe" });
    expect(stored("app")).toMatchObject({ place: "Miami", clock: "24" });
  });

  it("aren't written again by the window that took them over", async () => {
    const { desk, picture } = onAir();
    desk.app.setState({ place: "Tulsa" });
    await settled();
    const tab = open();
    tab.app.setState({ place: "Miami" });
    // What the picture changes itself is all it saves.
    picture.app.setState({ clock: "12" });
    expect(stored("app")).toMatchObject({ place: "Miami", clock: "12" });
  });

  it("are all there in a picture that opens", async () => {
    const desk = open();
    connect(desk, "desk");
    desk.app.setState({ place: "Tulsa" });
    open().app.setState({ place: "Miami" });
    const picture = open();
    expect(picture.app.getState().place).toBe("Miami");
    connect(picture, "picture");
    await settled();
    expect(picture.app.getState().place).toBe("Tulsa");
    expect(stored("app").place).toBe("Miami");
  });

  it("are the picture's in controls that reload, whatever another tab has saved", async () => {
    const { desk, picture, toPicture } = onAir();
    desk.app.setState({ place: "Culbertson" });
    await settled();
    open().app.setState({ place: "Miami" });
    toPicture.close();
    const again = open();
    expect(again.app.getState().place).toBe("Miami");
    connect(again, "desk");
    await settled();
    expect(again.app.getState().place).toBe("Culbertson");
    expect(picture.app.getState().place).toBe("Culbertson");
    // Nor with the next change.
    again.app.setState({ clock: "24" });
    await settled();
    expect(picture.app.getState()).toMatchObject({ place: "Culbertson", clock: "24" });
    expect(stored("app").place).toBe("Miami");
  });

  it("have the last change in them when the controls reload right after it", async () => {
    const { desk, picture, toPicture } = onAir();
    desk.app.setState({ place: "Culbertson" });
    await Promise.resolve();
    open().app.setState({ place: "Miami" });
    toPicture.close();
    const again = open();
    connect(again, "desk");
    expect(again.app.getState().place).toBe("Culbertson");
    await settled();
    expect(picture.app.getState().place).toBe("Culbertson");
  });

  it("keep the panels as they were changed in the picture's window", async () => {
    const { desk, picture } = onAir();
    picture.pro.setState({ layout: "1x2" });
    await settled();
    expect(desk.pro.getState().layout).toBe("1x2");
    // The next picture gets them from the controls.
    expect(desk.saved.all()).toContainEqual({ key: "pro", state: { layout: "1x2" } });
  });

  it("keep what was switched off in the picture's window through the next change in the controls", async () => {
    const { desk, picture } = onAir();
    picture.app.setState((s) => ({ radar: { ...s.radar, watches: false } }));
    await settled();
    expect(desk.app.getState().radar.watches).toBe(false);
    desk.app.setState((s) => ({ radar: { ...s.radar, opacity: 50 } }));
    await settled();
    expect(picture.app.getState().radar).toEqual({ opacity: 50, watches: false });
    expect(desk.app.getState().radar).toEqual({ opacity: 50, watches: false });
  });

  it("keep both of two changes at the same moment, one in each window", async () => {
    const { desk, picture } = onAir();
    desk.app.setState((s) => ({ radar: { ...s.radar, opacity: 50 }, clock: "24" }));
    picture.app.setState((s) => ({ radar: { ...s.radar, watches: false } }));
    desk.app.setState((s) => ({ radar: { ...s.radar, opacity: 40 } }));
    await settled();
    for (const w of [desk, picture]) expect(w.app.getState()).toMatchObject({ clock: "24", radar: { opacity: 40, watches: false } });
  });

  it("don't tell each other forever, or what isn't saved", async () => {
    const { desk, picture, toDesk, toPicture } = onAir();
    const before = toPicture.sent().length;
    picture.pro.setState({ layout: "1x2" });
    await settled();
    expect(toDesk.sent()).toEqual(["pro"]);
    desk.pro.setState({ layout: "3x3" });
    await settled();
    expect(picture.pro.getState().layout).toBe("3x3");
    desk.app.setState({ mode: "daily" });
    await settled();
    expect(toPicture.sent().slice(before)).toEqual(["pro"]);
    expect(toDesk.sent()).toEqual(["pro"]);
  });

  it("are read from storage when the other window has an older version of the page open", () => {
    const desk = open();
    const picture = open();
    desk.app.setState({ clock: "24" });
    picture.saved.take({ key: "app", state: undefined });
    expect(picture.app.getState().clock).toBe("24");
  });

  it("are only taken where they're known", () => {
    expect(() => open().saved.take({ key: "constructor", state: {} })).not.toThrow();
  });
});
