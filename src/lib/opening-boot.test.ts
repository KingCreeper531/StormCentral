import { getVersion } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { STORM_CELLS_PATH, stormReportsPath } from "./early";
import { alertsFeed, pointAlertsUrl } from "./feeds/alerts";
import { setUpstreamTransport } from "./feeds/upstream";
import { withBasemapKey } from "./map/basemap-key";
import { basemapUrl, DEFAULT_MAP_STYLE, GROUNDS, groundOf, mapWorkerUrl, resolveBasemap, TERRAIN_SOURCE } from "./map/style";
import { LSR_HOURS } from "./nearby-reports";
import { LOWER_48, openingBootScript } from "./opening-boot";
import { areaAt } from "./radar/areas";
import { frameBudget, listMinutes } from "./radar/frames";
import { noaaLayerFor, noaaTilesUsable, noaaTimesPath } from "./radar/noaa";
import { openingMode } from "@/modes/ahead";
import { BROWSER_FEED } from "./api/http";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" };

/** Runs the script as the page's head would, and lets the page load; `state` is what the app saved. */
function boot(o: { search?: string; path?: string; state?: Record<string, unknown> | null; map?: Record<string, unknown>; theme?: string; deviceMemory?: number; ask?: boolean; basemapKey?: string; /** The window, in px. */ width?: number; /** What happens before the page has loaded. */ meanwhile?: (early: Record<string, unknown>) => void } = {}) {
  const saved: Record<string, string> = {};
  if (o.state) saved["stormcentral:v1"] = JSON.stringify({ state: o.state, version: 1 });
  if (o.map) saved["stormcentral:map-style:v1"] = JSON.stringify({ state: { style: o.map } });
  const vars: Record<string, string> = {};
  const root = { dataset: { theme: o.theme ?? "dark" } as Record<string, string>, style: { setProperty: (k: string, v: string) => (vars[k] = v) } };
  const links: { href?: string }[] = [];
  const document = { documentElement: root, head: { appendChild: (l: object) => links.push(l) }, createElement: () => ({}) };
  const window: { __early?: Record<string, unknown> } = {};
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetch = (url: string, init?: RequestInit) => (asked.push({ url, init }), Promise.resolve(new Response("{}")));
  const loaded: (() => void)[] = [];
  new Function("localStorage", "window", "document", "location", "navigator", "fetch", "matchMedia", "addEventListener", openingBootScript({ ask: o.ask ?? true, basemapKey: o.basemapKey }))(
    { getItem: (k: string) => saved[k] ?? null },
    window,
    document,
    { pathname: o.path ?? "/", search: o.search ?? "" },
    { deviceMemory: o.deviceMemory },
    fetch,
    (q: string) => ({ matches: (o.width ?? 390) >= Number(/^\(min-width: (\d+)px\)$/.exec(q)![1]) }),
    (type: string, f: () => void) => type === "load" && loaded.push(f),
  );
  const first = asked.map((a) => a.url);
  o.meanwhile?.(window.__early!);
  for (const f of loaded) f();
  return { opening: root.dataset.opening, ground: vars["--map-ground"], place: vars["--opening-place"] && JSON.parse(vars["--opening-place"]), asked: asked.map((a) => a.url), first, init: (url: string) => asked.find((a) => a.url === url)?.init, early: Object.keys(window.__early ?? {}), links: links.map((l) => l.href) };
}

