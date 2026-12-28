import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { HOUSES_SOURCE } from "../own-map/style";
import { fewerFarTiles } from "./far-tiles";

type Test = { type: string; calculateTileZoom?: (...n: number[]) => number };
function map() {
  const all: Record<string, Test> = { base: { type: "vector" }, [HOUSES_SOURCE]: { type: "vector" }, warnings: { type: "geojson" }, radar: { type: "raster" } };
  const heard = new Set<() => void>();
  const m = {
    style: { get tileManagers() { return all; } },
    getSource: (id: string) => all[id],
    // Says which levels it was made for.
    setSourceTileLodParams: (levels: number, _: number, id: string) => void (all[id]!.calculateTileZoom = () => levels),
    on: (_: string, f: () => void) => heard.add(f),
    off: (_: string, f: () => void) => heard.delete(f),
    triggerRepaint: () => {},
  };
  return { all, m: m as unknown as MlMap, tell: () => heard.forEach((f) => f()), heard };
}
const at = (pitch: number) => [15, 0, Math.cos((pitch * Math.PI) / 180), 1, 37];

describe("fewer tiles toward the horizon", () => {
  it("for what the map draws itself, also what comes later, but not the radar's or the houses'", () => {
    const { all, m, tell, heard } = map();
    const back = fewerFarTiles(m);
    all.later = { type: "geojson" };
    tell();
    const levels = (pitch: number) => Object.fromEntries(Object.entries(all).map(([id, s]) => [id, s.calculateTileZoom?.(...at(pitch))]));
    expect(levels(70)).toEqual({ base: 14, [HOUSES_SOURCE]: undefined, warnings: 17, radar: undefined, later: 17 });
    // As far as a phone tilts nothing changes.
    expect(levels(60.5)).toMatchObject({ base: 9.314, warnings: 9.314 });
    back();
    expect(levels(70)).toEqual({ base: undefined, [HOUSES_SOURCE]: undefined, warnings: undefined, radar: undefined, later: undefined });
    expect(heard.size).toBe(0);
  });
});
