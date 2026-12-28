import { getVersion } from "maplibre-gl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LSR_HOURS, noaaTimesPath, placeAlertsPath, pointAlertsUrl, STORM_CELLS_PATH, stormReportsPath } from "./early";
import { alertsFeed } from "./feeds/alerts";
import { setUpstreamTransport } from "./feeds/upstream";
import { packsUrl } from "./hazard-packs";
import { withBasemapKey } from "./map/basemap-key";
import { basemapUrl, DEFAULT_MAP_STYLE, GROUNDS, groundOf, mapWorkerUrl, resolveBasemap, TERRAIN_SOURCE } from "./map/style";
import { translator } from "./i18n/core";
import "./i18n/all";
import { savedLang } from "./i18n/lang";
import { wordsIn } from "./loading-words";
import { LOWER_48, OPENING_ZOOM, openingBootScript } from "./opening-boot";
import { landZoom, scanTiles, tilesOn, type FlatView } from "./map/opening-picture";
import { tilePath } from "./own-map/cells";
import { MONTH_KEY } from "./own-map/address";
import { KEY as OWN_MAP_KEY, ownMapWanted } from "./own-map/switch";
import { areaAt } from "./radar/areas";
import { frameBudget, listMinutes } from "./radar/frames";
import { noaaCheckUrl, noaaFrame, noaaLayerFor, noaaTilesUsable } from "./radar/noaa";
import { openingMode } from "@/modes/ahead";
import { BROWSER_FEED } from "./api/http";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" };

/** A phone's window. */
beforeEach(() => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 844);
});

