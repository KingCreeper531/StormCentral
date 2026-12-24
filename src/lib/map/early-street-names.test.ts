import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_STYLE, earlyStreetNames, type BaseLayer, type MapStyle } from "./style";

const names = (id: string, minzoom: number, ...kinds: string[]): BaseLayer => ({
  id, type: "symbol", source: "carto", "source-layer": "roads", minzoom,
  filter: ["all", ["has", "name"], ["in", ["get", "kind_detail"], ["literal", kinds]]],
  layout: { "text-field": ["get", "name"], "text-size": 10 }, paint: { "text-color": "#444" },
});
const LAYERS: BaseLayer[] = [
  { id: "background", type: "background" },
  { id: "place_suburbs", type: "symbol", source: "carto", "source-layer": "places" },
  names("roadname_minor", 16, "residential", "road"),
  names("roadname_sec", 15, "secondary", "tertiary"),
  names("roadname_pri", 14, "primary"),
  names("roadname_major", 13, "motorway", "trunk"),
];
const early = (style: Partial<MapStyle> = {}, layers = LAYERS) => earlyStreetNames(layers, { ...DEFAULT_MAP_STYLE, ...style }, { dark: true, satellite: false });

describe("earlyStreetNames", () => {
  it("names main streets for one zoom step before the basemap does, and neither highways nor small streets", () => {
    expect(early().layers.map((l) => [l.id, l.minzoom, l.maxzoom])).toEqual([["early-roadname_sec", 14, 15], ["early-roadname_pri", 13, 14]]);
  });

  it("goes under every other name, so no district or town loses its place", () => {
    expect(early().before).toBe("place_suburbs");
  });

  it("looks like the basemap's own names do at that moment", () => {
    expect(early({ labelSize: 1.5 }).layers[0]).toMatchObject({ layout: { "text-size": 15 }, paint: { "text-halo-width": 2 } });
    expect(early({ streetLines: false }).layers[0]!.paint).toEqual({ "text-color": "#444" });
  });

  it("is gone with the road names switched off, and on a map without any", () => {
    expect(early({ roadLabels: false }).layers).toEqual([]);
    expect(early({}, [{ id: "background", type: "background" }])).toEqual({ before: undefined, layers: [] });
  });
});
