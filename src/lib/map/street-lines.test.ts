import { featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import type { BaseLayer } from "./style";
import { streetKinds, streetLines, type StreetKind } from "./street-lines";

const PROTOMAPS: BaseLayer[] = [
  { id: "background", type: "background" },
  { id: "water", type: "fill", source: "protomaps", "source-layer": "water" },
  { id: "road_mot_fill", type: "line", source: "protomaps", "source-layer": "roads" },
  { id: "building", type: "fill", source: "protomaps", "source-layer": "buildings" },
];
// MapTiler's styles have a source that only carries the credits, first in the list.
const OPENMAPTILES: BaseLayer[] = [
  { id: "Background", type: "background" },
  { id: "Road", type: "line", source: "maptiler_planet", "source-layer": "transportation" },
  { id: "Building", type: "fill", source: "maptiler_planet", "source-layer": "building" },
];
const ALL: StreetKind[] = ["house", "small", "main", "highway"];
const shows = { on: true, onAir: false, satellite: false, saveData: false };

/** Which kinds draw a feature at a zoom. */
function drawnAs(base: BaseLayer[], sourceLayer: string, type: 2 | 3, properties: Record<string, string>, zoom: number): string[] {
  return streetLines(base, ALL, false)
    .filter((l) => l.id.endsWith("-line") && l["source-layer"] === sourceLayer && l.minzoom <= zoom)
    .filter((l) => featureFilter(l.filter as never, "filter").filter({ zoom } as never, { type, properties } as never))
    .map((l) => l.id.split("-")[1]!);
}

describe("streetKinds", () => {
  it("draws everything, and nothing when it's switched off", () => {
    expect(streetKinds(shows)).toEqual(ALL);
    expect(streetKinds({ ...shows, on: false })).toEqual([]);
    expect(streetKinds({ ...shows, on: false, onAir: true })).toEqual([]);
  });

  it("leaves small streets and houses out of a video", () => {
    expect(streetKinds({ ...shows, onAir: true })).toEqual(["main", "highway"]);
    expect(streetKinds({ ...shows, onAir: true, satellite: true })).toEqual(["main", "highway"]);
  });

  it("leaves houses out over the satellite map and with data saver on", () => {
    expect(streetKinds({ ...shows, satellite: true })).toEqual(["small", "main", "highway"]);
    expect(streetKinds({ ...shows, saveData: true })).toEqual(["small", "main", "highway"]);
  });
});

describe("streetLines", () => {
  it.each([["Protomaps", PROTOMAPS], ["OpenMapTiles", OPENMAPTILES]])("are valid layers on %s tiles, from the source the basemap draws its streets from", (_, base) => {
    const source = base[2]!.source!;
    for (const light of [false, true]) {
      const layers = streetLines(base, ALL, light);
      expect(layers).toHaveLength(8);
      expect(new Set(layers.map((l) => l.source))).toEqual(new Set([source]));
      const style = { version: 8, sources: { [source]: { type: "vector", tiles: ["https://example.com/{z}/{x}/{y}"] } }, layers };
      expect(validateStyleMin(style as never)).toEqual([]);
    }
  });

  it("starts with highways and ends with houses", () => {
    const from = Object.fromEntries(streetLines(PROTOMAPS, ALL, false).map((l) => [l.id.split("-")[1], l.minzoom]));
    expect(from).toEqual({ highway: 9, main: 10.5, small: 12.6, house: 15.5 });
  });

  it("puts every edge under every line, and houses under streets", () => {
    expect(streetLines(PROTOMAPS, ALL, false).map((l) => l.id)).toEqual([
      "street-house-edge", "street-small-edge", "street-main-edge", "street-highway-edge",
      "street-house-line", "street-small-line", "street-main-line", "street-highway-line",
    ]);
  });

  it("gives an edge and its line the same shapes, so they are prepared one time", () => {
    const layers = streetLines(PROTOMAPS, ALL, false);
    const shape = (id: string) => ({ ...layers.find((l) => l.id === id)!, id: "", paint: {} });
    for (const kind of ALL) expect(shape(`street-${kind}-edge`)).toEqual(shape(`street-${kind}-line`));
  });

  it("is stronger on the light map", () => {
    const [dark, light] = [false, true].map((l) => streetLines(PROTOMAPS, ["main"], l));
    dark!.forEach((l, i) => expect((light![i]!.paint["line-opacity"] as number[]).at(-1)).toBeGreaterThan((l.paint["line-opacity"] as number[]).at(-1)!));
  });

  it("draws nothing on the plain map that stands in for the basemap", () => {
    expect(streetLines([{ id: "background", type: "background" }], ALL, true)).toEqual([]);
  });

  it("sorts Protomaps' roads, and leaves out paths, rails and runways", () => {
    const road = (kind: string, kind_detail: string, zoom = 16) => drawnAs(PROTOMAPS, "roads", 2, { kind, kind_detail }, zoom);
    expect(road("highway", "motorway")).toEqual(["highway"]);
    expect(road("major_road", "tertiary")).toEqual(["main"]);
    expect(road("minor_road", "residential")).toEqual(["small"]);
    expect(road("other", "living_street")).toEqual(["small"]);
    expect(road("minor_road", "service")).toEqual(["small"]);
    expect(road("minor_road", "service", 14)).toEqual([]);
    for (const [kind, detail] of [["path", "footway"], ["rail", "rail"], ["aeroway", "runway"], ["ferry", ""]]) expect(road(kind!, detail!)).toEqual([]);
    expect(drawnAs(PROTOMAPS, "buildings", 3, { kind: "building" }, 16)).toEqual(["house"]);
    expect(drawnAs(PROTOMAPS, "buildings", 3, { kind: "building_part" }, 16)).toEqual([]);
  });

  it("sorts OpenMapTiles' roads the same way", () => {
    const road = (cls: string, zoom = 16) => drawnAs(OPENMAPTILES, "transportation", 2, { class: cls }, zoom);
    expect(road("motorway")).toEqual(["highway"]);
    for (const c of ["trunk", "primary", "secondary", "tertiary"]) expect(road(c)).toEqual(["main"]);
    expect(road("minor")).toEqual(["small"]);
    expect(road("service", 14)).toEqual([]);
    for (const c of ["path", "rail", "ferry"]) expect(road(c)).toEqual([]);
    // A pier is an area.
    expect(drawnAs(OPENMAPTILES, "transportation", 3, { class: "minor" }, 16)).toEqual([]);
    expect(drawnAs(OPENMAPTILES, "building", 3, {}, 16)).toEqual(["house"]);
  });
});