/** Runs the script as the page's head would, and says when the radar's code is in; `state` is what the app saved. */
function boot(o: { search?: string; path?: string; state?: Record<string, unknown> | null; map?: Record<string, unknown>; theme?: string; deviceMemory?: number; ask?: boolean; basemapKey?: string; maptilerKey?: string; ownMap?: { url: string; forAll: boolean }; /** Else in the browser's storage. */ saved?: Record<string, string | undefined>; /** The window, in px. */ width?: number; /** The device's languages. */ languages?: string[]; /** What happens before the page has loaded. */ meanwhile?: (early: Record<string, unknown>) => void; /** The radar's code isn't in yet. */ waits?: boolean; /** What a question is answered with, by its address; the others wait. */ answer?: (url: string) => Response | undefined } = {}) {
  const saved: Record<string, string | undefined> = { ...o.saved };
  if (o.state) saved["stormcentral:v1"] = JSON.stringify({ state: o.state, version: 1 });
  if (o.map) saved["stormcentral:map-style:v1"] = JSON.stringify({ state: { style: o.map } });
  const vars: Record<string, string> = {};
  const root = { dataset: { theme: o.theme ?? "dark" } as Record<string, string>, style: { setProperty: (k: string, v: string) => (vars[k] = v) } };
  let address: string | undefined;
  const links: { href?: string }[] = [];
  let tap: (e: object) => void = () => {};
  const document = { addEventListener: (type: string, f: typeof tap) => type === "click" && (tap = f), documentElement: root, head: { appendChild: (l: object) => links.push(l) }, createElement: () => ({}) };
  const window: { __early?: Record<string, unknown>; __earlyRest?: () => void; __ownMap?: boolean; __scan?: object; __land?: object } = {};
  const asked: { url: string; init?: RequestInit }[] = [];
  const answers: Record<string, () => void> = {};
  const fetch = (url: string, init?: RequestInit) => (asked.push({ url, init }), new Promise<Response>((ok) => {
    answers[url] = () => ok(new Response("{}"));
    const now = o.answer?.(url);
    if (now) ok(now);
  }));
  const pictures: string[] = [];
  class Picture {
    crossOrigin?: string;
    set src(url: string) {
      expect(this.crossOrigin).toBe("anonymous"); // else the map wouldn't find it in the browser's cache
      pictures.push(url);
    }
  }
  const loaded: (() => void)[] = [];
  new Function("localStorage", "window", "document", "location", "navigator", "fetch", "matchMedia", "addEventListener", "performance", "history", "Image", openingBootScript({ ask: o.ask ?? true, basemapKey: o.basemapKey, maptilerKey: o.maptilerKey, ownMap: o.ownMap }))(
    { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v) },
    window,
    document,
    { pathname: o.path ?? "/", search: o.search ?? "", hash: "#x" },
    { deviceMemory: o.deviceMemory, languages: o.languages ?? ["en-US"] },
    fetch,
    (q: string) => ({ matches: (o.width ?? 390) >= 16 * Number(/^\(min-width: (\d+)rem\)$/.exec(q)![1]) }),
    (type: string, f: () => void) => type === "load" && loaded.push(f),
    { now: () => 400 },
    { state: null, replaceState: (_: unknown, __: string, url: string) => (address = url) },
    Picture,
  );
  const first = asked.map((a) => a.url);
  o.meanwhile?.(window.__early!);
  // The page can have loaded before the app has even asked for the radar's code: that says nothing.
  const before = asked.length;
  for (const f of loaded) f();
  expect(asked).toHaveLength(before);
  if (!o.waits) window.__earlyRest?.();
  /** A tap on something in a button with this `data-mode` (null: on something else). `ready`: the app has taken over. */
  const taps = (mode: string | null, ready = false) => {
    if (ready) delete root.dataset.opening;
    tap({ target: { closest: () => mode && { dataset: { mode } } } });
    return { address, opening: root.dataset.opening, ground: vars["--map-ground"], words: vars["--opening-words"] };
  };
  return { taps, saved, pictures, window, ownMap: window.__ownMap, red: vars["--red-h"], pro: "pro" in root.dataset, opening: root.dataset.opening, words: vars["--opening-words"] && JSON.parse(vars["--opening-words"]), wordsIn: vars["--opening-words-in"], ground: vars["--map-ground"], place: vars["--opening-place"] && JSON.parse(vars["--opening-place"]), asked: asked.map((a) => a.url), /** Those and what it asks for once the storms have answered. */ all: async () => {
    answers[STORM_CELLS_PATH]?.();
    await new Promise((ok) => setTimeout(ok));
    return asked.map((a) => a.url);
  }, now: () => asked.map((a) => a.url), first, init: (url: string) => asked.find((a) => a.url === url)?.init, early: Object.keys(window.__early ?? {}), links: links.map((l) => l.href) };
}

