import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => saved.get(k) ?? null,
  setItem: (k: string, v: string) => void saved.set(k, v),
  removeItem: (k: string) => void saved.delete(k),
});
const { DEFAULT_RADAR, normalizeRadar, useAppStore } = await import("./app-store");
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
  expect(normalizeRadar(DEFAULT_RADAR).signs).toEqual(["airport", "school"]);
  expect(normalizeRadar({ ...DEFAULT_RADAR, signs: ["care", "hospital"] }).signs).toEqual(["care"]);
});
