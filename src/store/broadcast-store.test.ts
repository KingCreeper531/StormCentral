import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOOK } from "@/lib/broadcast/look";

const KEY = "stormcentral:broadcast:v1";
const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});

/** The store of a page that opens with `state` saved. */
async function opened(state?: object) {
  vi.resetModules();
  saved.clear();
  if (state) saved.set(KEY, JSON.stringify({ state, version: 1 }));
  return (await import("./broadcast-store")).useBroadcastStore;
}

/** What Broadcast mode saved until December 2026, untouched. */
const OLD = {
  name: "Storm Central",
  tagline: "Radar · Warnings",
  logo: null,
  accent: "#e5162b",
  live: true,
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
  scenes: [],
  tourSeconds: 15,
  look: { lowerBg: "#0e1424", lowerOpacity: 0.86, lowerText: "#f4f6fb", lowerSquare: false, tickerBg: "#050810", tickerText: "#e8ecf4", tickerSpeed: "normal", tickerCodes: true },
  boot: false,
  proView: false,
};

describe("broadcast settings", () => {
  beforeEach(() => vi.resetModules());

  it("open untouched ones in the new look, without the old red", async () => {
    const s = (await opened(OLD)).getState();
    expect(s).toMatchObject({ accent: "#1d3055", tagline: "Radar and warnings", look: DEFAULT_LOOK, format: "auto" });
    expect(s.parts).toEqual({ bug: true, clock: true, counts: true, lower: true, ticker: true, path: true, drawing: true });
    // The same as a first visit.
    const first = (await opened()).getState();
    expect(first).toMatchObject({ accent: s.accent, tagline: s.tagline, look: s.look, parts: s.parts });
  });

  it("keep everything someone chose", async () => {
    const scenes = [{ id: "a", name: "Home", lat: 35, lon: -97, zoom: 8 }];
    const logo = "data:image/png;base64,AAAA";
    const mine = { ...OLD, name: "Dry Creek Weather", tagline: "Ohio Valley", accent: "#78B400", logo, live: false, scenes, tourSeconds: 30, boot: true, proView: true, parts: { ...OLD.parts, clock: false }, look: { ...OLD.look, lowerTitle: "Coverage", lowerSize: "l" } };
    const s = (await opened(mine)).getState();
    expect(s).toMatchObject({ name: "Dry Creek Weather", tagline: "Ohio Valley", accent: "#78b400", logo, live: false, scenes, tourSeconds: 30, boot: true, proView: true });
    expect(s.parts).toMatchObject({ clock: false, ticker: true });
    expect(s.look).toMatchObject({ lowerTitle: "Coverage", lowerSize: "l" });
  });

  it("keep that red once someone picks it again", async () => {
    const store = await opened(OLD);
    store.getState().set({ accent: "#e5162b" });
    await store.persist.rehydrate();
    expect(store.getState().accent).toBe("#e5162b");
  });

  it("stay in the new look after a change saved over the old ones", async () => {
    const next = async () => (await opened(JSON.parse(saved.get(KEY)!).state)).getState();
    const fresh = { accent: "#1d3055", tagline: "Radar and warnings" };
    (await opened(OLD)).getState().setLook({ tickerMode: "scroll" });
    expect(await next()).toMatchObject({ ...fresh, look: { ...DEFAULT_LOOK, tickerMode: "scroll" } });
    (await opened(OLD)).getState().set({ live: false });
    expect(await next()).toMatchObject({ ...fresh, live: false, look: DEFAULT_LOOK });
  });

  it("bring the station's part back when its name, tag line or logo changes", async () => {
    const store = (await opened()).getState;
    for (const patch of [{ name: "KXYZ" }, { tagline: "Storm team" }, { logo: null }]) {
      store().setPart("bug", false);
      store().set(patch);
      expect(store().parts.bug, JSON.stringify(patch)).toBe(true);
    }
    store().setPart("bug", false);
    store().set({ tourSeconds: 30, accent: "#112233", boot: true });
    expect(store().parts.bug).toBe(false);
  });

  it("aren't put back by another tab that still has old ones", async () => {
    const one = await opened(OLD);
    vi.resetModules();
    const other = (await import("./broadcast-store")).useBroadcastStore;
    one.getState().set({ name: "Dry Creek Weather" });
    one.getState().addScene({ name: "Home", lat: 35, lon: -97, zoom: 8 });
    other.getState().setSigns({ showCells: true });
    expect(JSON.parse(saved.get(KEY)!).state).toMatchObject({ name: "Dry Creek Weather", scenes: [{ name: "Home" }], signs: { showCells: true } });
  });

  it("take a change to one part and leave the rest", async () => {
    const store = await opened();
    store.getState().set({ format: "tall" });
    store.getState().setPart("path", false);
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ format: "tall", parts: { path: false, lower: true } });
  });

  it("have switches of their own for the map's small signs, off until someone switches them on", async () => {
    const store = await opened(OLD);
    const { showTvs, ...rest } = store.getState().signs;
    expect(Object.values(rest)).toEqual([false, false, false, false, false]);
    expect(showTvs).toBe(true);
    store.getState().setSigns({ showLightning: true });
    const kept = saved.get(KEY)!;
    expect((await opened(JSON.parse(kept).state)).getState().signs).toMatchObject({ showLightning: true, showCells: false });
  });

  it("have radar-detected rotation on until someone switches it off, also with signs saved before it was there", async () => {
    const before = { showCells: true, showLightning: false, showLSR: false, showReports: false, showUnofficialWarnings: false };
    const store = await opened({ ...OLD, signs: before });
    expect(store.getState().signs).toMatchObject({ showCells: true, showTvs: true });
    store.getState().setSigns({ showTvs: false });
    expect((await opened(JSON.parse(saved.get(KEY)!).state)).getState().signs).toMatchObject({ showCells: true, showTvs: false });
  });

  it("keep that switch when another tab changes another one", async () => {
    const one = await opened();
    vi.resetModules();
    const other = (await import("./broadcast-store")).useBroadcastStore;
    one.getState().setSigns({ showTvs: false });
    other.getState().setSigns({ showLightning: true });
    expect(JSON.parse(saved.get(KEY)!).state.signs).toMatchObject({ showTvs: false, showLightning: true });
  });

  it("keep scenes in the order and with the names they're given", async () => {
    const store = await opened();
    const scene = (name: string) => ({ name, lat: 35, lon: -97, zoom: 7 });
    const [a, b, c] = ["A", "B", "C"].map((n) => store.getState().addScene(scene(n))!);
    const names = () => store.getState().scenes.map((s) => s.name).join("");
    store.getState().moveScene(c!, 0);
    expect(names()).toBe("CAB");
    store.getState().moveScene(a!, 2);
    expect(names()).toBe("CBA");
    store.getState().moveScene(a!, 3);
    expect(names()).toBe("CBA");
    store.getState().renameScene(b!, "North Platte");
    await store.persist.rehydrate();
    expect(store.getState().scenes[1]).toMatchObject({ id: b, name: "North Platte" });
    for (let i = 0; i < 9; i++) expect(store.getState().addScene(scene("x"))).not.toBeNull();
    // A full list never drops one that was there.
    expect(store.getState().addScene(scene("y"))).toBeNull();
    expect(store.getState().scenes[0]!.name).toBe("C");
  });
});