describe("the head's opening script", () => {
  it("asks in a way that can be called off later, each question by itself", () => {
    let early: Record<string, unknown> = {};
    const page = boot({ state: { mode: "severe", location: TULSA }, meanwhile: (e) => (early = e) });
    const [mine, national] = page.first.filter((u) => u.startsWith("https://api.weather.gov/"));
    (early[mine!] as { stop: (why: string) => void }).stop("too long");
    expect(page.init(mine!)?.signal).toMatchObject({ aborted: true, reason: "too long" });
    expect(page.init(national!)?.signal?.aborted).toBe(false);
    expect(page.init(mine!)?.headers).toEqual({ Accept: "application/geo+json" });
  });

  it("gives every question what whoever takes it needs, also the one that waits for another", async () => {
    for (const width of [390, 1440]) {
      let early: Record<string, unknown> = {};
      const page = boot({ state: { mode: "severe", location: TULSA }, width, meanwhile: (e) => (early = e) });
      expect(Object.keys(early)).toContain(packsUrl("nws"));
      for (const asked of Object.values(early)) expect(asked).toEqual({ answer: expect.any(Promise), at: 400, clock: expect.any(Number), stop: expect.any(Function) });
      expect(await page.all()).toContain(packsUrl("nws"));
      (early[packsUrl("nws")] as { stop: (why: string) => void }).stop("too long");
      expect(page.init(packsUrl("nws"))?.signal).toMatchObject({ aborted: true, reason: "too long" });
      expect(page.init(STORM_CELLS_PATH)?.signal?.aborted).toBe(false);
    }
  });

  it("gets the first squares of the land and of the newest scan at the map's own addresses, once the radar's code is in", async () => {
    const MAP = { url: "https://map.example/map", forAll: true };
    const month = JSON.stringify({ version: 1, month: "2027-01", cover: {}, houses: {} });
    const times = ["2026-12-25T10:58:15.000Z", "2026-12-25T11:07:45.000Z"];
    const answer = (url: string) => (url === `${MAP.url}/current.json` ? new Response(month) : url.includes("/api/radar/noaa") ? Response.json({ times }) : url === noaaCheckUrl() ? new Response("picture") : undefined);
    const settle = () => new Promise((ok) => setTimeout(ok, 5));
    const land = (urls: string[]) => urls.filter((u) => u.startsWith(MAP.url) && !u.endsWith("current.json"));
    // The place in the middle of a map between a phone's bars, as the map opens.
    const scale = 512 * 2 ** OPENING_ZOOM;
    const [x, y] = [(TULSA.lon + 180) / 360, (1 - Math.asinh(Math.tan((TULSA.lat * Math.PI) / 180)) / Math.PI) / 2];
    const view: FlatView = { zoom: OPENING_ZOOM, scale, x: 195 - x * scale, y: 210 - y * scale, width: 390, height: 420 };
    const page = boot({ state: { mode: "severe", location: TULSA }, ownMap: MAP, answer });
    await settle();
    expect(page.first).toContain(`${MAP.url}/current.json`);
    expect(page.saved[MONTH_KEY]).toBe(month);
    const at = tilesOn(view, landZoom(OPENING_ZOOM));
    expect(at.length).toBeGreaterThan(0);
    for (const t of at) expect(land(page.now())).toContain(`${MAP.url}/${tilePath("2027-01", t.z, t.x, t.y)}`);
    const small = (url: string) => url.replace(/format=[^&]*/, "format=image/png8");
    for (const t of scanTiles(noaaFrame(noaaLayerFor(null, "")!, times[1]!), view)!) expect(page.pictures).toContain(small(t.url));
    expect(page.pictures.length).toBeLessThanOrEqual(6);
    // Handed over by the names whoever takes them knows.
    expect(Object.keys(page.window.__scan!)).toEqual(page.pictures);
    expect(Object.keys(page.window.__land!)).toEqual(land(page.now()).map((u) => u.slice(MAP.url.length + 1)));
    // Not before the code is in, and the list isn't asked for twice.
    const again = boot({ state: { mode: "severe", location: TULSA }, ownMap: MAP, saved: { [MONTH_KEY]: month }, answer });
    expect([...land(again.first), ...again.first.filter((u) => u.endsWith("current.json"))]).toEqual([]);
    await settle();
    expect(land(again.now())).toEqual(land(page.now()));
    // One radar's own map opens closer, and Daily has none.
    for (const state of [{ mode: "severe", radar: { source: "site" } }, { mode: "daily" }]) {
      const other = boot({ state: { ...state, location: TULSA }, ownMap: MAP, answer });
      await settle();
      expect([...land(other.now()), ...other.pictures]).toEqual([]);
    }
  });

  it("leaves no error behind when the map's list or the scans can't be read, before the radar's code is in", async () => {
    const errors: unknown[] = [], hear = (e: unknown) => void errors.push(e);
    process.on("unhandledRejection", hear);
    boot({ state: { mode: "severe", location: TULSA }, ownMap: { url: "https://map.example/map", forAll: true }, answer: () => new Response("<html>"), waits: true });
    await new Promise((ok) => setTimeout(ok, 20));
    process.off("unhandledRejection", hear);
    expect(errors).toEqual([]);
  });

  it("knows the mode the app is about to open, as modes/ahead does", () => {
    const states = [null, { mode: "severe" }, { mode: "professional" }, { mode: "professional", professional: true }, { mode: "nonsense" }, { mode: "drone" }];
    for (const state of states)
      for (const search of ["", "?mode=severe", "?mode=air", "?mode=professional", "?mode=toString"])
        expect(boot({ state, search }).opening).toBe(openingMode(search, state && JSON.stringify({ state })));
    // Other pages have nothing to open.
    expect(boot({ path: "/settings", state: { mode: "severe" } })).toMatchObject({ opening: undefined, asked: [] });
  });

  it("keeps a tap on a mode for the app, which can't hear it yet", () => {
    const daily = boot({ search: "?lat=30.4383&lon=-84.2807&name=Tallahassee%2C+FL" });
    expect(daily.taps(null)).toMatchObject({ address: undefined, opening: "daily" });
    const { address, ...shown } = daily.taps("severe");
    // The place stays, and what's behind the # (a layer's link).
    expect(address).toBe("?lat=30.4383&lon=-84.2807&name=Tallahassee%2C+FL&mode=severe#x");
    expect(openingMode(address!.split("#")[0]!, JSON.stringify({ state: { mode: "daily" } }))).toBe("severe");
    expect(shown).toMatchObject({ opening: "severe", ground: GROUNDS.dark, words: '"Loading map"' });
    // From the radar, and with a change of mind.
    const radar = boot({ state: { mode: "severe" } });
    radar.taps("air");
    expect(radar.taps("daily")).toMatchObject({ address: "?mode=daily#x", opening: "daily" });
    // A look back at the radar ends where the app ends it.
    const replay = () => boot({ search: "?mode=severe&at=2024-05-07T02:00" });
    expect(replay().taps("daily").address).toBe("?mode=daily#x");
    expect(replay().taps("professional").address).toContain("at=2024");
    // The app hears it itself from then on.
    expect(boot().taps("air", true).address).toBeUndefined();
    expect(boot().taps("nonsense").address).toBeUndefined();
  });

  it("keeps room for the red warning's bar on the pages that have one, as long as the warning lasts", () => {
    vi.stubGlobal("innerWidth", 390);
    const room = (o: object = {}, path = "/news") => boot({ path, state: { location: TULSA }, saved: { "stormcentral:red-room": JSON.stringify({ until: Date.now() + 60_000, px: 56, lat: TULSA.lat, lon: TULSA.lon, wide: 390, ...o }) } }).red;
    expect(room()).toBe("56px");
    expect(room({}, "/")).toBeUndefined();
    expect(room({ until: Date.now() - 1 })).toBeUndefined();
    expect(room({ lat: 30 })).toBeUndefined();
    expect(room({ wide: 1366 })).toBeUndefined();
    expect(boot({ path: "/news" }).red).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("keeps room for Professional Mode's button on every page", () => {
    for (const path of ["/", "/settings"]) {
      expect(boot({ path, state: { professional: true } }).pro).toBe(true);
      expect(boot({ path, state: { professional: false } }).pro).toBe(false);
    }
  });

  it("names the place that's in the address, else the saved one", () => {
    expect(boot().place).toBe("Norman, OK");
    expect(boot({ state: { location: TULSA } }).place).toBe("Tulsa, OK");
    expect(boot({ state: { location: TULSA }, search: "?lat=30.4383&lon=-84.2807&name=Tallahassee%2C+FL" }).place).toBe("Tallahassee, FL");
    expect(boot({ state: { location: TULSA }, search: "?lat=30.4383&lon=-84.2807" }).place).toBe("30.44, -84.28");
    expect(boot({ state: { location: TULSA }, search: "?lat=30.4383&lon=-84.2807&name=My+location" }).place).toBe("30.44, -84.28");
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

  it("says that the map is loading when that takes long, in the app's language", () => {
    const radar = { search: "?mode=severe" };
    // The page is 0.4 s old when the script runs.
    expect(boot(radar)).toMatchObject({ words: "Loading map", wordsIn: "1100ms" });
    for (const [language, languages] of [["auto", ["en-US"]], ["auto", ["fr-FR", "es-MX", "en"]], ["es", ["en-US"]], ["en", ["es"]], ["auto", ["de"]], ["nonsense", ["es"]]] as const)
      expect(boot({ ...radar, state: { language }, languages: [...languages] }).words).toBe(translator(savedLang(JSON.stringify({ state: { language } }), languages))("Loading map"));
    expect(boot({ ...radar, languages: ["es-US"] }).words).toBe("Cargando mapa");
    expect(boot({ search: "?mode=air" }).words).toBeUndefined();
    // Then the app says so itself: at once if they were there, and in the usual time where a map is opened later on.
    expect([wordsIn(true, 400), wordsIn(true, 3_000), wordsIn(false, 60_000)]).toEqual([1_100, -1_500, 1_500]);
  });

  it("asks for what the radar needs at the very addresses the app asks for", async () => {
    const early = boot({ search: "?mode=severe", state: { location: TULSA } });
    // The map's worker is only loaded ahead: the browser keeps it.
    const worker = mapWorkerUrl(getVersion());
    expect([...early.early, worker].sort()).toEqual((await early.all()).sort());

    // The warnings of the country and of the place: what the feeds ask the NWS for.
    const upstream: { url: string; accept?: string }[] = [];
    setUpstreamTransport(async (url, req) => (upstream.push({ url, accept: req.headers.Accept }), { features: [] }));
    await alertsFeed.load(new URLSearchParams("scope=national"));
    await alertsFeed.load(new URLSearchParams(placeAlertsPath(TULSA).split("?")[1]));
    // The check for NOAA's pictures.
    const checks: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (checks.push(url), new Response("", { headers: { "content-type": "image/png" } })));
    await noaaTilesUsable();
    vi.unstubAllGlobals();

    expect(new Set(await early.all())).toEqual(
      new Set([worker, ...upstream.map((u) => u.url), ...checks, packsUrl("nws"), stormReportsPath(LSR_HOURS), STORM_CELLS_PATH, noaaTimesPath(noaaLayerFor(null, "N0Q")!, listMinutes(12, 0)), basemapUrl(resolveBasemap("auto", "dark"))]),
    );
    expect(BROWSER_FEED.test(packsUrl("nws"))).toBe(true);
    for (const u of upstream) expect((early.init(u.url)?.headers as Record<string, string>).Accept).toBe(u.accept);
  });

  it("leaves the line to the app's code first: what's big is asked for once that's in", async () => {
    const big = [mapWorkerUrl(getVersion()), packsUrl("nws"), stormReportsPath(LSR_HOURS), STORM_CELLS_PATH];
    const { first, asked, all } = boot({ search: "?mode=severe", state: { location: TULSA } });
    expect(first.filter((u) => big.includes(u))).toEqual([]);
    expect(first.filter((u) => u.includes("api.weather.gov"))).toHaveLength(2);
    // The storms with rotation aren't to wait behind the country's long list, which one connection may well bring first if both are asked for at once.
    expect(asked.slice(first.length)).toEqual([STORM_CELLS_PATH, stormReportsPath(LSR_HOURS), mapWorkerUrl(getVersion())]);
    expect((await all()).slice(first.length).sort()).toEqual([...big].sort());
    // Someone who doesn't have them on the map waits for nothing.
    expect(boot({ search: "?mode=severe", state: { radar: { showCells: false, showTvs: false } } }).asked).toContain(packsUrl("nws"));
    // And nobody waits long for a server that doesn't answer.
    vi.useFakeTimers();
    const hanging = boot({ search: "?mode=severe" });
    await vi.advanceTimersByTimeAsync(900);
    expect(hanging.now()).not.toContain(packsUrl("nws"));
    await vi.advanceTimersByTimeAsync(200);
    expect(hanging.now()).toContain(packsUrl("nws"));
    vi.useRealTimers();

    // An app that was quicker than that has asked for them itself.
    const quicker = boot({ search: "?mode=severe", meanwhile: (early) => delete early[packsUrl("nws")] });
    expect(await quicker.all()).not.toContain(packsUrl("nws"));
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
    expect(pc.first).not.toContain(packsUrl("nws"));
    expect(boot({ search, width: 1440, state: { radar: { showCells: false, showTvs: false } } }).asked).not.toContain(STORM_CELLS_PATH);
  });

  it("goes by the settings: the loop's length, the basemap, what's switched off", async () => {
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

    expect(await boot({ search: "?mode=severe", state: { radar: { showWarnings: false } } }).all().then((a) => a.join())).not.toMatch(/hazards|&event=/);
    expect(await boot({ search: "?mode=severe", state: { radar: { alertKinds: [] } } }).all().then((a) => a.join())).not.toMatch(/hazards/);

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

  it("asks for the place's warnings in every mode, at the very spot the app asks for", () => {
    const at = (lat: number, lon: number) => pointAlertsUrl(`${lat.toFixed(3)},${lon.toFixed(3)}`);
    const location = { lat: 35.4676, lon: -97.5164, name: "Oklahoma City, OK" };
    for (const mode of ["daily", "drone", "angler", "air", "professional"]) expect(boot({ state: { mode, professional: true, location } }).asked).toEqual([at(35.468, -97.516)]);
    expect(boot({ search: "?mode=severe", state: { location } }).first).toContain(at(35.468, -97.516));
    expect(boot({ search: "?lat=36.1512&lon=-95.9937&name=Tulsa", state: { location } }).asked).toEqual([at(36.151, -95.994)]);
    expect(boot({ ask: false }).asked).toEqual([]);
  });

  it("asks the basemap company for nothing where the app's own map is on", () => {
    const own = (o: { search?: string; forAll?: boolean; saved?: string; maptilerKey?: string }) => {
      const { asked, links } = boot({ search: `?mode=severe${o.search ?? ""}`, ownMap: { url: "https://map.test/map", forAll: !!o.forAll }, saved: { [OWN_MAP_KEY]: o.saved }, maptilerKey: o.maptilerKey });
      const theirs = asked.some((u) => u.endsWith("style.json") || u.includes("style.json?"));
      expect(links.includes("https://map.test")).toBe(!theirs);
      return !theirs;
    };
    expect([own({}), own({ forAll: true }), own({ saved: "on" }), own({ forAll: true, saved: "off" })]).toEqual([false, true, false, false]);
    expect([own({ search: "&ownmap=on", saved: "off", forAll: true }), own({ search: "&ownmap=off", forAll: true })]).toEqual([true, false]);
    expect(own({ forAll: true, maptilerKey: "k" })).toBe(false);
  });

  it("says in every mode whether the map is our own, as own-map/switch does", () => {
    for (const mode of ["daily", "severe", "air"])
      for (const forAll of [false, true])
        for (const asked of ["on", "off", "maybe", null])
          for (const saved of ["on", "off", null]) {
            const search = `?mode=${mode}${asked ? `&ownmap=${asked}` : ""}`;
            const said = (ask: boolean) => boot({ search, ask, ownMap: { url: "https://map.test/map", forAll }, saved: { [OWN_MAP_KEY]: saved ?? undefined } }).ownMap;
            expect([said(true), said(false)]).toEqual(Array(2).fill(ownMapWanted(search, saved, forAll).on));
          }
    expect(boot({ search: "?ownmap=on" }).ownMap).toBeUndefined();
    expect(boot({ search: "?ownmap=on", ownMap: { url: "https://map.test/map", forAll: true }, maptilerKey: "k" }).ownMap).toBeUndefined();
  });

  it("asks for nothing when looking back, or where the app has no server", () => {
    expect(boot({ search: "?mode=severe&at=2011-04-27T22:10Z" }).asked).toEqual([]);
    expect(boot({ search: "?mode=severe", ask: false })).toMatchObject({ opening: "severe", asked: [] });
  });
});
