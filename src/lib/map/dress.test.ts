import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { dressStyle, SLOTS, townFilters } from "./dress";
import { ownStyle } from "../own-map/style";
import { streetKinds, streetLines, type StreetKind } from "./street-lines";
import { basemapOps, DARK_LAND, DEFAULT_MAP_STYLE, earlyStreetNames, plainStyle, type BaseLayer } from "./style";

/** The kinds of layers CARTO's style has, in its order. */
const RAW = {
  version: 8,
  sources: { protomaps: { type: "vector", tiles: ["https://tiles.test/{z}/{x}/{y}.mvt"] } },
  glyphs: "https://tiles.test/{fontstack}/{range}.pbf",
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#111" } },
    { id: "boundary_state", type: "line", source: "protomaps", "source-layer": "boundaries", filter: ["all", ["==", ["get", "kind_detail"], 4], [">=", ["zoom"], 6]], paint: { "line-color": "#333" } },
    { id: "water", type: "fill", source: "protomaps", "source-layer": "water", paint: { "fill-color": "#222" } },
    { id: "poi_park", type: "symbol", source: "protomaps", "source-layer": "pois", filter: ["==", ["get", "kind"], "park"], layout: { "text-field": ["get", "name"], "text-font": ["Test Sans"] } },
    { id: "place_town", type: "symbol", source: "protomaps", "source-layer": "places", filter: ["==", ["get", "kind"], "locality"], layout: { "text-field": ["get", "name"], "text-font": ["Test Sans"] } },
  ],
} as unknown as StyleSpecification;
const TOWN = { name: "Tallahassee, FL", lat: 30.4383, lon: -84.2807 };

