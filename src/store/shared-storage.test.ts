import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "stormcentral:alerts:v1";
let saved: Map<string, string>;
let page: EventTarget;

beforeEach(() => {
  saved = new Map();
  page = new EventTarget();
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  vi.stubGlobal("window", page);
});
afterEach(() => vi.unstubAllGlobals());

/** The app's alert settings as one more tab holds them. */
async function tab() {
  vi.resetModules();
  const { useAlertsStore } = await import("./alerts-store");
  await useAlertsStore.persist.rehydrate();
  return useAlertsStore;
}
/** One more tab's app settings and map style. */
async function appTab() {
  vi.stubGlobal("navigator", { languages: ["en-US"], language: "en-US" });
  vi.resetModules();
  const { useAppStore: app } = await import("./app-store");
  const { useMapStyleStore: map } = await import("./map-style-store");
  await app.persist.rehydrate();
  return { app, map, key: app.persist.getOptions().name!, mapKey: map.persist.getOptions().name! };
}
const read = (key: string) => (JSON.parse(saved.get(key)!) as { state: Record<string, unknown> }).state;
const heard = () => page.dispatchEvent(Object.assign(new Event("storage"), { key: KEY }));
const stored = () => (JSON.parse(saved.get(KEY)!) as { state: { settings: { categories?: object; level: string }; places: { name: string }[] } }).state;

describe("settings with two tabs open", () => {
  it("never puts back what the other tab changed", async () => {
    const one = await tab();
    const two = await tab();
    two.getState().setSettings({ categories: { tornado: false }, level: "all" });
    // The first tab hasn't heard of it, and changes something else.
    one.getState().addPlace({ name: "Denver", lat: 39.74, lon: -104.99 });
    expect(stored().settings).toMatchObject({ categories: { tornado: false }, level: "all" });
    expect(stored().places.map((p) => p.name)).toEqual(["Denver"]);
    // Its own later changes still count.
    one.getState().setSettings({ level: "all" });
    one.getState().setSettings({ level: "warnings" });
    expect(stored().settings.level).toBe("warnings");
  });

  it("follows the other tab at once", async () => {
    const one = await tab();
    const two = await tab();
    two.getState().setSettings({ lightning: { enabled: true, radiusKm: 16 } });
    expect(one.getState().settings.lightning).toBeUndefined();
    const before = saved.get(KEY);
    heard();
    expect(one.getState().settings).toMatchObject({ lightning: { enabled: true, radiusKm: 16 }, enabled: true });
    // Nothing new to save, or the two would answer each other forever.
    expect(saved.get(KEY)).toBe(before);
  });

  it("lets each tab keep its own place while units go to all", async () => {
    vi.stubGlobal("navigator", { languages: ["en-US"], language: "en-US" });
    vi.resetModules();
    const { useAppStore } = await import("./app-store");
    await useAppStore.persist.rehydrate();
    const { location, units } = useAppStore.getState();
    const key = useAppStore.persist.getOptions().name!;
    const other = JSON.parse(saved.get(key)!) as { state: Record<string, unknown> };
    other.state = { ...other.state, units: { ...units, temp: "C" }, clock: "24", location: { ...location, name: "Paris", lat: 48.85, lon: 2.35 } };
    saved.set(key, JSON.stringify(other));
    page.dispatchEvent(Object.assign(new Event("storage"), { key }));
    expect(useAppStore.getState().units.temp).toBe("C");
    expect(useAppStore.getState().clock).toBe("24");
    expect(useAppStore.getState().location).toEqual(location);
  });

  it.each(["nothing", "older settings", "settings"])("keeps what the other tab chose however often this one saves, with %s saved before", async (before) => {
    if (before !== "nothing") {
      const { app, map, key, mapKey } = await appTab();
      app.getState().setRadiusKm(80);
      map.getState().setStyle({ labelSize: 1.2 });
      // Saved before these settings existed.
      if (before === "older settings") for (const [k, gone] of [[key, "theme"], [mapKey, "style"]] as const) saved.set(k, JSON.stringify({ state: { ...read(k), [gone]: undefined }, version: 1 }));
    }
    const one = await appTab();
    const two = await appTab();
    two.app.getState().setTheme("dark");
    two.map.getState().savePreset("My look");
    two.map.getState().setStyle({ roads: "off" });
    // The first tab doesn't follow these: they stay as they were there while it's open.
    for (const on of [true, false, true]) one.app.getState().setProfessional(on);
    for (const hillshade of [0.1, 0.2, 0.3]) one.map.getState().setStyle({ hillshade });
    expect(one.app.getState().theme).toBe("system");
    expect(read(one.key)).toMatchObject({ theme: "dark", professional: true });
    expect(read(one.mapKey)).toMatchObject({ presets: [{ name: "My look" }], style: { roads: "off", hillshade: 0.3 } });
    // Its own choice, made later, still counts.
    one.app.getState().setTheme("light");
    expect(read(one.key).theme).toBe("light");
  });

  it("keeps what it doesn't follow, also after following something else", async () => {
    const one = await appTab();
    const two = await appTab();
    two.app.getState().setTheme("dark");
    two.app.getState().setClock("24");
    page.dispatchEvent(Object.assign(new Event("storage"), { key: one.key }));
    expect(one.app.getState()).toMatchObject({ clock: "24", theme: "system" });
    for (const on of [true, false]) one.app.getState().setProfessional(on);
    expect(read(one.key)).toMatchObject({ theme: "dark", clock: "24" });
  });

  it("makes up for a save that failed, and saves over something unreadable", async () => {
    const one = await tab();
    one.getState().addPlace({ name: "Denver", lat: 39.74, lon: -104.99 });
    vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("full");
    });
    expect(() => one.getState().addPlace({ name: "Tulsa", lat: 36.15, lon: -95.99 })).toThrow("full");
    one.getState().setSettings({ level: "all" });
    expect(stored().places.map((p) => p.name)).toEqual(["Denver", "Tulsa"]);
    saved.set(KEY, "{");
    one.getState().setSettings({ level: "warnings" });
    expect(stored()).toMatchObject({ settings: { level: "warnings" }, places: [{ name: "Denver" }, { name: "Tulsa" }] });
  });
});
