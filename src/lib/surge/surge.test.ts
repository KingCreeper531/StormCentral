import { describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { askSurge, boundsOf, FORECAST_ID, forecastSource, goodTile, higher, outlineUrl, parseOutline, picturesFor, type Pixels, proofUrls, prover, reachOf, readSurge, riskSource, SLOTS, SQUARE, stillGood, SURGE, SURGE_MAX_ZOOM, type SurgeStorm, type Tile, TOO_OLD_MS } from "./model";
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
    expect(parseOutline(outline(NOW), AT1, NOW, IAN)).toEqual({ layer: 25, at: new Date(NOW).toISOString(), bounds: { west: -88, south: 24, east: -75, north: 36 }, area: [[[-88, 24], [-75, 36], [-80, 30]]], bin: "AT1", name: "Ian", only: true });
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
const storm = (over: Partial<SurgeStorm> = {}): SurgeStorm => ({ layer: 25, at: new Date(NOW).toISOString(), bounds: ALL, area: [ring(-84, 24, -79, 31)], bin: "AT1", name: "Ian", only: true, ...over });
const storms = { storms: [storm(), storm({ layer: 51, bin: "AT2", name: "Julia" })] };
describe("the maps", () => {
  it("where two storms' maps overlap, the higher water counts, and any height more than a levee", async () => {
    const pixels = async (url: string) => (url.includes("show%3A25") ? picture((x) => (x < 200 ? [255, 85, 0, 255] : [156, 156, 156, 255])) : plain(0, 112, 255, 255));
    const cells = await askSurge(forecastSource(storms)!, { z: 5, x: 8, y: 13 }, pixels);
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
    expect(new URL(picturesFor(riskSource("3")!, florida)[0]!).searchParams.get("layers")).toMatch(/^show:13,34,/);
    expect(picturesFor(riskSource("3")!, { z: 9, x: 106, y: 194 })).toEqual([]);
    expect(riskSource("6")).toBeNull();
    const pixels = vi.fn();
    expect(await askSurge(riskSource("3")!, { z: 9, x: 106, y: 194 }, pixels)).toBeNull();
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
});

describe("whether a map is of this place, and of this warning's storm", () => {
  const galveston = { lat: 29.3, lon: -94.79 };
  const fortMyers = { lat: 26.64, lon: -81.87 };
  it("another storm's map says nothing of a place it doesn't reach", () => expect(reachOf([storm()], galveston, "Storm Surge Watch")).toBe("none"));
  it("nor does being in its box, or in a hole of its area", () => {
    expect(reachOf([storm({ area: [[[-88, 24], [-75, 24], [-75, 36], [-88, 24]]] })], { lat: 34, lon: -86 }, "")).toBe("none");
    expect(reachOf([storm({ area: [ring(-84, 24, -79, 31), ring(-82, 26, -81, 27)] })], fortMyers, "")).toBe("none");
  });
  it("the warning's own storm: by its name, or as the only one there is", () => {
    expect(reachOf([storm({ only: false })], fortMyers, "Hurricane IAN is moving north.")).toBe("own");
    expect(reachOf([storm()], fortMyers, "Life-threatening surge.")).toBe("own");
    expect(reachOf([storm({ only: false })], fortMyers, "Life-threatening surge.")).toBe("some");
    expect(reachOf([storm(), storm({ bin: "EP1", name: "Kay", area: [ring(-160, 18, -154, 23)] })], fortMyers, "Hurricane Kay")).toBe("some");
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

it("a map without any water in it is an error, not a forecast: NOAA answers like that for a layer without data", async () => {
  const at = (color: readonly number[]) => ({ width: 1024, height: 1024, rgba: new Uint8Array(1024 * 1024 * 4).map((_, i) => color[i % 4]!) });
  const source = forecastSource({ storms: [storm()] })!;
  let clock = 0;
  let color = [0, 0, 0, 0];
  const pixels = vi.fn(async () => at(color));
  const prove = prover(pixels, () => clock);
  await expect(prove(source)).rejects.toThrow("empty");
  color = [156, 156, 156, 255];
  await expect(prove(source)).rejects.toThrow("empty");
  expect(pixels).toHaveBeenCalledTimes(1);
  clock = 61_000;
  await expect(prove(source)).rejects.toThrow("empty");
  clock = 130_000;
  color = [0, 112, 255, 255];
  await prove(source);
  await prove(source);
  expect(pixels).toHaveBeenCalledTimes(3);
  expect(proofUrls(forecastSource(storms)!)).toHaveLength(2);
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

