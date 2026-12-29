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

  // As a browser does it that opens all its tabs again after a restart.
  it("never saves the defaults over what's stored when another tab saves while this one is opening", async () => {
    vi.stubGlobal("navigator", { languages: ["en-US"], language: "en-US" });
    const first = await appTab();
    first.app.getState().setLocation({ name: "Oroville, CA", lat: 39.51, lon: -121.56, source: "search" });
    const alerts = await tab();
    alerts.getState().addPlace({ name: "Denver", lat: 39.74, lon: -104.99 });
    const { app: other } = await appTab();

    vi.resetModules();
    page = new EventTarget();
    vi.stubGlobal("window", page);
    const { useAppStore: opening } = await import("./app-store");
    const { useAlertsStore: openingAlerts } = await import("./alerts-store");
    other.getState().setClock("24");
    alerts.getState().setSettings({ level: "all" });
    const before = new Map(saved);
    page.dispatchEvent(Object.assign(new Event("storage"), { key: first.key }));
    heard();
    expect(saved).toEqual(before);
    // Nor may anything else save them before they were read.
    opening.setState({ clock: "12" });
    openingAlerts.getState().setSettings({ level: "warnings" });
    expect(saved).toEqual(before);

    await opening.persist.rehydrate();
    await openingAlerts.persist.rehydrate();
    expect(opening.getState()).toMatchObject({ location: { name: "Oroville, CA" }, clock: "24", placeAsked: true });
    expect(openingAlerts.getState()).toMatchObject({ settings: { level: "all" }, places: [{ name: "Denver" }] });
    // From here on it saves and follows like any tab.
    opening.getState().setTheme("dark");
    other.getState().setClock("12");
    page.dispatchEvent(Object.assign(new Event("storage"), { key: first.key }));
    expect(opening.getState().clock).toBe("12");
    expect(read(first.key)).toMatchObject({ location: { name: "Oroville, CA" }, theme: "dark", clock: "12" });
  });

  it("saves the first choice of somebody new, and over settings that can't be read", async () => {
    for (const was of [undefined, "{broken"]) {
      saved.clear();
      const key = (await appTab()).key;
      saved.clear();
      if (was) saved.set(key, was);
      const { app } = await appTab();
      app.getState().setLocation({ name: "Tulsa", lat: 36.15, lon: -95.99, source: "search" });
      expect(read(key)).toMatchObject({ location: { name: "Tulsa" } });
    }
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
    const full = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    one.getState().addPlace({ name: "Tulsa", lat: 36.15, lon: -95.99 });
    expect(one.getState().places).toHaveLength(2);
    full.mockRestore();
    expect(stored().places).toHaveLength(1);
    one.getState().setSettings({ level: "all" });
    expect(stored().places.map((p) => p.name)).toEqual(["Denver", "Tulsa"]);
    saved.set(KEY, "{");
    one.getState().setSettings({ level: "warnings" });
    expect(stored()).toMatchObject({ settings: { level: "warnings" }, places: [{ name: "Denver" }, { name: "Tulsa" }] });
  });
});

describe("a device without room", () => {
  /** A storage that holds this many characters, as the browser's does: what's in it are its own properties. */
  const room = (most: number, had: Record<string, string> = {}) => {
    const box = Object.assign(Object.create({
      getItem: (k: string) => box[k] ?? null,
      setItem: (k: string, v: string) => {
        const used = Object.entries(box).reduce((n, [key, text]) => n + (key === k ? 0 : key.length + text.length), k.length + v.length);
        if (used > most) throw new DOMException("No room", "QuotaExceededError");
        box[k] = v;
      },
      removeItem: (k: string) => void delete box[k],
    }) as Record<string, string>, had);
    vi.stubGlobal("localStorage", box);
    vi.stubGlobal("navigator", { languages: ["en-US"], language: "en-US" });
    vi.resetModules();
    return box;
  };

  it("doesn't take the page down that changes a setting, whichever it is", async () => {
    const box = room(100, { other: "x".repeat(95) });
    const { useAppStore: app } = await import("./app-store");
    const { useDrawStore: draw } = await import("./draw-store");
    const { useProStore: pro } = await import("./pro-store");
    const { useScenePictures: scenes } = await import("./scene-pictures-store");
    const { useGisStore: gis } = await import("./gis-store");
    // Radar does this as it opens.
    app.setState({ cellAsked: null });
    app.getState().setTheme("dark");
    draw.getState().setWidth(4);
    pro.getState().setDealias(false);
    scenes.getState().setPicture("a", "data:image/jpeg;base64,x", [{ id: "a" }] as never);
    expect([app.getState().theme, draw.getState().width, pro.getState().dealias, Object.keys(scenes.getState().pictures)]).toEqual(["dark", 4, false, ["a"]]);
    expect(() => gis.getState().add({ name: "Mine" } as never, "a file")).toThrow("no-room");
    expect(Object.keys(box)).toEqual(["other"]);
  });

  it("gives up the app's copies for a setting, the forecast's last", async () => {
    const box = room(3_000, { "stormcentral:feed:rivers": "x".repeat(1_500), "stormcentral:queries": "x".repeat(1_000), mine: "x".repeat(300) });
    const { saveHere } = await import("@/lib/make-room");
    saveHere("a", "x".repeat(400));
    expect(Object.keys(box)).toEqual(["stormcentral:queries", "mine", "a"]);
    saveHere("b", "x".repeat(2_000));
    expect(Object.keys(box)).toEqual(["mine", "a", "b"]);
    expect(() => saveHere("c", "x".repeat(2_000))).toThrow("No room");
    expect(Object.keys(box)).toEqual(["mine", "a", "b"]);
  });
});

describe("a browser that can't read its own storage (a damaged file)", () => {
  const theirs = JSON.stringify({ state: { location: { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }, mode: "daily" }, version: 1 });
  const damaged = () =>
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("The file is damaged", "NS_ERROR_FILE_CORRUPTED");
      },
      setItem: (k: string, v: string) => void saved.set(k, v),
      removeItem: (k: string) => void saved.delete(k),
    });

  it("counts its settings as read, or no page and no warning is ever drawn, and keeps what lies there for another day", async () => {
    damaged();
    vi.stubGlobal("window", Object.assign(page, { localStorage, location: { search: "" } }));
    const { app, key } = await appTab();
    saved.set(key, theirs);
    // Without it, no page is drawn at all.
    expect(app.getState().hydrated).toBe(true);
    app.getState().setLocation({ lat: 35.2226, lon: -97.4395, name: "Norman, OK", source: "search" });
    expect(app.getState().location.name).toBe("Norman, OK");
    expect(saved.get(key)).toBe(theirs);
  });

  it("doesn't stop the app's own code from starting", async () => {
    damaged();
    vi.stubGlobal("window", Object.assign(page, { localStorage, location: { search: "" } }));
    vi.resetModules();
    const { restoreAll } = await import("@/app/providers");
    const { useAppStore: app } = await import("./app-store");
    const { useAlertsStore: alerts } = await import("./alerts-store");
    expect(() => restoreAll()).not.toThrow();
    expect([app, alerts].map((s) => s.getState().hydrated)).toEqual([true, true]);
  });
});
