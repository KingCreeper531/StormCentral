import { describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { askSurge, boundsOf, drawnFrom, FORECAST_ID, forecastSource, goodTile, higher, maybeTooFar, outlineUrl, parseOutline, picturesFor, pictureUrl, type Pixels, reachOf, readSurge, riskSource, SLOTS, SQUARE, stillGood, SURGE, SURGE_MAX_ZOOM, surgeAsker, tooFar, type SurgeStorm, type Tile, TOO_OLD_MS } from "./model";
import { NEAR_M, surgeNear } from "./near";
import { surgeWords } from "./words";
import { surgeShown } from "./when";

const NOW = Date.UTC(2026, 8, 28, 16);
const AT1 = SLOTS[0]!;
const IAN = [{ name: "Ian", bin: "AT1" }];
const picture = (paint: (x: number, y: number) => readonly number[]): Pixels => {
  const rgba = new Uint8Array(SQUARE * SQUARE * 4);
  for (let y = 0; y < SQUARE; y++) for (let x = 0; x < SQUARE; x++) rgba.set(paint(x, y), (y * SQUARE + x) * 4);
  return { width: SQUARE, height: SQUARE, rgba };
};
const plain = (...color: number[]) => picture(() => color);
const outline = (time: number) => ({ features: [{ attributes: { idp_filedate: time }, geometry: { rings: [[[-88, 24], [-75, 36], [-80, 30]]] } }] });

describe("NOAA's list of storms with a surge map", () => {
  it("reads when the map is from and how far it reaches", () => {
    expect(parseOutline(outline(NOW), AT1, NOW, IAN)).toEqual({ layer: 25, at: new Date(NOW).toISOString(), bounds: { west: -88, south: 24, east: -75, north: 36 }, coarsest: null, areas: [[[[-88, 24], [-75, 36], [-80, 30]]]], bin: "AT1", name: "Ian", only: true });
  });
  it("an empty place has no storm, and a map of a storm that's over says nothing about now", () => {
    expect(parseOutline({ features: [] }, AT1, NOW, IAN)).toBeNull();
    expect(parseOutline(outline(NOW - TOO_OLD_MS - 1), AT1, NOW, IAN)).toBeNull();
  });
  it("an error sent as a good answer, or a map without a date, isn't taken for 'no storm'", () => {
    expect(() => parseOutline({ error: { code: 500 } }, AT1, NOW, IAN)).toThrow();
    expect(() => parseOutline({ features: [{ attributes: {} }] }, AT1, NOW, IAN)).toThrow();
  });
  it("asks for the date and the outline", () => expect(new URL(outlineUrl(24)).searchParams.get("outFields")).toContain("idp_filedate"));
});

describe("readSurge", () => {
  it.each([
    [[0, 112, 255, 255], SURGE.to3],
    [[255, 255, 0, 255], SURGE.to6],
    [[255, 255, 115, 255], SURGE.to6],
    [[255, 170, 0, 255], SURGE.to9],
    [[255, 85, 0, 255], SURGE.over9],
    [[230, 0, 0, 255], SURGE.over9],
    [[156, 156, 156, 255], SURGE.levee],
    [[0, 0, 0, 0], SURGE.none],
  ] as const)("%j is %i", (color, is) => expect(readSurge(plain(...color)).every((c) => c === is)).toBe(true));
  it("doesn't guess when NOAA changes its colors, or cuts a picture short", () => {
    expect(() => readSurge(plain(0, 200, 0, 255))).toThrow("new colors");
    expect(() => readSurge({ width: 1, height: 1, rgba: new Uint8Array(4) })).toThrow("wrong size");
  });
});

const ALL = { west: -180, south: -80, east: 180, north: 80 };
const ring = (w: number, so: number, e: number, n: number): [number, number][] => [[w, so], [e, so], [e, n], [w, n], [w, so]];
const storm = (over: Partial<SurgeStorm> = {}): SurgeStorm => ({ layer: 25, at: new Date(NOW).toISOString(), bounds: ALL, coarsest: null, areas: [[ring(-84, 24, -79, 31)]], bin: "AT1", name: "Ian", only: true, ...over });
const storms = { storms: [storm(), storm({ layer: 51, bin: "AT2", name: "Julia" })] };
describe("the maps", () => {
  it("where two storms' maps overlap, the higher water counts, and any height more than a levee", async () => {
    const pixels = async (url: string) => (url.includes("show%3A25") ? picture((x) => (x < 200 ? [255, 85, 0, 255] : [156, 156, 156, 255])) : plain(0, 112, 255, 255));
    const cells = await askSurge(forecastSource(storms)!.pictures, { z: 5, x: 8, y: 13 }, pixels);
    expect([cells![0], cells![300]]).toEqual([SURGE.over9, SURGE.to3]);
    expect(higher(SURGE.none, SURGE.levee)).toBe(SURGE.levee);
  });
  it("a new forecast has a new address", () => {
    const id = (a: number, b: number) => forecastSource({ storms: [storm({ at: new Date(a).toISOString() }), storm({ layer: 51, at: new Date(b).toISOString() })] })!.id;
    expect(id(NOW, NOW)).toMatch(FORECAST_ID);
    // Also when the other storm's is the newest.
    expect(new Set([id(NOW, NOW), id(NOW - 7_200_000, NOW), id(NOW - 3_600_000, NOW)]).size).toBe(3);
    expect(forecastSource({ storms: [] })).toBeNull();
  });
  it("a category's map asks for that category, and nothing where none reaches", async () => {
    const florida = { z: 9, x: 139, y: 216 };
    expect(picturesFor(riskSource("3")!, florida).map((p) => p.layer)).toEqual([13]);
    expect(new URL(pictureUrl(picturesFor(riskSource("3")!, florida)[0]!, florida)).searchParams.get("layers")).toBe("show:13");
    // Hawaii's maps end with category 4, Southern California's with 2.
    expect(["1", "3", "5"].map((c) => riskSource(c)!.pictures.length)).toEqual([6, 5, 4]);
    expect(picturesFor(riskSource("3")!, { z: 9, x: 106, y: 194 })).toEqual([]);
    expect(riskSource("6")).toBeNull();
    const pixels = vi.fn();
    expect(await surgeAsker(pixels)(riskSource("3")!, { z: 9, x: 106, y: 194 })).toBeNull();
    expect(pixels).not.toHaveBeenCalled();
  });
  it("only real squares", () => {
    expect(goodTile({ z: 9, x: 139, y: 216 })).toBe(true);
    for (const t of [{ z: 4, x: 1, y: 1 }, { z: 13, x: 1, y: 1 }, { z: 9, x: 512, y: 1 }, { z: 9, x: -1, y: 1 }]) expect(goodTile(t)).toBe(false);
    const b = boundsOf({ z: 9, x: 139, y: 216 });
    expect(b.west).toBeLessThan(-81.87);
    expect(b.east).toBeGreaterThan(-81.87);
  });
});

describe("how high at a place", () => {
  const fortMyers = { lat: 26.64, lon: -81.87 };
  /** A square of nothing but `cells` around the place's own pixel. */
  const around = (put: (cells: Uint8Array, at: number) => void) => async (t: Tile) => {
    const side = 2 ** SURGE_MAX_ZOOM * SQUARE;
    const x = Math.floor(((fortMyers.lon + 180) / 360) * side) - t.x * SQUARE;
    const y = Math.floor(((1 - Math.asinh(Math.tan((fortMyers.lat * Math.PI) / 180)) / Math.PI) / 2) * side) - t.y * SQUARE;
    const cells = new Uint8Array(SQUARE * SQUARE);
    if (x >= 0 && y >= 0 && x < SQUARE && y < SQUARE) put(cells, y * SQUARE + x);
    return cells;
  };
  const METERS = (40_075_016.686 * Math.cos((26.64 * Math.PI) / 180)) / (2 ** SURGE_MAX_ZOOM * SQUARE);
  it("the highest water within half a kilometer counts, not farther", async () => {
    const within = Math.floor(NEAR_M / METERS) - 1;
    expect(await surgeNear(fortMyers, around((c, at) => ((c[at] = SURGE.to3), (c[at + within] = SURGE.over9))))).toEqual({ highest: SURGE.over9, levee: null });
    expect(await surgeNear(fortMyers, around((c, at) => (c[at + within + 4] = SURGE.over9)))).toEqual({ highest: SURGE.none, levee: null });
  });
  it("knows a place behind a levee from one beside it", async () => {
    expect((await surgeNear(fortMyers, around((c, at) => ((c[at] = SURGE.levee), (c[at + 1] = SURGE.levee))))).levee).toBe("here");
    expect((await surgeNear(fortMyers, around((c, at) => (c[at + 1] = SURGE.levee)))).levee).toBe("beside");
  });
  it("a square that didn't come is an error, never 'no water'", async () => {
    await expect(surgeNear(fortMyers, () => Promise.reject(new Error("gone")))).rejects.toThrow("gone");
  });
  it("nor is one that finds no map where there is one: only the squares beside the place may lie outside of it", async () => {
    await expect(surgeNear(fortMyers, async () => null)).rejects.toThrow();
    const all = new Uint8Array(SQUARE * SQUARE).fill(SURGE.to6);
    const edge = { lat: 26.64, lon: (Math.floor(((-81.87 + 180) / 360) * 4096) / 4096) * 360 - 180 + 1e-5 };
    let n = 0;
    const own = Math.floor(((edge.lon + 180) / 360) * 4096);
    expect(await surgeNear(edge, async (t) => (n++, t.x < own ? null : all))).toEqual({ highest: SURGE.to6, levee: null });
    expect(n).toBeGreaterThan(1);
  });
});

describe("whether a map is of this place, and of this warning's storm", () => {
  const galveston = { lat: 29.3, lon: -94.79 };
  const fortMyers = { lat: 26.64, lon: -81.87 };
  it("another storm's map says nothing of a place it doesn't reach", () => expect(reachOf([storm()], galveston, "Storm Surge Watch")).toBe("none"));
  it("nor does being in its box, or in a hole of its area", () => {
    expect(reachOf([storm({ areas: [[[[-88, 24], [-75, 24], [-75, 36], [-88, 24]]]] })], { lat: 34, lon: -86 }, "")).toBe("none");
    expect(reachOf([storm({ areas: [[ring(-84, 24, -79, 31), ring(-82, 26, -81, 27)]] })], fortMyers, "")).toBe("none");
  });
  it("where two pictures of a storm overlap it is still of that place", () => expect(reachOf([storm({ areas: [[ring(-84, 24, -79, 31)], [ring(-83, 25, -78, 32)]] })], fortMyers, "Ian")).toBe("own"));
  it("the warning's own storm: by its name, or as the only one there is", () => {
    expect(reachOf([storm({ only: false })], fortMyers, "Hurricane IAN is moving north.")).toBe("own");
    expect(reachOf([storm()], fortMyers, "Life-threatening surge.")).toBe("own");
    expect(reachOf([storm({ only: false })], fortMyers, "Life-threatening surge.")).toBe("some");
    expect(reachOf([storm(), storm({ bin: "EP1", name: "Kay", areas: [[ring(-160, 18, -154, 23)]] })], fortMyers, "Hurricane Kay")).toBe("some");
    // "Ian" isn't in "Indian River".
    expect(reachOf([storm({ only: false })], fortMyers, "Indian River")).toBe("some");
  });
  it("a second storm in that ocean, one without a place or no list: nobody knows whose the warning is", () => {
    const only = (list: { name: string; bin: string | null }[] | null) => parseOutline(outline(NOW), AT1, NOW, list)!.only;
    expect([only(IAN), only([...IAN, { name: "Kay", bin: "EP1" }]), only([...IAN, { name: "Julia", bin: "AT2" }]), only([...IAN, { name: "Lisa", bin: null }]), only(null)]).toEqual([true, true, false, false, false]);
  });
  it("Hawaii's storms are asked for too, from both sides of the ocean", () => {
    expect(SLOTS).toHaveLength(15);
    expect(["AT5", "EP1", "EP5", "CP1", "CP5"].map((bin) => SLOTS.find((s) => s.bin === bin)!).map((s) => [s.outline, s.picture])).toEqual([[128, 129], [154, 155], [258, 259], [284, 285], [388, 389]]);
  });
  it("a list that's kept without a connection runs out", () => {
    expect(stillGood([storm()], NOW + TOO_OLD_MS)).toHaveLength(1);
    expect(stillGood([storm()], NOW + TOO_OLD_MS + 1)).toHaveLength(0);
  });
});

it("from where NOAA draws a map: farther out it's empty, and that is said", () => {
  const from = (category: string) => riskSource(category)!.pictures.map(drawnFrom);
  // As its server really answered: the mainland, Puerto Rico, Hawaii, Southern California, Guam, American Samoa.
  expect(from("1")).toEqual([5, 8, 6, 6, 10, 10]);
  const sanJuan = { west: -66.5, south: 18, east: -65.5, north: 18.6 };
  expect(tooFar(riskSource("3")!, sanJuan, 7.9)).toBe(true);
  expect(tooFar(riskSource("3")!, sanJuan, 8)).toBe(false);
  expect(picturesFor(riskSource("3")!, { z: 7, x: 40, y: 57 })).toEqual([]);
  expect(picturesFor(riskSource("3")!, { z: 8, x: 81, y: 114 })).toHaveLength(1);
  const live = (maxps: number) => parseOutline({ features: [{ ...outline(NOW).features[0]!, attributes: { idp_filedate: NOW, maxps } }] }, AT1, NOW, IAN)!.coarsest;
  // The live maps are kept in degrees.
  expect(live(0.0036)).toBeCloseTo(400.7, 0);
  expect(live(360)).toBe(360);
  // Finer than our closest squares: believed, it would keep the map away at every zoom, and the words would read "no water".
  for (const odd of [19, 15, 0.0001]) expect(live(odd)).toBeNull();
  expect(drawnFrom({ coarsest: live(20) })).toBe(12);
  // Where NOAA doesn't say it, nobody can tell whether it's empty for that: the squares are asked for, and it is said.
  expect(live(0)).toBeNull();
  const unsaid = forecastSource({ storms: [storm({ bounds: { west: -84, south: 24, east: -79, north: 31 } })] })!;
  const tampa = { west: -83, south: 27, east: -82, north: 28 };
  expect(tooFar(unsaid, tampa, 6)).toBe(false);
  expect(maybeTooFar(unsaid, tampa, 9.9)).toBe(true);
  expect(maybeTooFar(unsaid, tampa, 10)).toBe(false);
  expect(maybeTooFar(unsaid, sanJuan, 6)).toBe(false);
  expect(maybeTooFar(riskSource("3")!, sanJuan, 6)).toBe(false);
});

describe("the proof that there is anything in a map", () => {
  const FLORIDA = { z: 9, x: 139, y: 216 };
  const filled = (side: number, color: readonly number[]): Pixels => ({ width: side, height: side, rgba: new Uint8Array(side * side * 4).map((_, i) => color[i % 4]!) });
  const WET = [0, 112, 255, 255];
  const EMPTY = [0, 0, 0, 0];
  const sizeOf = (url: string) => Number(new URL(url).searchParams.get("size")!.split(",")[0]);
  const layerOf = (url: string) => new URL(url).searchParams.get("layers")!.slice(5);
  const wide = (url: string) => {
    const [w, , e] = new URL(url).searchParams.get("bbox")!.split(",").map(Number);
    return ((e! - w!) / 40_075_016) * 360;
  };
  const small = { west: -84, south: 25, east: -80, north: 28 };
  const source = (over: Partial<SurgeStorm> = {}) => forecastSource({ storms: [storm({ bounds: small, ...over })] })!;

  it("NOAA answers with an empty picture for a layer without data: an error, never a forecast, and asked again later", async () => {
    let clock = 0;
    let color = EMPTY;
    const pixels = vi.fn(async (url: string) => filled(sizeOf(url), color));
    const ask = surgeAsker(pixels, () => clock);
    await expect(ask(source(), FLORIDA)).rejects.toThrow("empty");
    const once = pixels.mock.calls.length;
    await expect(ask(source(), FLORIDA)).rejects.toThrow("empty");
    expect(pixels).toHaveBeenCalledTimes(once);
    clock = 130_000;
    color = [156, 156, 156, 255];
    await expect(ask(source(), FLORIDA)).rejects.toThrow("empty");
    clock = 260_000;
    color = WET;
    expect((await ask(source(), FLORIDA))![0]).toBe(SURGE.to3);
    const proven = pixels.mock.calls.length;
    await ask(source(), FLORIDA);
    expect(pixels).toHaveBeenCalledTimes(proven + 1);
  });
  it("from far out its server leaves some maps empty that aren't: then it's asked for in parts", async () => {
    const pixels = vi.fn(async (url: string) => filled(sizeOf(url), sizeOf(url) === 1024 && wide(url) > 0.51 ? EMPTY : WET));
    expect((await surgeAsker(pixels)(source(), FLORIDA))![0]).toBe(SURGE.to3);
    expect(pixels).toHaveBeenCalledTimes(3);
  });
  it("each part at a scale the server says it draws", async () => {
    const pixels = vi.fn(async (url: string) => filled(sizeOf(url), wide(url) * (111_319 / 1024) > 137 ? EMPTY : WET));
    await surgeAsker(pixels)(source({ coarsest: 137 }), { z: 10, x: 279, y: 433 });
    expect(pixels).toHaveBeenCalledTimes(3);
  });
  it("an empty map of another coast's storm keeps nobody from theirs", async () => {
    const two = forecastSource({ storms: [storm({ bounds: small }), storm({ layer: 285, bin: "CP1", bounds: { west: -160, south: 18, east: -158, north: 20 } })] })!;
    const pixels = async (url: string) => filled(sizeOf(url), layerOf(url) === "285" ? EMPTY : WET);
    expect((await surgeAsker(pixels)(two, FLORIDA))![0]).toBe(SURGE.to3);
  });
  it("but one that should reach here too is missed: whose storm is the warning's isn't known yet", async () => {
    const two = forecastSource({ storms: [storm({ bounds: small }), storm({ layer: 51, bin: "AT2", bounds: small })] })!;
    const pixels = async (url: string) => filled(sizeOf(url), layerOf(url) === "51" ? EMPTY : WET);
    await expect(surgeAsker(pixels)(two, FLORIDA)).rejects.toThrow("empty");
  });
});

describe("the words", () => {
  type Near = Parameters<typeof surgeWords>[0]["near"];
  const said = (near: Near, over: Partial<Parameters<typeof surgeWords>[0]> = {}, lang: "en" | "es" = "en", metric = false) => surgeWords({ loading: false, failed: false, reach: "own", near, ...over }, translator(lang), metric);
  const none = { highest: SURGE.none, levee: null } as const;
  const NO_WATER = "The forecast map shows no water from the sea right around your place.";
  it("'no water' only with the warning's own map, of this place, and no levee near", () => {
    expect(said(none).text).toBe(NO_WATER);
    expect(said(none).more).toContain("1 in 10");
    for (const other of [said(none, { reach: "some" }), said(none, { reach: "none" }), said({ highest: SURGE.none, levee: "beside" }), said({ highest: SURGE.none, levee: "here" }), said(null), said(none, { failed: true }), said(none, { loading: true })]) expect(other.text).not.toBe(NO_WATER);
    expect(said(none, { reach: "some" }).text).toBe("The forecast map can't tell for your place.");
    expect(said({ highest: SURGE.none, levee: "beside" }).text).toContain("behind or beside a levee");
  });
  it("say the upper end of a height, in meters too for who uses them", () => {
    const at = (highest: 1 | 2 | 3 | 4, metric = false, lang: "en" | "es" = "en") => said({ highest, levee: null }, {}, lang, metric).text;
    expect([at(1), at(2), at(3), at(4)]).toEqual(["Up to 3 feet", "Up to 6 feet", "Up to 9 feet", "More than 9 feet"].map((h) => `${h} of water above ground is possible here.`));
    expect(at(3, true)).toBe("Up to 9 feet (2.7 m) of water above ground is possible here.");
    expect(at(2, false, "es")).toBe("Aquí el agua puede subir hasta 6 pies sobre el suelo.");
  });
  it("a height that may be another storm's says so, and not how likely more is", () => {
    const other = said({ highest: SURGE.to3, levee: null }, { reach: "some" });
    expect(other.text).toContain("Up to 3 feet");
    expect(other.more).toBe("This may be another storm's map: the water can get much higher. Go by the warning.");
    expect(said({ highest: SURGE.to3, levee: null }).more).toContain("1 in 10");
  });
  it("a height beside a levee is still a height", () => expect(said({ highest: SURGE.to9, levee: "beside" }).height).toBe(true));
  it.each(["en", "es"] as const)("in %s never call a place safe or dry", (lang) => {
    for (const near of [null, none, { highest: SURGE.to9, levee: "here" as const }]) for (const reach of ["own", "some", "none"] as const) for (const failed of [true, false]) {
      const s = said(near, { reach, failed }, lang);
      expect(`${s.text} ${s.more ?? ""}`).not.toMatch(/\b(safe|dry|segur|sec[oa])/i);
    }
  });
});

it("while a storm surge watch or warning is open, no risk map stands in for the forecast", () => {
  const open = [{ event: "Storm Surge Watch" }];
  expect(surgeShown("3", open)).toBe("auto");
  expect(surgeShown("off", open)).toBe("off");
  expect([undefined, "9", null, "5"].map((saved) => surgeShown(saved, []))).toEqual(["auto", "auto", "auto", "5"]);
  expect(surgeShown("3", [{ event: "Hurricane Warning" }])).toBe("3");
});

