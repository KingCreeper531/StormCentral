import type { FeatureCollection } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DressedStyle } from "@/lib/map/dress";
import { FlatCamera } from "@/lib/map/flat-camera";
import { BUILT_IN_MARKS } from "@/lib/map-mark-colors";
import type { RadarFrame } from "@/lib/radar/frames";
import { OpeningPicture } from "./opening-picture";

// The picture with as much of a page and a map around it as it needs, and a clock that's moved by hand.

const FRAME = 16;
/** What was drawn onto a canvas since it was last cleared: a tile's name and how strongly, or what else was painted. */
interface Canvas {
  style: Record<string, string>;
  on: string[];
  /** Tiles of land drawn in all, also those that were cleared away since. */
  tiles: number;
  ends: (() => void)[];
}
const canvases: Record<string, Canvas> = {};

function canvas() {
  const dataset = { set openingPicture(part: string) { canvases[part] = c; } };
  const c = { dataset, style: {} as Record<string, string>, width: 0, height: 0, on: [] as string[], tiles: 0, ends: [] as (() => void)[] };
  const own: Record<string, unknown> = {
    globalAlpha: 1,
    clearRect: () => (c.on.length = 0),
    drawImage: (t: { name: string }) => c.on.push(`${t.name} ${own.globalAlpha}`),
    stroke: () => c.on.push("line"),
    fill: () => c.on.push("area"),
    clip: () => c.tiles++,
  };
  const ctx = new Proxy(own, { get: (o, k: string) => o[k] ?? (() => {}), set: (o, k: string, v) => ((o[k] = v), true) });
  return Object.assign(c, {
    getContext: () => ctx,
    remove: () => {},
    addEventListener: (type: string, f: () => void) => type === "transitionend" && c.ends.push(f),
  });
}

/** A map over Tallahassee, as large as a phone's; `has` is what it has drawn. */
function fakeMap(o: { pitch?: number } = {}) {
  const listeners = new Map<string, (() => void)[]>();
  const has = new Set<string>();
  const paint = new Map<string, unknown>();
  const scale = 512 * 64;
  const x = ([lon]: number[]) => ((lon! + 180) / 360) * scale;
  const y = ([, lat]: number[]) => ((1 - Math.asinh(Math.tan((lat! * Math.PI) / 180)) / Math.PI) / 2) * scale;
  const center = { lng: -84.3, lat: 30.4 };
  const at = (p: number[] | { lng: number; lat: number }) => (Array.isArray(p) ? p : [p.lng, p.lat]);
  const rendered: Record<string, number> = {};
  const map = {
    has,
    paint,
    rendered,
    repaints: 0,
    style: {} as object | undefined,
    fires: (t: string) => listeners.get(t)?.forEach((f) => f()),
    paints: () => listeners.get("render")?.forEach((f) => f()),
    getCanvas: () => ({ before: () => {}, after: () => {}, clientWidth: 390, clientHeight: 470 }),
    getContainer: () => ({ querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 390 }),
    on: (t: string, f: () => void) => listeners.set(t, [...(listeners.get(t) ?? []), f]),
    once: () => {},
    off: () => {},
    getZoom: () => 6,
    getCenter: () => center,
    getPitch: () => o.pitch ?? 0,
    getBearing: () => 0,
    isMoving: () => false,
    project: (p: number[] | { lng: number; lat: number }): { x: number; y: number } => ({ x: 195 + x(at(p)) - x([center.lng, center.lat]), y: 235 + y(at(p)) - y([center.lng, center.lat]) }),
    getSource: (id: string) => has.has(id) || undefined,
    isSourceLoaded: () => true,
    getLayer: (id: string) => rendered[id] != null || undefined,
    queryRenderedFeatures: ({ layers }: { layers: string[] }) => Array(rendered[layers[0]!] ?? 0).fill({}),
    getPaintProperty: (id: string) => paint.get(id),
    setPaintProperty: () => {},
    triggerRepaint: () => void map.repaints++,
  };
  return map;
}