describe("the head's opening script", () => {
  it("knows the mode the app is about to open, as modes/ahead does", () => {
    const states = [null, { mode: "severe" }, { mode: "professional" }, { mode: "professional", professional: true }, { mode: "nonsense" }, { mode: "drone" }];
    for (const state of states)
      for (const search of ["", "?mode=severe", "?mode=air", "?mode=professional", "?mode=toString"])
        expect(boot({ state, search }).opening).toBe(openingMode(search, state && JSON.stringify({ state })));
    // Other pages have nothing to open.
    expect(boot({ path: "/settings", state: { mode: "severe" } })).toMatchObject({ opening: undefined, asked: [] });
  });

  it("names the place that's in the address, else the saved one", () => {
    expect(boot().place).toBe("Norman, OK");
    expect(boot({ state: { location: TULSA } }).place).toBe("Tulsa, OK");
    expect(boot({ state: { location: TULSA }, search: "?lat=30.4383&lon=-84.2807&name=Tallahassee%2C+FL" }).place).toBe("Tallahassee, FL");
    expect(boot({ state: { location: TULSA }, search: "?lat=30.4383&lon=-84.2807" }).place).toBe("30.44, -84.28");
    // The same place under another name, as hooks/use-url-sync has it: the saved one stays.
    expect(boot({ state: { location: TULSA }, search: "?lat=36.1540&lon=-95.9928&name=x" }).place).toBe("Tulsa, OK");
    expect(boot({ state: { location: TULSA }, search: "?lat=99&lon=0&name=x" }).place).toBe("Tulsa, OK");
    // Its words come with the language.
    expect(boot({ state: { location: { ...TULSA, name: "My location" } } }).place).toBe(" ");
  });

  it("gives the map's area the colour the map will have", () => {
    const radar = { search: "?mode=severe" };
    expect(boot({ ...radar, theme: "light" }).ground).toBe(GROUNDS.light);
    expect(boot({ ...radar, map: { basemap: "auto" } }).ground).toBe(GROUNDS.dark);
    expect(boot({ ...radar, map: { basemap: "streets" } }).ground).toBe(GROUNDS.streets);
    expect(boot({ ...radar, map: { basemap: "light", land: "#112233" } }).ground).toBe(groundOf("light", { ...DEFAULT_MAP_STYLE, land: "#112233" }));
    expect(boot({ search: "?mode=air" }).ground).toBeUndefined();
  });

  it("asks for what the radar needs at the very addresses the app asks for", async () => {
    const early = boot({ search: "?mode=severe", state: { location: TULSA } });
    // The map's worker is only loaded ahead: the browser keeps it.
    const worker = mapWorkerUrl(getVersion());
    expect([...early.early, worker].sort()).toEqual([...early.asked].sort());

    // The warnings of the country and of the place: what the feeds ask the NWS for.
    const upstream: { url: string; accept?: string }[] = [];
    setUpstreamTransport(async (url, req) => (upstream.push({ url, accept: req.headers.Accept }), { features: [] }));
    await alertsFeed.load(new URLSearchParams("scope=national"));
    // As hooks/queries rounds a spot for its warnings: to three decimals.
    await alertsFeed.load(new URLSearchParams({ lat: TULSA.lat.toFixed(3), lon: TULSA.lon.toFixed(3) }));
    // The check for NOAA's pictures.
    const checks: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (checks.push(url), new Response("", { headers: { "content-type": "image/png" } })));
    await noaaTilesUsable();
    vi.unstubAllGlobals();

    expect(new Set(early.asked)).toEqual(
      new Set([worker, ...upstream.map((u) => u.url), ...checks, "/api/hazards?sources=nws", stormReportsPath(LSR_HOURS), STORM_CELLS_PATH, noaaTimesPath(noaaLayerFor(null, "N0Q")!, listMinutes(12, 0)), basemapUrl(resolveBasemap("auto", "dark"))]),
    );
    expect(BROWSER_FEED.test("/api/hazards?sources=nws")).toBe(true);
    for (const u of upstream) expect((early.init(u.url)?.headers as Record<string, string>).Accept).toBe(u.accept);
  });

  it("asks for the place's warnings in every mode, at the very spot the app asks for", () => {
    const at = (lat: number, lon: number) => pointAlertsUrl(`${lat.toFixed(3)},${lon.toFixed(3)}`);
    const location = { lat: 35.4676, lon: -97.5164, name: "Oklahoma City, OK" };
    for (const mode of ["daily", "drone", "angler", "air", "professional"]) expect(boot({ state: { mode, professional: true, location } }).asked).toEqual([at(35.468, -97.516)]);
    expect(boot({ search: "?mode=severe", state: { location } }).first).toContain(at(35.468, -97.516));
    expect(boot({ search: "?lat=36.1512&lon=-95.9937&name=Tulsa", state: { location } }).asked).toEqual([at(36.151, -95.994)]);
    expect(boot({ ask: false }).asked).toEqual([]);
  });

  it("leaves the line to the app's code first: what's big is asked for once the page has loaded", () => {
    const big = [mapWorkerUrl(getVersion()), "/api/hazards?sources=nws", stormReportsPath(LSR_HOURS), STORM_CELLS_PATH];
    const { first, asked } = boot({ search: "?mode=severe", state: { location: TULSA } });
    expect(first.filter((u) => big.includes(u))).toEqual([]);
    expect(first.filter((u) => u.includes("api.weather.gov"))).toHaveLength(2);
    expect(asked.slice(first.length).sort()).toEqual([...big].sort());

    // An app that was quicker than that has asked for them itself.
    const quicker = boot({ search: "?mode=severe", meanwhile: (early) => delete early["/api/hazards?sources=nws"] });
    expect(quicker.asked).not.toContain("/api/hazards?sources=nws");
    expect(quicker.asked).toContain(STORM_CELLS_PATH);
  });

  it("asks right away for what decides the panel's first tab, where that's open from the start", () => {
    const search = "?mode=severe";
    const tab = [stormReportsPath(LSR_HOURS), STORM_CELLS_PATH];
    const [phone, pc] = [boot({ search }), boot({ search, width: 768 })];
    for (const url of tab) {
      expect(phone.first).not.toContain(url);
      expect(pc.first).toContain(url);
      expect(pc.init(url)?.priority).toBe("low");
      expect(pc.asked.filter((u) => u === url)).toHaveLength(1);
    }
    expect(pc.first).not.toContain("/api/hazards?sources=nws");
    expect(boot({ search, width: 1440, state: { radar: { showCells: false, showTvs: false } } }).asked).not.toContain(STORM_CELLS_PATH);
  });

  it("goes by the settings: the loop's length, the basemap, what's switched off", () => {
    const list = (o: Parameters<typeof boot>[0]) => boot({ search: "?mode=severe", ...o }).asked.find((u) => u.startsWith("/api/radar/noaa"));
    const mosaic = noaaLayerFor(null, "N0Q")!;
    for (const deviceMemory of [undefined, 2, 4, 8])
      for (const frames of [6, 12, 24]) expect(list({ deviceMemory, state: { radar: { frames } } })).toBe(noaaTimesPath(mosaic, listMinutes(Math.min(frames, frameBudget(deviceMemory)), 0)));
    expect(list({ state: { radar: { frames: 12, history: "2h" } } })).toBe(noaaTimesPath(mosaic, listMinutes(12, 120)));
    expect(list({ state: { radar: { frames: 12, history: "4h" } } })).toBe(noaaTimesPath(mosaic, listMinutes(12, 240)));
    // One radar's own scans have another list.
    expect(list({ state: { radar: { source: "site" } } })).toBeUndefined();

    const style = (o: Parameters<typeof boot>[0]) => boot({ search: "?mode=severe", ...o }).asked.find((u) => u.endsWith("style.json"));
    expect(style({ theme: "light" })).toBe(basemapUrl("light"));
    expect(style({ theme: "light", map: { basemap: "dark" } })).toBe(basemapUrl("dark"));
    expect(style({ map: { basemap: "streets" } })).toBe(basemapUrl("streets"));

    expect(boot({ search: "?mode=severe", state: { radar: { showWarnings: false } } }).asked.join()).not.toMatch(/hazards|&event=/);
    expect(boot({ search: "?mode=severe", state: { radar: { alertKinds: [] } } }).asked.join()).not.toMatch(/hazards/);

    // The storms' dots and the rotation triangles come from one list.
    const cells = (radar: Record<string, unknown>) => boot({ search: "?mode=severe", state: { radar } }).asked.includes(STORM_CELLS_PATH);
    expect([cells({}), cells({ showCells: false }), cells({ showTvs: false }), cells({ showCells: false, showTvs: false })]).toEqual([true, true, true, false]);
  });

  it("asks for the lower 48's radar only for places that have it: others have a picture of their own, or none", () => {
    const at = (lat: number, lon: number) => boot({ search: `?mode=severe&lat=${lat}&lon=${lon}&name=x` }).asked;
    const list = noaaTimesPath(noaaLayerFor(null, "N0Q")!, listMinutes(12, 0));
    expect(at(24.56, -81.78)).toContain(list); // Key West
    for (const [lat, lon] of [[61.22, -149.9], [55.34, -131.65], [21.31, -157.86], [18.47, -66.11], [13.44, 144.79], [51.5, -0.12]] as const) {
      expect(at(lat, lon).filter((u) => u.includes("/api/radar/noaa") || u.includes("opengeo.ncep.noaa.gov"))).toEqual([]);
    }
    const [w, s, e, n] = LOWER_48;
    for (let lat = s; lat <= n; lat++) for (let lon = w; lon <= e; lon++) expect([null, "conus"]).toContain(areaAt({ lat, lon }));
  });

  it("puts the base map's key on its address, as the map does", () => {
    expect(boot({ search: "?mode=severe", basemapKey: "k1" }).asked).toContain(withBasemapKey(basemapUrl(resolveBasemap("auto", "dark")), "k1"));
  });

  it("opens the way to the terrain's server for someone who has terrain on", () => {
    const hosts = (map?: Record<string, unknown>) => boot({ search: "?mode=severe", map }).links;
    expect(hosts()).toEqual(["https://tiles.basemaps.cartocdn.com"]);
    expect(hosts({ hillshade: 0 })).toEqual(["https://tiles.basemaps.cartocdn.com"]);
    expect(hosts({ hillshade: 0.6 })).toEqual(["https://tiles.basemaps.cartocdn.com", new URL(TERRAIN_SOURCE.tiles[0]).origin]);
  });

  it("asks for nothing when looking back, or where the app has no server", () => {
    expect(boot({ search: "?mode=severe&at=2011-04-27T22:10Z" }).asked).toEqual([]);
    expect(boot({ search: "?mode=severe", ask: false })).toMatchObject({ opening: "severe", asked: [] });
  });
});
