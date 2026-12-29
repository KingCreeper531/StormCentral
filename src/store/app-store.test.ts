import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});
vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage }));
const { UNIT_PRESETS } = await import("@/lib/weather/units");
const { APP_STORE_KEY, DEFAULT_LOCATION, DEFAULT_RADAR, normalizeRadar, useAppStore } = await import("./app-store");
const radar = () => useAppStore.getState().radar;
const set = (r: Parameters<ReturnType<typeof useAppStore.getState>["setRadar"]>[0]) => useAppStore.getState().setRadar(r);

describe("a link to the Pro workspace", () => {
  it("opens the radar and remembers why while Professional mode is off", () => {
    useAppStore.setState({ mode: "daily", professional: false, proAsked: false });
    useAppStore.getState().setMode("professional");
    expect(useAppStore.getState()).toMatchObject({ mode: "severe", proAsked: true });
    useAppStore.getState().setProfessional(true);
    useAppStore.getState().setMode("professional");
    expect(useAppStore.getState()).toMatchObject({ mode: "professional", proAsked: false });
  });
});

describe("radar settings that need another one", () => {
  beforeEach(() => useAppStore.setState({ radar: DEFAULT_RADAR }));

  it("turns warnings on with the storm tracks, and leaves them on after", () => {
    set({ showWarnings: false, showTracks: false });
    set({ showTracks: true });
    expect(radar()).toMatchObject({ showTracks: true, showWarnings: true });
    set({ showTracks: false });
    expect(radar().showWarnings).toBe(true);
  });

  it("keeps the tracks waiting when only the warnings go off", () => {
    set({ showWarnings: false });
    expect(radar()).toMatchObject({ showTracks: true, showWarnings: false });
  });

  it("goes to reflectivity for the next hour, and to the mosaic for the next six", () => {
    set({ nowcast: false, future: false, source: "site", site: "KSRX", family: "velocity" });
    set({ nowcast: true });
    expect(radar()).toMatchObject({ source: "site", site: "KSRX", family: "reflectivity" });
    set({ family: "velocity" });
    set({ future: true });
    expect(radar()).toMatchObject({ source: "mosaic", site: "KSRX", family: "reflectivity", nowcast: true });
  });

  it("lets a person pick a radar or velocity while those are on", () => {
    set({ source: "site", family: "velocity" });
    expect(radar()).toMatchObject({ source: "site", family: "velocity", nowcast: true, future: true });
  });
});

describe("the switch for radar-detected rotation", () => {
  it("is on, also for settings saved before it was there", () => {
    expect(DEFAULT_RADAR.showTvs).toBe(true);
    const { showTvs, ...old } = { ...DEFAULT_RADAR, showCells: false };
    expect(showTvs).toBe(true);
    expect(normalizeRadar(old as typeof DEFAULT_RADAR)).toMatchObject({ showCells: false, showTvs: true });
  });

  it("stays off once someone switches it off, apart from the storm dots", () => {
    set({ showTvs: false });
    expect(normalizeRadar(radar())).toMatchObject({ showTvs: false, showCells: DEFAULT_RADAR.showCells });
  });
});

describe("saved settings this version can't read", () => {
  const load = async (state: object) => {
    saved.set("stormcentral:v1", JSON.stringify({ version: 1, state }));
    await useAppStore.persist.rehydrate();
    return useAppStore.getState();
  };

  it("gives whoever had picked a source that's gone the best match, and says so until they've seen it", async () => {
    useAppStore.setState({ forecastSource: "auto", sourceGone: null });
    expect(await load({ forecastSource: "jma" })).toMatchObject({ forecastSource: "auto", sourceGone: "JMA" });
    // The next visit, before they've tapped OK.
    expect(await load({ forecastSource: "auto", sourceGone: "JMA" })).toMatchObject({ forecastSource: "auto", sourceGone: "JMA" });
    await load({ forecastSource: "jma" });
    useAppStore.getState().forgetSourceGone();
    expect(useAppStore.getState().sourceGone).toBeNull();
    // Gone from what's saved too, or the next visit would say it again.
    expect(JSON.parse(saved.get("stormcentral:v1")!).state).toMatchObject({ forecastSource: "auto", sourceGone: null });
    expect(await load({ forecastSource: "ecmwf" })).toMatchObject({ forecastSource: "ecmwf", sourceGone: null });
    // One that an older app on the same account still has comes in while another is picked: at once as on the next visit.
    useAppStore.setState({ forecastSource: "icon", sourceGone: null });
    expect(await load({ forecastSource: "jma" })).toMatchObject({ forecastSource: "auto", sourceGone: "JMA" });
    // Picking another one answers it too.
    await load({ forecastSource: "noaa_ai" });
    useAppStore.getState().setForecastSource("icon");
    expect(useAppStore.getState()).toMatchObject({ forecastSource: "icon", sourceGone: null });
  });

  it("opens on the last good place when the saved one isn't a place", async () => {
    useAppStore.setState({ location: DEFAULT_LOCATION });
    for (const location of [null, "Tulsa", { lat: null, lon: "x", name: 5 }, { lat: 36.1, lon: -95.9 }, { lat: 999, lon: 0, name: "Nowhere" }]) {
      expect((await load({ location })).location).toEqual(DEFAULT_LOCATION);
    }
    const tulsa = { lat: 36.15, lon: -95.99, name: "Tulsa, OK", source: "search" };
    expect((await load({ location: tulsa })).location).toEqual(tulsa);
  });

  it("keeps the units it knows and replaces the ones it doesn't", async () => {
    useAppStore.setState({ units: { ...UNIT_PRESETS.imperial } });
    expect((await load({ units: { temp: "K", wind: 7, pressure: "hPa" } })).units).toEqual({ ...UNIT_PRESETS.imperial, pressure: "hPa" });
  });

  it("falls back for a radar, drone or air choice that doesn't exist", async () => {
    useAppStore.setState({ radar: DEFAULT_RADAR });
    const s = await load({
      airLayer: "o3",
      drone: { profileId: 3, altitudeM: "high" },
      radar: { family: "nope", tilt: 9, frames: "x", speed: 99, opacity: null, history: "9h", satellite: "none", warningsView: "grid", showCells: false },
    });
    expect(s.airLayer).toBe("us_aqi");
    expect(s.drone).toEqual({ profileId: "sub250", altitudeM: 120 });
    expect(s.radar).toEqual({ ...DEFAULT_RADAR, showCells: false });
  });
});