const DRESSED = {
  style: { sources: { land: { tiles: ["https://land.test/{z}/{x}/{y}"] } }, layers: [{ id: "water", type: "fill", source: "land", "source-layer": "water" }] },
  baseLayers: [],
  background: null,
} as unknown as DressedStyle;
const SCAN = { id: "a", time: 0, tileUrl: "https://noaa.test/{z}/{x}/{y}", tileSize: 512, maxzoom: 9 } as RadarFrame;
/** A square of `d` degrees around a point. */
const warning = (lon: number, lat: number, d = 0.2): FeatureCollection => ({
  type: "FeatureCollection",
  features: [{ type: "Feature", properties: { color: "#f00", kind: "" }, geometry: { type: "Polygon", coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat - d]]] } }],
});

/** Tiles that wait for their `come`. */
let asked: { url: string; come: (ok?: boolean) => void }[];
const settle = async () => {
  for (let i = 0; i < 24; i++) await Promise.resolve();
};
async function tiles(which: RegExp, ok = true) {
  for (const a of asked.filter((x) => which.test(x.url))) a.come(ok);
  asked = asked.filter((x) => !which.test(x.url));
  await settle();
}
/** Goes on by `ms`; `paints`: the map paints with every frame. */
async function pass(ms: number, map?: ReturnType<typeof fakeMap>) {
  for (let t = 0; t < ms; t += FRAME) {
    vi.advanceTimersByTime(FRAME);
    map?.paints();
    await settle();
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  asked = [];
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("document", { createElement: canvas });
  vi.stubGlobal("fetch", (url: string) => new Promise((ok) => asked.push({ url, come: (good = true) => ok({ ok: good, arrayBuffer: async () => new ArrayBuffer(0) }) })));
  // On a slow line the browser doesn't even send a picture's request while others are on their way, unless it's urgent.
  vi.stubGlobal(
    "Image",
    class {
      name = "";
      fetchPriority = "auto";
      onload = () => {};
      onerror = () => {};
      complete = false;
      naturalWidth = 0;
      set src(url: string) {
        this.name = url.split("/").slice(3).join("/");
        if (url && this.fetchPriority === "high") asked.push({ url, come: (good = true) => {
              this.complete = true;
              this.naturalWidth = good ? 512 : 0;
              if (good) this.onload();
              else this.onerror();
            } });
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(map: ReturnType<typeof fakeMap> | FlatCamera = fakeMap(), reduced = false) {
  const said: string[] = [];
  const waits: boolean[] = [];
  const p = new OpeningPicture(map as unknown as MlMap, { reduced, onScan: () => said.push("scan"), onWait: (w) => waits.push(w), onGone: () => said.push("gone"), onEnd: () => said.push("end") });
  return { p, map: map as ReturnType<typeof fakeMap>, said, waits };
}
/** A picture that's all there: land, scan and one warning. */
async function whole(map = fakeMap(), reduced = false) {
  const o = open(map, reduced);
  o.p.setStyle(DRESSED);
  o.p.setWarnings(warning(-84.3, 30.4));
  o.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
  await tiles(/./);
  expect(canvases.scan!.style.opacity).toBe("0.85");
  return o;
}
const mapHasIt = (map: ReturnType<typeof fakeMap>) => {
  for (const id of ["land", "warnings", "radar-src-a"]) map.has.add(id);
  map.paint.set("radar-lyr-a", 0.85);
};

it("has a scan's tiles for the next opening, but only of an address that says which scan it is", async () => {
  for (const [tileUrl, again] of [["https://noaa.test/{z}/{x}/{y}?time=2026-12-28T20:00Z", 0], ["https://noaa.test/newest/{z}/{x}/{y}", 1]] as const) {
    const look = () => {
      const o = open();
      o.p.setStyle(DRESSED);
      o.p.setScan({ ...SCAN, tileUrl }, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
      return o;
    };
    const first = look();
    await settle();
    expect(asked.filter((a) => a.url.startsWith("https://noaa")).length).toBeGreaterThan(0);
    await tiles(/./);
    first.p.remove();
    look();
    await settle();
    expect(asked.filter((a) => a.url.startsWith("https://noaa")).length > 0).toBe(!!again);
    asked = [];
  }
});

it("keeps the warnings until its scan has faded out: under that the map's own can't be seen", async () => {
  const { map, said } = await whole();
  mapHasIt(map);
  while (canvases.scan!.style.opacity !== "0") await pass(FRAME, map);
  expect(said).toContain("gone");
  await pass(150, map);
  expect(canvases.warnings!.style.opacity).toBe("1");
  canvases.scan!.ends.forEach((f) => f());
  await pass(FRAME, map);
  expect(canvases.warnings!.style.opacity).toBe("0");
});

it("doesn't wait for a fade that people don't get, or that no page shows", async () => {
  const calm = await whole(fakeMap(), true);
  mapHasIt(calm.map);
  while (canvases.scan!.style.opacity !== "0") await pass(FRAME, calm.map);
  await pass(FRAME, calm.map);
  expect(canvases.warnings!.style.opacity).toBe("0");
});

it("keeps a warning's outline and the land for as long as the map hasn't drawn its own: on a weak line its worker may never come", async () => {
  const { p, map } = await whole();
  const w = warning(-84.3, 30.4);
  p.setWarnings({ ...w, features: w.features.map((f) => ({ ...f, properties: { id: "a", look: "area", color: "#f00", casing: "#000", quiet: 0, emergency: 0, double: 0, order: 1 } })) });
  const drawn = canvases.warnings!.on.length;
  expect(drawn).toBeGreaterThan(0);
  map.has.add("radar-src-a");
  map.paint.set("radar-lyr-a", 0.85);
  await pass(5 * 60_000, map);
  canvases.scan!.ends.forEach((f) => f());
  await pass(60_000, map);
  expect(canvases.warnings!.style.opacity).toBe("1");
  expect(canvases.warnings!.on).toHaveLength(drawn);
  mapHasIt(map);
  await pass(FRAME, map);
  expect(canvases.warnings!.style.opacity).toBe("0");
});

it("keeps the rain while a scan that has just come out loads, and says that it's loading", async () => {
  const map = fakeMap();
  const { p, waits } = open(map);
  const scan = (minutes: number, id = `noaa-conus-${minutes}`) => ({ ...SCAN, id, time: minutes * 60_000, tileUrl: `https://noaa.test/${id}/{z}/{x}/{y}` });
  const look = (f: { id: string }) => ({ opacity: 0.85, crisp: false, on: { id: f.id, safe: false } });
  p.setStyle(DRESSED);
  p.setWarnings(warning(-84.3, 30.4));
  p.setScan(scan(2), look(scan(2)));
  await tiles(/./);
  expect(canvases.scan!.style.opacity).toBe("0.85");
  const before = [...canvases.scan!.on];
  p.setScan(scan(4), look(scan(4)));
  expect(waits.at(-1)).toBe(true);
  await pass(5_000);
  expect(canvases.scan!.style.opacity).toBe("0.85");
  expect(canvases.scan!.on).toEqual(before);
  await tiles(/conus-4/);
  // The tiles the warning lies on are there at full strength, those around them follow softly.
  expect(canvases.scan!.on.filter((t) => t.endsWith(" 1"))).toHaveLength(2);
  await pass(300);
  expect(canvases.scan!.on.map((t) => t.startsWith("noaa-conus-4/") && t.endsWith(" 1"))).toEqual([true, true, true, true]);
  expect(waits.at(-1)).toBe(false);
  // Another product: rain under its name would be wrong.
  p.setScan(scan(6, "noaa-other-6"), look({ id: "noaa-other-6" }));
  expect(canvases.scan!.style.opacity).toBe("0");
});

it("doesn't call the radar missing once the loop has gone on from the first scan, however long the land takes", async () => {
  const { map, waits } = await whole();
  mapHasIt(map);
  map.has.delete("land"); // no connection: it never comes
  while (canvases.scan!.style.opacity !== "0") await pass(FRAME, map);
  expect(waits.at(-1) ?? false).toBe(false);
  map.paint.set("radar-lyr-a", 0);
  await pass(2_000, map);
  expect(waits.at(-1) ?? false).toBe(false);
});

it("lets its scan go only once the map has painted its own whole", async () => {
  const { map } = await whole();
  mapHasIt(map);
  map.paints();
  // The page is busy: the clock goes on, and the map stands there half faded in.
  await pass(600);
  expect(canvases.scan!.style.opacity).toBe("0.85");
  expect(map.repaints).toBeGreaterThan(0);
  map.paints();
  expect(canvases.scan!.style.opacity).toBe("0");
});

it("draws the border of a warning for whole zones, which comes as lines of its own beside the wash", () => {
  const { p } = open();
  const [w, s, e, n] = [-84.6, 30.1, -84, 30.7];
  const props = (look: string) => ({ id: look, look, color: "#ff69b4", casing: "#000", quiet: 0, emergency: 0, double: 0, order: 1 });
  const edge = { type: "Feature" as const, properties: props("edge"), geometry: { type: "MultiLineString" as const, coordinates: [[[w, s], [w, n], [e, n]], [[e, n], [e, s], [w, s]]] } };
  p.setWarnings({ type: "FeatureCollection", features: [edge] });
  expect(canvases.warnings!.on).toEqual(["line"]);
  // Lines only: nothing is filled between their ends.
  p.setWarnings({ type: "FeatureCollection", features: [{ ...edge, properties: props("wash") }] });
  expect(canvases.warnings!.on).toEqual([]);
});

it("shows a scan too old for the colors of now without them, as the map does", () => {
  const { p } = open();
  const look = { opacity: 0.85, crisp: false, on: { id: "a", safe: false } };
  p.setScan(SCAN, { ...look, gray: true });
  expect(canvases.scan!.style.filter).toBe("grayscale(1)");
  p.setScan(SCAN, look);
  expect(canvases.scan!.style.filter).toBe("");
});

it("shows on a slow line what's there of the scan after a second, says that some is missing, and has the rest come in softly", async () => {
  const { p, said, waits } = open();
  p.setStyle(DRESSED);
  // The warning is in the lower left, the place in the lower right.
  p.setWarnings(warning(-86, 31.2));
  p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
  await tiles(/land/);
  // What it can't do without is asked for first.
  expect(asked.map((a) => a.url.split("/").slice(3).join("/")).slice(0, 2).sort()).toEqual(["6/16/26", "6/17/26"].sort());
  await tiles(/6\/16\/25/);
  await pass(500);
  expect(canvases.scan!.on).toEqual([]);
  expect(said).toEqual([]);
  await pass(600);
  expect(canvases.scan!.style.opacity).toBe("0.85");
  expect(said).toEqual(["scan"]);
  expect(canvases.scan!.on).toHaveLength(1);
  await tiles(/6\/16\/26|6\/17\/26/);
  await pass(300);
  expect(canvases.scan!.on).toHaveLength(3);
  // Under a warning a gap would read as dry weather.
  expect(waits).toEqual([true]);
  await tiles(/6\/17\/25/);
  const late = () => Number(canvases.scan!.on.find((t) => t.startsWith("6/17/25"))!.split(" ")[1]);
  expect(late()).toBeLessThan(0.2);
  await pass(120);
  expect(late()).toBeGreaterThan(0.3);
  expect(late()).toBeLessThan(0.9);
  await pass(200);
  expect(late()).toBe(1);
  expect(waits).toEqual([true, false]);
});

it("lets the storms' small list go before the land, which would keep a rotation off the map on a slow line, but not for good", async () => {
  const land = () => asked.filter((a) => a.url.includes("land.test")).length;
  const a = open();
  a.p.setStorms(true);
  a.p.setStyle(DRESSED);
  a.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
  // The scan doesn't wait.
  expect(asked.length).toBeGreaterThan(0);
  expect(land()).toBe(0);
  a.p.setStorms(false);
  expect(land()).toBeGreaterThan(0);
  a.p.remove();

  // Their server doesn't answer.
  asked = [];
  const b = open();
  b.p.setStorms(true);
  b.p.setStyle(DRESSED);
  await pass(1_000);
  expect(land()).toBe(0);
  await pass(600);
  expect(land()).toBeGreaterThan(0);
});

it("leaves the scan to the map when there's none to be had here, and shows it without land when that doesn't come", async () => {
  const a = open();
  a.p.setStyle(DRESSED);
  a.p.setWarnings("none");
  a.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
  await tiles(/land/);
  await tiles(/noaa/, false);
  expect(a.said).toEqual(["scan", "gone"]);
  expect(a.waits.at(-1)).toBe(false);

  // The land doesn't come.
  const b = open();
  b.p.setStyle(DRESSED);
  b.p.setWarnings("none");
  b.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
  await tiles(/noaa/);
  b.map.has.add("radar-src-a");
  b.map.paint.set("radar-lyr-a", 0);
  await pass(500, b.map);
  expect(b.said).toEqual([]);
  await pass(600, b.map);
  expect(b.said).toEqual(["scan"]);
  // The map shows its own from then on.
  b.map.paint.set("radar-lyr-a", 0.85);
  await pass(500, b.map);
  expect(b.said.at(-1)).toBe("gone");
});

it("draws nothing on a tilted map, not even before that has its style", () => {
  const map = fakeMap({ pitch: 50 });
  map.style = undefined;
  const { p, said } = open(map);
  p.setWarnings(warning(-84.3, 30.4));
  expect(canvases.warnings!.on).toEqual([]);
  expect(canvases.warnings!.style.opacity).toBe("0");
  expect(said).toEqual(["scan", "gone"]);
});

it("has the storms' rotations over its scan, until the map shows them", async () => {
  const { p, map } = await whole();
  const lines = canvases.warnings!.on.length;
  p.setRotations({ detections: [{ id: "k", lat: 30.8, lon: -84.6, tvs: "TVS", radar: "KTLH", rangeKm: 40 }] as never, marks: [], place: null, colors: BUILT_IN_MARKS });
  expect(canvases.warnings!.on.length).toBeGreaterThan(lines);
  mapHasIt(map);
  while (canvases.scan!.style.opacity !== "0") await pass(FRAME, map);
  canvases.scan!.ends.forEach((f) => f());
  await pass(300, map);
  // Its layer is there, with nothing on it yet.
  map.rendered["tvs-mark"] = 0;
  await pass(300, map);
  expect(canvases.warnings!.style.opacity).toBe("1");
  map.rendered["tvs-mark"] = 1;
  await pass(FRAME, map);
  expect(canvases.warnings!.style.opacity).toBe("0");
});

/** The map goes to another place and comes to rest there (`zoom` closer), as it does for a warning that's known a moment later. */
function goes(map: ReturnType<typeof fakeMap>, zoom: number) {
  map.getZoom = () => zoom;
  const scale = 512 * 2 ** zoom;
  const x = (lon: number) => ((lon + 180) / 360) * scale;
  const y = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * scale;
  const at = (p: number[] | { lng: number; lat: number }) => (Array.isArray(p) ? { lng: p[0]!, lat: p[1]! } : p);
  map.project = (p) => ({ x: 195 + x(at(p).lng) - x(-84.3), y: 235 + y(at(p).lat) - y(30.4) });
}

it("keeps the rain while the tiles of a closer view are on their way", async () => {
  const { map } = await whole();
  const before = [...canvases.scan!.on];
  goes(map, 8);
  map.fires("moveend");
  await pass(300);
  expect(asked.some((a) => /noaa\.test\/8/.test(a.url))).toBe(true);
  expect(canvases.scan!.on).toEqual(before);
  await tiles(/noaa\.test\/8/);
  // At once and at full strength: it was never gone.
  expect(canvases.scan!.on.length).toBeGreaterThan(0);
  expect(canvases.scan!.on.every((t) => /^8\/.* 1$/.test(t))).toBe(true);
});

it("isn't squeezed when the map gets lower on its way to the warning", async () => {
  const { map } = await whole();
  map.isMoving = () => true;
  map.getCanvas = () => ({ before: () => {}, after: () => {}, clientWidth: 390, clientHeight: 300 });
  const project = map.project;
  map.project = (p) => ({ x: project(p).x, y: project(p).y - 85 });
  map.fires("resize");
  for (const part of ["land", "scan", "warnings"]) {
    expect(canvases[part]!.style).toMatchObject({ width: "390px", height: "470px" });
    expect(canvases[part]!.style.transform, part).toMatch(/translate\(0px,\s?-85px\) scale\(1\)/);
  }
});

it("draws a warning that lies out of view once the map gets there", () => {
  const { p, map } = open();
  const far = warning(-97.5, 35.4);
  Object.assign(far.features[0]!.properties!, { look: "storm", casing: "#fff" });
  p.setWarnings(far);
  const lines = () => canvases.warnings!.on.filter((x) => x === "line").length;
  expect(lines()).toBe(0);
  Object.assign(map.getCenter(), { lng: -97.4, lat: 35.5 });
  map.fires("moveend");
  expect(lines()).toBeGreaterThan(0);
  p.remove();
});

it("lets go of what was asked for a view the map has left", async () => {
  const stopped: string[] = [];
  vi.stubGlobal("fetch", (url: string, { signal }: { signal: AbortSignal }) => new Promise(() => signal.addEventListener("abort", () => stopped.push(url))));
  const { p, map } = open();
  p.setStyle(DRESSED);
  await settle();
  goes(map, 8);
  map.fires("moveend");
  await settle();
  expect(stopped.length).toBeGreaterThan(0);
  expect(stopped.every((u) => /land\.test\/[56]\//.test(u))).toBe(true);
});

it("adds each tile of land that comes later to those there are, and draws it all anew only for another view", async () => {
  const { p, map } = open();
  const land = () => canvases.land!.tiles;
  p.setWarnings("none");
  p.setStyle(DRESSED);
  await tiles(/6\/16\/25/);
  expect(land()).toBe(0);
  // A slow line: after a second it shows what's there.
  await pass(1100);
  expect(land()).toBe(1);
  await tiles(/6\/16\/26/);
  expect(land()).toBe(2);
  // Something else happens to the map: what's drawn stays.
  map.fires("moveend");
  expect(land()).toBe(2);
  await tiles(/./);
  expect(land()).toBe(4);
  Object.assign(map, { getCanvas: () => ({ before: () => {}, after: () => {}, clientWidth: 390, clientHeight: 440 }) });
  map.fires("resize");
  // Cleared, and all four again.
  expect(land()).toBe(8);
  expect(canvases.land!.style.height).toBe("440px");
});

it("has bare ground for a tile of land that's broken, and the rain and the warnings all the same", async () => {
  const page = new TextEncoder().encode("<html>404 not found</html>").buffer;
  // The beginning of a tile, whose end didn't come.
  const half = new Uint8Array([0x1a, 0x7f, 0x0a, 0x05, 0x77, 0x61]).buffer;
  const sent: Record<string, ArrayBuffer> = { "6/16/25": page as ArrayBuffer, "6/17/26": half };
  vi.stubGlobal("fetch", (url: string) => new Promise((ok) => asked.push({ url, come: () => ok({ ok: true, arrayBuffer: async () => sent[url.split("/").slice(3).join("/")] ?? new ArrayBuffer(0) }) })));
  await whole();
  expect(canvases.land!.tiles).toBe(4);
  expect(canvases.warnings!.style.opacity).toBe("1");
});

it("draws the land in every place where the world shows again, zoomed far out on a large window", async () => {
  const { p, map } = open();
  const scale = 512 * 2;
  const x = (lon: number) => ((lon + 180) / 360) * scale;
  const y = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * scale;
  const at = (q: number[] | { lng: number; lat: number }) => (Array.isArray(q) ? q : [q.lng, q.lat]);
  Object.assign(map, {
    getZoom: () => 1,
    getCanvas: () => ({ before: () => {}, after: () => {}, clientWidth: 2560, clientHeight: 1000 }),
    project: (q: number[] | { lng: number; lat: number }) => ({ x: 1280 + x(at(q)[0]!) - x(-90), y: 500 + y(at(q)[1]!) - y(0) }),
  });
  p.setWarnings("none");
  p.setStyle(DRESSED);
  await tiles(/./);
  // Four tiles make up the world here, 1024 px wide: 2560 px show five columns of two rows.
  expect(canvases.land!.tiles).toBe(10);
});

it("keeps the land back for the warnings, which come first, but not for long", async () => {
  const { p } = open();
  p.setStyle(DRESSED);
  await tiles(/./);
  expect(canvases.land!.tiles).toBe(0);
  p.setWarnings(warning(-84.3, 30.4));
  expect(canvases.warnings!.style.opacity).toBe("1");
  expect(canvases.land!.tiles).toBe(4);
  // Nobody can say what they are: then the land comes by itself.
  const other = open();
  other.p.setStyle(DRESSED);
  await tiles(/./);
  await pass(1300);
  expect(canvases.land!.tiles).toBe(4);
});

describe("before there's a map", () => {
  /** An element of the page as large as the map's, and what has been put into it. */
  const page = () => {
    const el = { clientWidth: 390, clientHeight: 470, in: [] as unknown[], append: (...c: unknown[]) => el.in.push(...c), querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    return el;
  };
  async function early() {
    const el = page();
    const camera = new FlatCamera(el as unknown as HTMLElement, { center: [-84.3, 30.4], zoom: 6, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    const o = open(camera);
    o.p.setStyle(DRESSED);
    o.p.setWarnings(warning(-84.3, 30.4));
    o.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
    await tiles(/./);
    return { ...o, el, camera };
  }

  it("has land, rain and warnings all the same, and hands them to the map as they are", async () => {
    const { p, el, said } = await early();
    expect(el.in).toHaveLength(3);
    expect(["land", "scan", "warnings"].map((k) => canvases[k]!.style.opacity)).toEqual(["1", "0.85", "1"]);
    const drawn = canvases.land!.tiles;
    const map = fakeMap();
    p.takeOver(map as unknown as MlMap);
    p.setStyle({ ...DRESSED });
    await settle();
    // Not asked for again, not drawn again, and where it was.
    expect([asked.length, canvases.land!.tiles]).toEqual([0, drawn]);
    const [x, y, scale] = canvases.land!.style.transform?.match(/-?[\d.]+(e-\d+)?/g)?.map(Number) ?? [0, 0, 1];
    expect(Math.abs(x!) + Math.abs(y!) + Math.abs(scale! - 1)).toBeLessThan(1e-6);
    // From here on it goes as ever.
    mapHasIt(map);
    while (canvases.scan!.style.opacity !== "0") await pass(FRAME, map);
    expect(said).toContain("gone");
  });

  it("stays as long as there's no map to take over, however long that takes", async () => {
    const { said } = await early();
    await pass(40_000);
    expect(["land", "scan", "warnings"].map((k) => canvases[k]!.style.opacity)).toEqual(["1", "0.85", "1"]);
    expect(said).toEqual(["scan"]);
  });

  it("goes along with a finger, and has the new view's tiles once that lets go", async () => {
    const { camera } = await early();
    camera.grab({});
    camera.drag({ x: 0, y: 0 }, { x: -600, y: 20 }, 0, {});
    expect(canvases.land!.style.transform).toMatch(/^translate\(-(600|599\.9+\d*)(\.0+\d*)?px,\s?(20|19\.9+\d*)(\.0+\d*)?px\)/);
    await settle();
    expect(asked).toEqual([]);
    camera.letGo({});
    await settle();
    expect(asked.length).toBeGreaterThan(0);
  });
});

describe("without a map, when rain can't be had", () => {
  function onCamera() {
    const el = { clientWidth: 390, clientHeight: 470, append: () => {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    const camera = new FlatCamera(el as unknown as HTMLElement, { center: [-84.3, 30.4], zoom: 6, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    const o = open(camera);
    o.p.setStyle(DRESSED);
    o.p.setWarnings(warning(-84.3, 30.4));
    o.p.setScan(SCAN, { opacity: 0.85, crisp: false, on: { id: "a", safe: false } });
    return o;
  }

  it("goes on saying that it's missing, asks again, and shows it once it's there", async () => {
    const { waits, said, p } = onCamera();
    await tiles(/land/);
    await tiles(/noaa/, false);
    await pass(1_500);
    expect(canvases.scan!.style.opacity).not.toBe("0.85");
    expect(waits.at(-1)).toBe(true);
    // The loop is still held: nobody else has the scan.
    expect(said).not.toContain("gone");
    await pass(3_000);
    expect(asked.filter((a) => /noaa/.test(a.url)).length).toBeGreaterThan(0);
    await tiles(/noaa/, false);
    // Half as often each time.
    await pass(5_000);
    expect(asked.filter((a) => /noaa/.test(a.url))).toEqual([]);
    await pass(4_000);
    await tiles(/noaa/);
    await pass(100);
    expect(canvases.scan!.style.opacity).toBe("0.85");
    expect(waits.at(-1)).toBe(false);
    p.remove();
  });

  it("says so for a single gap as well, until that is filled", async () => {
    const { waits, p } = onCamera();
    await tiles(/land/);
    const one = asked.find((a) => /noaa/.test(a.url))!;
    one.come(false);
    asked = asked.filter((a) => a !== one);
    await tiles(/noaa/);
    await pass(1_000);
    expect(canvases.scan!.style.opacity).toBe("0.85");
    expect(waits.at(-1)).toBe(true);
    await pass(4_000);
    await tiles(/noaa/);
    await pass(500);
    expect(waits.at(-1)).toBe(false);
    p.remove();
  });

  it("leaves it to the map as soon as there is one", async () => {
    const { p, said } = onCamera();
    await tiles(/land/);
    await tiles(/noaa/, false);
    p.takeOver(fakeMap() as unknown as MlMap);
    await tiles(/noaa/, false);
    expect(said).toContain("gone");
    const before = asked.length;
    await pass(40_000);
    expect(asked.length).toBe(before);
    p.remove();
  });

  it("lets a plain map have its ground at once: none of our own land can be had, and it has none of it either", async () => {
    const { p } = onCamera();
    await tiles(/land/, false);
    const map = fakeMap();
    const set = vi.fn();
    Object.assign(map, { setPaintProperty: set, getLayer: () => ({}) });
    p.takeOver(map as unknown as MlMap);
    await settle();
    asked = [];
    p.setStyle({ style: { sources: {}, layers: [{ id: "background", type: "background" }] }, baseLayers: [], background: { id: "background", opacity: 1 }, dark: false } as unknown as DressedStyle);
    await pass(500, map);
    expect(set).toHaveBeenCalledWith("background", "background-opacity", 1, expect.anything());
    expect(asked.filter((a) => /land/.test(a.url))).toEqual([]);
    p.remove();
  });
});
