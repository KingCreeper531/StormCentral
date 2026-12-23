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
});
