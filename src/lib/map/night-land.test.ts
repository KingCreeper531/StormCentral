import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { contrast } from "../map-mark-colors";
import { blend, apart, EYES, rgb, type Eyes } from "../radar/eyes.fixture";
import { NOAA_COLORS, NOAA_FROM } from "../radar/picture-colors";
import { FAMILIES } from "../radar/products";
import { anyNear, between, clearOf, lightsOf, NIGHT, NIGHT_LAND, NIGHT_LIGHT, NightLand } from "./night-land";
import { UNDER_ALL } from "../radar/joined-basics";
import { SLOTS } from "./dress";
import { DARK_LAND, DARK_WATER } from "./style";

const hex = (c: readonly number[]) => `#${c.map((v) => Math.round(Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
/** The middle of the largest town's light: added to the land. */
const brightest = rgb(NIGHT_LAND).map((v, i) => Math.min(255, v + rgb(NIGHT_LIGHT.color)[i]! * NIGHT_LIGHT.most));

describe("the dark map's night", () => {
  it("is blue land that can be told from black, and from its water", () => {
    expect(apart(rgb(NIGHT_LAND), rgb(DARK_LAND), "usual")).toBeGreaterThan(12);
    // The blue is added to the water too.
    const water = rgb(DARK_WATER).map((v, i) => v + rgb(NIGHT_LAND)[i]! - rgb(DARK_LAND)[i]!);
    expect(contrast(hex(water), NIGHT_LAND)).toBeGreaterThan(1.13);
  });

  it("has no light as bright as a town's dot, or like rain of 5 dBZ and more, for any eyes", () => {
    expect(contrast(hex(brightest), "#000000")).toBeLessThan(contrast("#8b98a6", "#000000") * 0.75);
    const rain = [...NOAA_COLORS.map((c, i) => [NOAA_FROM + 5 * i, `#${c}`] as const).filter(([v]) => v >= 5), ...FAMILIES.reflectivity.legend.map((l) => [l.value, l.color] as const)];
    for (const share of [0.3, 0.6, 1]) {
      const light = blend(rgb(NIGHT_LAND), brightest, share);
      for (const [value, color] of rain) for (const eyes of Object.keys(EYES) as Eyes[]) expect(apart(light, blend(rgb(DARK_LAND), rgb(color), 0.85), eyes), `${value} dBZ ${color}, ${eyes}, ${share}`).toBeGreaterThan(12);
    }
  });

  it("gives a larger town a wider and brighter light", () => {
    const [, , small, dim, , , wide, bright] = lightsOf([{ lon: -97.5, lat: 35.5, people: 2_000 }, { lon: -97.5, lat: 35.5, people: 700_000 }]);
    expect(wide).toBeGreaterThan(small!);
    expect(bright).toBeGreaterThan(dim!);
    expect(bright).toBeLessThanOrEqual(NIGHT_LIGHT.most + 1e-6);
    // Where it is, as MapLibre counts: from the northwest corner of the world.
    const [x, y] = lightsOf([{ lon: 0, lat: 0, people: 1 }]);
    expect([x, y]).toEqual([0.5, 0.5]);
  });

  it("has no light that touches a report's square: many are half see-through, and would look lit", () => {
    const town = (lon: number, people = 20_000) => ({ lon, lat: 38, people });
    const towns = [town(-90), town(-89.8), town(-85)];
    const report = { lon: -90, lat: 38 };
    expect(clearOf(towns, [report], 5)).toEqual([towns[2]]);
    // From nearer by the one beside it is clear of it.
    expect(clearOf(towns, [report], 7.5)).toEqual([towns[1], towns[2]]);
    // A larger town's light reaches farther.
    expect(clearOf([town(-89.8, 3_000_000)], [report], 7)).toEqual([]);
    expect(clearOf(towns, [], 5)).toEqual(towns);
  });

  it("looks for warnings only where one is in view or could come into it with a move", () => {
    const square = (w: number, s: number) => ({ type: "Polygon" as const, coordinates: [[[w, s], [w + 1, s], [w + 1, s + 1], [w, s + 1], [w, s]]] });
    const view = { west: -100, south: 35, east: -96, north: 39 };
    expect(anyNear([square(-98, 36)], view)).toBe(true);
    expect(anyNear([square(-94, 36)], view)).toBe(true);
    expect(anyNear([square(-80, 36), { type: "MultiPolygon", coordinates: [square(-120, 36).coordinates] }], view)).toBe(false);
    expect(anyNear([], view)).toBe(false);
  });

  it("fades between two zooms", () => {
    expect([8, 9, 10, 11, 12].map((z) => between(z, 9, 11))).toEqual([0, 0, 0.5, 1, 1]);
  });

  const layered = () => {
    const ids = ["roads", SLOTS.outlook, "radar-1", SLOTS.radar, "street-lines", "place_state", SLOTS.tropical, "warn-line", SLOTS.warnings, "place_city"];
    const layers: { id: string; prerender?: (gl: unknown) => void; render?: (gl: unknown) => void }[] = [];
    const map = { on: () => {}, off: () => {}, triggerRepaint: () => {}, getLayersOrder: () => ids, getLayer: (id: string) => (ids.includes(id) ? {} : undefined), addLayer: (l: { id: string }, before?: string) => (layers.push(l), ids.splice(before ? ids.indexOf(before) : ids.length, 0, l.id)), removeLayer: (id: string) => ids.splice(ids.indexOf(id), 1) };
    return { ids, layers, map: map as unknown as MlMap };
  };
  const attach = (n: NightLand, map: MlMap) => n.attach(map, SLOTS.outlook, SLOTS.radar, SLOTS.tropical, SLOTS.warnings);

  it("reads only what the radar and the warnings draw: no road and no name gets a rim of black", () => {
    const { ids, map } = layered();
    const night = new NightLand(() => {});
    attach(night, map);
    const read = (from: string, to: string) => ids.slice(ids.indexOf(from) + 1, ids.indexOf(to)).filter((id) => !id.startsWith("slot-"));
    expect(read(UNDER_ALL, NIGHT.rain)).toEqual(["radar-1"]);
    expect(read(NIGHT.clear, NIGHT.land)).toEqual(["warn-line"]);
    night.detach(true);
    expect(ids.filter((id) => /night|living/.test(id))).toEqual([]);
  });

  it("says so where it can't be done, before it has changed anything", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { layers, map } = layered();
    const told: boolean[] = [];
    attach(new NightLand((failed) => told.push(failed)), map);
    // Smoothed edges: no small copy can be had. Nothing else may be asked of the graphics card.
    const gl = { getContextAttributes: () => ({ antialias: true }) };
    for (const l of layers) l.prerender?.(gl);
    for (const l of layers) l.render?.(gl);
    expect(told).toEqual([true]);
  });
});
