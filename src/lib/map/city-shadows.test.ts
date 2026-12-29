import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeTile, type Feature } from "../own-map/mvt";
import { ownStyle } from "../own-map/style";
import { castsShadows } from "./buildings-3d";
import { castAt, shadowsBefore, SHADOWS_ID } from "./city-shadows";
import { cityShapes, heightsOf, ringsOf, ROOF_NUMBERS, WALL_NUMBERS } from "./city-shapes";
import { dressStyle, SLOTS } from "./dress";
import { DEFAULT_MAP_STYLE } from "./style";
import { weatherLayers } from "./weather-in-view";

/** A tile's shape of rings of x, y, x, y. */
function area(...rings: number[][]): Uint8Array {
  const out: number[] = [];
  const int = (n: number) => {
    for (; n > 127; n >>>= 7) out.push((n & 127) | 128);
    out.push(n);
  };
  const step = (n: number) => int(n < 0 ? -n * 2 - 1 : n * 2);
  let [x, y] = [0, 0];
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      if (i === 0) int(9);
      if (i === 2) int(((r.length / 2 - 1) << 3) | 2);
      step(r[i]! - x);
      step(r[i + 1]! - y);
      [x, y] = [r[i]!, r[i + 1]!];
    }
    int(15);
  }
  return Uint8Array.from(out);
}
const SQUARE = [0, 0, 100, 0, 100, 100, 0, 100];
const tile = (...features: Feature[]) => writeTile([{ name: "buildings", extent: 4096, features }]);
const buffer = (b: Uint8Array, rest = 0) => {
  const out = new Uint8Array(b.length + rest);
  out.set(b);
  return out.buffer;
};

describe("the shapes shadows are cast with", () => {
  it("are every building's walls and its roof, from where it begins to its top", () => {
    const { walls, roofs, triangles } = cityShapes(buffer(tile({ type: 3, props: { h: 30, m: 12 }, shape: area(SQUARE) })), "buildings");
    expect(walls.length / WALL_NUMBERS).toBe(4);
    for (let i = 0; i < walls.length; i += WALL_NUMBERS) expect([...walls.slice(i + 4, i + 6)]).toEqual([120, 300]);
    expect(roofs.length / ROOF_NUMBERS).toBe(4);
    expect(triangles.length / 3).toBe(2);
  });
  it("leave a courtyard open, and keep the parts of one that stands in two places apart", () => {
    const yard = cityShapes(buffer(tile({ type: 3, props: { h: 30 }, shape: area(SQUARE, [40, 40, 40, 60, 60, 60, 60, 40]) })), "buildings");
    const at = (i: number) => [yard.roofs[i * ROOF_NUMBERS]!, yard.roofs[i * ROOF_NUMBERS + 1]!] as const;
    let covered = 0;
    for (let i = 0; i < yard.triangles.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(yard.triangles[i + k]!)) as [readonly [number, number], readonly [number, number], readonly [number, number]];
      covered += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    }
    expect(covered).toBe(100 * 100 - 20 * 20);
    const two = cityShapes(buffer(tile({ type: 3, props: { h: 30 }, shape: area(SQUARE, SQUARE.map((v) => v + 200)) })), "buildings");
    expect(two.triangles.length / 3).toBe(4);
  });
  it("are of the buildings the map draws, as high as it draws them: the parts, not the outline around them", () => {
    expect(heightsOf({ type: 3, props: { h: 90, p: 1 } })).toBeNull();
    expect(heightsOf({ type: 3, props: { h: 90, hide_3d: true } })).toBeNull();
    expect(heightsOf({ type: 2, props: { h: 90 } })).toBeNull();
    expect(heightsOf({ type: 3, props: {} })).toEqual({ foot: 0, top: 5 });
    expect(heightsOf({ type: 3, props: { height: 30, min_height: 6 } })).toEqual({ foot: 6, top: 30 });
    expect(heightsOf({ type: 3, props: { m: 30 } })).toEqual({ foot: 5, top: 5 });
  });
  it("are read from a tile with nothing but zeros after its end, as MapLibre hands them over", () => {
    const one = tile({ type: 3, props: { h: 30 }, shape: area(SQUARE) });
    for (const rest of [1, 2, 500]) expect(cityShapes(buffer(one, rest), "buildings").walls.length / WALL_NUMBERS).toBe(4);
    expect(ringsOf(area(SQUARE))).toEqual([SQUARE]);
  });
});

describe("shadows", () => {
  const CHICAGO = [41.88, -87.63] as const;
  it("fall away from the sun, as long as it is low", () => {
    // Noon there is about 17:53 UTC. On the longest day the sun is 71.5 degrees high, on the shortest 24.7.
    const summer = castAt(new Date("2022-06-21T17:53:00Z"), ...CHICAGO)!;
    expect([summer.east, summer.south]).toEqual([expect.closeTo(0, 1), expect.closeTo(-1 / Math.tan((71.5 * Math.PI) / 180), 1)]);
    expect(castAt(new Date("2022-12-21T17:50:00Z"), ...CHICAGO)!.south).toBeCloseTo(-2.17, 1);
    expect(castAt(new Date("2022-06-21T22:30:00Z"), ...CHICAGO)!.east).toBeGreaterThan(1);
    expect(castAt(new Date("2022-06-21T13:00:00Z"), ...CHICAGO)!.east).toBeLessThan(-1);
  });
  it("come softly after sunrise, and there are none at night", () => {
    const dark = Array.from({ length: 24 * 30 }, (_, i) => castAt(new Date(Date.UTC(2022, 5, 21, 0, i * 2)), ...CHICAGO)?.dark ?? 0);
    expect(dark[4 * 30]).toBe(0);
    for (let i = 1; i < dark.length; i++) expect(Math.abs(dark[i]! - dark[i - 1]!)).toBeLessThan(0.02);
    expect(Math.max(...dark)).toBeLessThan(0.25);
  });
  const quiet = { dark: false, satellite: false, terrain: false, weather: false, level: "full" } as const;
  it("never lie beside rain or a warning, nor where nobody would see them or the phone can't keep up", () => {
    expect(castsShadows(quiet, false)).toBe(true);
    expect(castsShadows(quiet, true)).toBe(false);
    for (const other of [{ dark: true }, { satellite: true }, { terrain: true }, { weather: true }, { level: "less" }, { level: "least" }] as const) expect(castsShadows({ ...quiet, ...other }, false)).toBe(false);
  });
  it("lie on the ground and its streets, under every name, line of ours and all weather, and aren't taken for weather", () => {
    const { layers } = dressStyle(ownStyle({ look: "light", lang: "en", origin: "https://example.com" }), { style: { ...DEFAULT_MAP_STYLE, buildings3d: true }, dark: false }).style;
    const all = layers.map(({ id, type }) => ({ id, type: type as string }));
    const at = all.findIndex((l) => l.id === shadowsBefore(all));
    expect(at).toBeGreaterThan(all.findIndex((l) => l.id === "road_mot_fill"));
    expect(at).toBeLessThanOrEqual(all.findIndex((l) => l.id === SLOTS.base));
    expect(all.slice(0, at).filter((l) => l.type === "symbol")).toEqual([]);
    expect(weatherLayers([{ id: SLOTS.base, type: "background" }, { id: SHADOWS_ID, type: "custom" }], new Set())).toEqual([]);
  });
  it("read parts of MapLibre that are still called that", () => {
    const code = readFileSync(path.resolve("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs"), "utf8");
    for (const part of ["latestRawTileData", "getRenderableIds", "getTileByID", "tileManagers"]) expect(code, part).toContain(part);
  });
});