describe("the satellite map in color or in black and white", () => {
  const open = async (saved: object, panes?: object[]) => {
    if (panes) localStorage.setItem("stormcentral:pro", JSON.stringify({ state: { panes }, version: 1 }));
    localStorage.setItem("stormcentral:v1", JSON.stringify({ state: { radar: saved }, version: 1 }));
    await useAppStore.persist.rehydrate();
    localStorage.removeItem("stormcentral:pro");
    return radar().photos;
  };
  beforeEach(() => useAppStore.setState({ radar: DEFAULT_RADAR }));

  it("starts in black and white", async () => {
    expect(DEFAULT_RADAR.photos).toBe("gray");
    expect(await open({ satelliteMap: false })).toBe("gray");
    set({ satelliteMap: true });
    expect(radar().photos).toBe("gray");
    // Saved now, with the choice: on the next visit it isn't taken for a map from before.
    const saved = JSON.parse(localStorage.getItem("stormcentral:v1")!).state.radar;
    expect(await open(saved)).toBe("gray");
  });

  it("stays in color for who had it on before there was a choice", async () => {
    expect(await open({ satelliteMap: true })).toBe("color");
    useAppStore.setState({ radar: DEFAULT_RADAR });
    expect(await open({ satelliteMap: false }, [{ satelliteMap: false }, { satelliteMap: true }])).toBe("color");
    set({ photos: "gray" });
    expect(radar()).toMatchObject({ photos: "gray" });
  });
});

it("keeps the chosen signs while there are no lists of places yet, so they're there when the lists are", () => {
  expect(normalizeRadar(DEFAULT_RADAR).placeSigns).toEqual(["hospital", "airport", "school"]);
  expect(normalizeRadar({ ...DEFAULT_RADAR, placeSigns: ["care", "bridge"] as never }).placeSigns).toEqual(["care"]);
  // Hospitals switched off stay off.
  expect(normalizeRadar({ ...DEFAULT_RADAR, placeSigns: ["airport", "school"] }).placeSigns).toEqual(["airport", "school"]);
});

it("shows hospitals to who has the app already: airports and schools were saved for them before there was a choice", () => {
  const { placeSigns, ...before } = DEFAULT_RADAR;
  expect(placeSigns).toHaveLength(3);
  expect(normalizeRadar({ ...before, signs: ["airport", "school"] } as never).placeSigns).toEqual(["hospital", "airport", "school"]);
});

describe("where they live, asked once", () => {
  const start = async (state: object | null) => {
    saved.clear();
    useAppStore.setState({ placeAsked: false, location: DEFAULT_LOCATION });
    saved.clear();
    if (state) saved.set(APP_STORE_KEY, JSON.stringify({ state, version: 1 }));
    await useAppStore.persist.rehydrate();
    return useAppStore.getState().placeAsked;
  };
  const tulsa = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" };

  it("counts as answered once a place is chosen, also after a link goes somewhere else", () => {
    useAppStore.setState({ placeAsked: false });
    useAppStore.getState().setLocation({ ...tulsa, source: "url" });
    expect(useAppStore.getState().placeAsked).toBe(false);
    useAppStore.getState().setLocation({ ...tulsa, source: "search" });
    useAppStore.getState().setLocation({ ...tulsa, source: "url" });
    expect(useAppStore.getState().placeAsked).toBe(true);
  });

  it("remembers the answer, and that someone chose a place before there was a question", async () => {
    vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
    expect(await start({ location: { ...tulsa, source: "default" }, placeAsked: true })).toBe(true);
    expect(await start({ location: { ...tulsa, source: "gps" } })).toBe(true);
    expect(await start({ location: { ...tulsa, source: "default" } })).toBe(false);
  });
});

describe("a browser that can't save anything", () => {
  it.each([
    ["the first visit", null],
    ["a later one", { location: { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" } }],
  ])("opens all the same on %s: until the settings count as read, much stays hidden", async (_, state) => {
    saved.clear();
    if (state) saved.set(APP_STORE_KEY, JSON.stringify({ state, version: 1 }));
    useAppStore.setState({ hydrated: false, location: DEFAULT_LOCATION });
    if (!state) saved.clear(); // The line above saved something.
    const full = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("No room", "QuotaExceededError");
    });
    // Not awaited: when it fails, zustand's answer never comes.
    void useAppStore.persist.rehydrate();
    full.mockRestore();
    expect(useAppStore.getState()).toMatchObject({ hydrated: true, location: { name: state ? "Tulsa, OK" : DEFAULT_LOCATION.name } });
  });
});

describe("a browser that can't read its own storage", () => {
  it("opens all the same, with the defaults", () => {
    useAppStore.setState({ hydrated: false, location: DEFAULT_LOCATION });
    const broken = vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new DOMException("The file is damaged", "NS_ERROR_FILE_CORRUPTED");
    });
    void useAppStore.persist.rehydrate();
    broken.mockRestore();
    expect(useAppStore.getState()).toMatchObject({ hydrated: true, location: { name: DEFAULT_LOCATION.name } });
  });
});
