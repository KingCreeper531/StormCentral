import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { fewerFarTiles } from "./far-tiles";

type Test = { type: string; calculateTileZoom?: (...n: number[]) => number };
function map(zoom = 13) {
  const all: Record<string, Test> = { base: { type: "vector" }, warnings: { type: "geojson" }, signs: { type: "geojson" }, radar: { type: "raster" } };
  const layers: Record<string, { source: string; minzoom?: number }> = { road: { source: "base", minzoom: 12 }, wash: { source: "warnings" }, line: { source: "warnings", minzoom: 7 }, sign: { source: "signs", minzoom: 10.5 }, small: { source: "signs", minzoom: 16 } };
  const heard = new Set<() => void>();
  const m = {
    style: { get tileManagers() { return all; } },
    getSource: (id: string) => all[id],
    getLayersOrder: () => Object.keys(layers),
    getLayer: (id: string) => layers[id],
    getZoom: () => zoom,
    // MapLibre's own takes zoom 11 far off, and with more levels 3.
    setSourceTileLodParams: (levels: number, _: number, id: string) => void (all[id]!.calculateTileZoom = () => (levels > 10 ? 3 : 11)),
    on: (_: string, f: () => void) => heard.add(f),
    off: (_: string, f: () => void) => heard.delete(f),
    triggerRepaint: () => {},
  };
  return { all, m: m as unknown as MlMap, tell: () => heard.forEach((f) => f()), heard };
}
const at = (pitch: number) => [15, 0, Math.cos((pitch * Math.PI) / 180), 1, 37];
const taken = (all: Record<string, Test>, pitch: number) => Object.fromEntries(Object.entries(all).map(([id, s]) => [id, s.calculateTileZoom?.(...at(pitch))]));

describe("fewer tiles toward the horizon", () => {
  it("for our own shapes and signs, also what comes later, but not for the radar, streets, names and houses", () => {
    const { all, m, tell, heard } = map();
    const back = fewerFarTiles(m);
    all.later = { type: "geojson" };
    tell();
    expect(taken(all, 70)).toEqual({ base: undefined, radar: undefined, warnings: 7, signs: 10, later: 3 });
    // As far as a phone tilts nothing changes.
    expect(taken(all, 60.5)).toMatchObject({ warnings: 11, signs: 11, later: 11 });
    back();
    expect(Object.values(taken(all, 70)).filter((z) => z != null)).toEqual([]);
    expect(heard.size).toBe(0);
  });
  it("never finer than MapLibre's own, and never so coarse that a layer shown now is left out", () => {
    const { all, m } = map(17);
    fewerFarTiles(m);
    // Its small signs begin at 16, MapLibre itself takes 11 there.
    expect(taken(all, 70).signs).toBe(11);
    expect(taken(all, 70).warnings).toBe(7);
  });
});