describe("dressStyle", () => {
  const dressed = dressStyle(RAW, { style: DEFAULT_MAP_STYLE, dark: true, town: TOWN });
  const layers = dressed.style.layers as unknown as BaseLayer[];
  const find = (id: string) => layers.find((l) => l.id === id)!;

  it("gives the map a style nothing has to be changed about once it's there", () => {
    // What components/map/basemap-style and user-marker set on the finished map: all there already.
    for (const op of basemapOps(dressed.baseLayers, DEFAULT_MAP_STYLE, { dark: true, satellite: false })) {
      const l = find(op.id);
      for (const [k, v] of Object.entries(op.layout)) expect(l.layout?.[k]).toEqual(v);
      for (const [k, v] of Object.entries(op.paint)) expect(l.paint?.[k]).toEqual(v);
      if (op.filter) expect(l.filter).toEqual(op.filter);
    }
    const towns = townFilters(dressed.baseLayers, TOWN);
    expect(towns.map((t) => t.id)).toEqual(["place_town"]);
    for (const t of towns) expect(find(t.id).filter).toEqual(t.filter);
    expect(find("background").paint?.["background-color"]).toBe(DARK_LAND);
    // The map takes it without having it checked.
    expect(validateStyleMin(dressed.style as never)).toEqual([]);
  });

  it("puts the data's slots under the names and the marks' over them", () => {
    const order = layers.map((l) => l.id);
    const at = (id: string) => order.indexOf(id);
    expect(at("water")).toBeLessThan(at(SLOTS.base));
    expect(at(SLOTS.radar)).toBeLessThan(at(SLOTS.warnings));
    expect(at(SLOTS.warnings)).toBeLessThan(at("own-airports"));
    expect(at("own-airports")).toBeLessThan(at("poi_park"));
    expect(at("place_town")).toBeLessThan(at(SLOTS.tracks));
    expect(order.at(-1)).toBe(SLOTS.debris);
    expect(dressed.font).toEqual(["Test Sans"]);
  });

  it("puts the data over the roads too where a river's name comes before them, as in CARTO's light style", () => {
    const light = { ...RAW, layers: [...RAW.layers.slice(0, 3), { ...RAW.layers[3], id: "river_name" }, { id: "roads_major", type: "line", source: "protomaps", "source-layer": "roads" }, ...RAW.layers.slice(3)] } as StyleSpecification;
    const order = dressStyle(light, { style: DEFAULT_MAP_STYLE, dark: false }).style.layers.map((l) => l.id);
    const at = (id: string) => order.indexOf(id);
    expect(at("roads_major")).toBeLessThan(at(SLOTS.base));
    expect(at(SLOTS.warnings)).toBeLessThan(at("river_name"));
    expect(at("river_name")).toBeLessThan(at("poi_park"));
    expect(new Set(order).size).toBe(order.length);
  });

  it("has the streets' lines over the radar and the main streets' early names from the start, as the map's parts would add them", () => {
    const main = { id: "roads_labels_major", type: "symbol", source: "protomaps", "source-layer": "roads", minzoom: 14, filter: ["in", ["get", "kind_detail"], ["literal", ["primary", "secondary"]]], layout: { "text-field": ["get", "name"] } };
    const raw = { ...RAW, layers: [...RAW.layers.slice(0, 3), { id: "roads_major", type: "line", source: "protomaps", "source-layer": "roads" }, main, ...RAW.layers.slice(3)] } as unknown as StyleSpecification;
    const kinds = streetKinds({ on: true, onAir: false, saveData: false });
    const { style, baseLayers } = dressStyle(raw, { style: DEFAULT_MAP_STYLE, dark: true, streets: kinds });
    const order = style.layers.map((l) => l.id);
    const at = (id: string) => order.indexOf(id);
    const lines = streetLines(baseLayers, kinds, "dark");
    expect(lines).toHaveLength(13);
    expect(order.slice(at(SLOTS.radar) + 1, at(SLOTS.streets))).toEqual(lines.map((l) => l.id));
    expect(at(SLOTS.streets)).toBeLessThan(at(SLOTS.warnings));
    const names = earlyStreetNames(baseLayers, DEFAULT_MAP_STYLE, { dark: true, satellite: false }).layers;
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(style.layers[at(n.id as string)]).toEqual(n);
    expect(validateStyleMin(style as never)).toEqual([]);
    expect(dressStyle(raw, { style: DEFAULT_MAP_STYLE, dark: true }).style.layers.some((l) => l.id.startsWith("street-"))).toBe(false);
  });

  it("puts the names of the states over the radar and under everything that tells of a storm, and every other name over both", () => {
    const own = ownStyle({ look: "dark", lang: "en", origin: "https://x.example" });
    const order = dressStyle(own, { style: DEFAULT_MAP_STYLE, dark: true }).style.layers.map((l) => l.id);
    const at = (id: string) => order.indexOf(id);
    expect(at("place_state")).toBeGreaterThan(at(SLOTS.radar));
    for (const name of ["place_state", "place_island"]) for (const slot of [SLOTS.signs, SLOTS.tropical, SLOTS.warnings]) expect(at(name), slot).toBeLessThan(at(slot));
    for (const l of own.layers) if (l.type === "symbol" && !["place_state", "place_island"].includes(l.id)) expect(at(l.id), l.id).toBeGreaterThan(at(SLOTS.warnings));
    expect(new Set(order).size).toBe(order.length);
  });

  it("has county lines once: over the radar where the streets' lines are on, in the look somebody chose, else the basemap's", () => {
    const own = ownStyle({ look: "dark", lang: "en", origin: "https://x.example" });
    const counties = { show: "near", color: "#ff0000", width: 2 } as const;
    const find = (streets: StreetKind[]) => {
      const { layers } = dressStyle(own, { style: { ...DEFAULT_MAP_STYLE, counties }, dark: true, streets }).style;
      return ["boundary_county", "street-county-line"].map((id) => layers.find((l) => l.id === id) as BaseLayer | undefined);
    };
    const [under, over] = find(["county", "highway"]);
    expect(under!.layout!.visibility).toBe("none");
    expect(over!.paint).toMatchObject({ "line-color": "#ff0000", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.2, 12, 1.6] });
    const [kept, none] = find([]);
    expect([kept!.layout!.visibility, none]).toEqual(["visible", undefined]);
  });

  it("keeps the basemap's own layers as they came, and works without any", () => {
    expect(dressed.baseLayers).toEqual(RAW.layers);
    const plain = dressStyle(plainStyle(false) as StyleSpecification, { style: DEFAULT_MAP_STYLE, dark: false });
    expect(plain.style.layers.map((l) => l.id)).toEqual(["background", ...Object.values(SLOTS)]);
  });

  it("leaves the ground clear where something lies under the map, and says how it is in the end", () => {
    expect(dressed.background).toBeNull();
    const clear = dressStyle(RAW, { style: DEFAULT_MAP_STYLE, dark: false, clear: true });
    expect(clear.style.layers.find((l) => l.id === "background")!.paint).toMatchObject({ "background-opacity": 0 });
    expect(clear.background).toEqual({ id: "background", opacity: 1 });
    // Later changes are worked out from these.
    expect(clear.baseLayers.find((l) => l.id === "background")!.paint?.["background-opacity"]).toBeUndefined();
  });
});
