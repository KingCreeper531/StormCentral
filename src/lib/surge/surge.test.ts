import { describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { askSurge, boundsOf, forecastSource, goodTile, higher, outlineUrl, parseOutline, picturesFor, type Pixels, readSurge, riskSource, SQUARE, SURGE, SURGE_MAX_ZOOM, type SurgeStatus, type Tile, TOO_OLD_MS } from "./model";
import { NEAR_M, surgeNear } from "./near";
import { surgeWords } from "./words";
import { surgeShown } from "./when";

const NOW = Date.UTC(2026, 8, 28, 16);
const picture = (paint: (x: number, y: number) => readonly number[]): Pixels => {
  const rgba = new Uint8Array(SQUARE * SQUARE * 4);
  for (let y = 0; y < SQUARE; y++) for (let x = 0; x < SQUARE; x++) rgba.set(paint(x, y), (y * SQUARE + x) * 4);
  return { width: SQUARE, height: SQUARE, rgba };
};
const plain = (...color: number[]) => picture(() => color);
const outline = (time: number) => ({ features: [{ attributes: { idp_filedate: time }, geometry: { rings: [[[-88, 24], [-75, 36], [-80, 30]]] } }] });

describe("NOAA's list of storms with a surge map", () => {
  it("reads when the map is from and how far it reaches", () => {
    expect(parseOutline(outline(NOW), 25, NOW)).toEqual({ layer: 25, at: new Date(NOW).toISOString(), bounds: { west: -88, south: 24, east: -75, north: 36 } });
  });
  it("an empty place has no storm, and a map of a storm that's over says nothing about now", () => {
    expect(parseOutline({ features: [] }, 25, NOW)).toBeNull();
    expect(parseOutline(outline(NOW - TOO_OLD_MS - 1), 25, NOW)).toBeNull();
  });
  it("an error sent as a good answer, or a map without a date, isn't taken for 'no storm'", () => {
    expect(() => parseOutline({ error: { code: 500 } }, 25, NOW)).toThrow();
    expect(() => parseOutline({ features: [{ attributes: {} }] }, 25, NOW)).toThrow();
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
const storms: SurgeStatus = { storms: [25, 51].map((layer) => ({ layer, at: new Date(NOW).toISOString(), bounds: ALL })) };
describe("the maps", () => {
  it("where two storms' maps overlap, the higher water counts, and any height more than a levee", async () => {
    const pixels = async (url: string) => (url.includes("show%3A25") ? picture((x) => (x < 200 ? [255, 85, 0, 255] : [156, 156, 156, 255])) : plain(0, 112, 255, 255));
    const cells = await askSurge(forecastSource(storms)!, { z: 5, x: 8, y: 13 }, pixels);
    expect([cells![0], cells![300]]).toEqual([SURGE.over9, SURGE.to3]);
    expect(higher(SURGE.none, SURGE.levee)).toBe(SURGE.levee);
  });
  it("a new forecast has a new address", () => {
    expect(forecastSource(storms)!.id).toBe(`now-${NOW}`);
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
    expect(await surgeNear(fortMyers, around((c, at) => ((c[at] = SURGE.to3), (c[at + within] = SURGE.over9))))).toEqual({ highest: SURGE.over9, levee: false });
    expect(await surgeNear(fortMyers, around((c, at) => (c[at + within + 4] = SURGE.over9)))).toEqual({ highest: SURGE.none, levee: false });
  });
  it("a place behind a levee is one, a levee beside it is none", async () => {
    expect((await surgeNear(fortMyers, around((c, at) => (c[at] = SURGE.levee)))).levee).toBe(true);
    expect((await surgeNear(fortMyers, around((c, at) => (c[at + 1] = SURGE.levee)))).levee).toBe(false);
  });
  it("a square that didn't come is an error, never 'no water'", async () => {
    await expect(surgeNear(fortMyers, () => Promise.reject(new Error("gone")))).rejects.toThrow("gone");
  });
});

describe("the words", () => {
  const all = [
    { loading: true, failed: false, published: false, near: null },
    { loading: false, failed: true, published: false, near: null },
    { loading: false, failed: false, published: false, near: null },
    ...[0, 1, 2, 3, 4].map((highest) => ({ loading: false, failed: false, published: true, near: { highest: highest as 0, levee: false } })),
    { loading: false, failed: false, published: true, near: { highest: 3 as const, levee: true } },
  ];
  it.each(["en", "es"] as const)("in %s never call a place safe or dry", (lang) => {
    const said = all.map((a) => surgeWords(a, translator(lang)));
    expect(new Set(said.map((s) => s.text)).size).toBe(all.length);
    for (const s of said) {
      expect(s.text).not.toMatch(/\b(safe|dry|segur|sec[oa])/i);
      expect(`${s.more ?? ""}`.replace("doesn't mean it stays dry", "")).not.toMatch(/\b(safe|dry|segur|sec[oa])/i);
    }
  });
  it("say the height as the warning's reader needs it", () => {
    expect(surgeWords(all[6]!, translator("en")).text).toBe("Up to 6 to 9 feet of water above ground is possible here.");
    expect(surgeWords(all[3]!, translator("en")).more).toContain("doesn't mean it stays dry");
  });
});

it("while a storm surge watch or warning is open, no risk map stands in for the forecast", () => {
  const open = [{ event: "Storm Surge Watch" }];
  expect(surgeShown("3", open)).toBe("auto");
  expect(surgeShown("off", open)).toBe("off");
  expect(surgeShown("3", [{ event: "Hurricane Warning" }])).toBe("3");
});

