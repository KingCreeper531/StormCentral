import { featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import type { FeatureCollection } from "geojson";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { haversineKm } from "@/lib/geo";
import type { BaseLayer } from "@/lib/map/style";
import type { PlaceKind, StormPlace } from "@/lib/places/places";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { SignKey } from "./sign-key";
import {
  AIRPORT_SIGNS,
  apart,
  APART_M,
  DRAWING,
  AIRPORT_ZOOM,
  airportNameLayers,
  HOSPITAL_GROUPS,
  HOSPITAL_ROOM,
  HOSPITAL_SIGNS,
  HOSPITAL_SOURCE,
  HOSPITAL_ZOOM,
  hospitalHitLayer,
  hospitalLayers,
  hospitalRoomLayer,
  HOSPITALS_SRC,
  PLACE_SIGNS,
  PLACE_ZOOM,
  SELECTED_SIGN,
  selectedSignLayers,
  SIGN_KINDS,
  SIGN_SELECTED_SRC,
  signFeature,
  signHitLayer,
  signLayers,
  SIGNS_SRC,
  signsFrom,
  withoutSigned,
} from "./signs-style";

const FONT = ["Noto Sans Regular"];
const data: FeatureCollection = { type: "FeatureCollection", features: [] };
const problems = (source: string, layers: LayerSpecification[]) => {
  const style: StyleSpecification = { version: 8, glyphs: "https://example.com/{fontstack}/{range}.pbf", sources: { [source]: { type: "geojson", data } }, layers };
  return validateStyleMin(style).map((e) => e.message);
};

describe("sign layers", () => {
  // An invalid layer is silently left off the map.
  it.each([false, true])("are valid MapLibre style (raised: %s)", (raised) => {
    for (const look of ["night", "day"] as const) {
      for (const kinds of [SIGN_KINDS, ["school"], []] as const) expect(problems(SIGNS_SRC, [...signLayers(FONT, look, kinds, raised), signHitLayer(kinds, raised)])).toEqual([]);
      expect(problems(HOSPITALS_SRC, [...hospitalLayers(FONT, look), hospitalHitLayer(), hospitalRoomLayer(FONT, look)])).toEqual([]);
      expect(problems(SIGN_SELECTED_SRC, selectedSignLayers(FONT, look, raised))).toEqual([]);
    }
  });

  it("thin out instead of piling up, and airports are placed first", () => {
    const layers = signLayers(FONT, "night", SIGN_KINDS, false);
    const signs = layers.filter((l) => l.type === "symbol");
    expect(signs.map((l) => l.id)).toEqual([PLACE_SIGNS, AIRPORT_SIGNS]);
    for (const l of signs) for (const p of ["icon-allow-overlap", "icon-ignore-placement", "text-allow-overlap", "text-ignore-placement"]) expect(l.layout).not.toHaveProperty(p);
    // Only the open one is always there.
    expect(selectedSignLayers(FONT, "night", false).find((l) => l.id === SELECTED_SIGN)?.layout).toMatchObject({ "icon-allow-overlap": true });
  });

  it("nothing shows or is asked for farther out than its kind's zoom", () => {
    expect(signsFrom(["airport", "school"])).toBe(AIRPORT_ZOOM);
    expect(signsFrom(["school", "care"])).toBe(PLACE_ZOOM);
    expect(signLayers(FONT, "day", SIGN_KINDS, false).every((l) => l.minzoom! >= AIRPORT_ZOOM)).toBe(true);
  });

  it("have tidy names", () => {
    expect(signFeature({ id: "1", kind: "school", name: "MOORE HS", lat: 35, lon: -97 }).properties).toEqual({ id: "1", kind: "school", name: "Moore HS" });
    expect(signFeature({ id: "1", kind: "school", name: null, lat: 35, lon: -97 }).properties?.name).toBe("");
  });
});

describe("hospitals", () => {
  const layers = [...hospitalLayers(FONT, "night"), hospitalRoomLayer(FONT, "night")];
  const layer = (id: string) => layers.find((l) => l.id === id)!;

  it("always show their sign, alone or as one with a number, and only a name may go missing", () => {
    for (const id of [HOSPITAL_SIGNS, HOSPITAL_GROUPS, HOSPITAL_ROOM]) {
      expect(layer(id)).toMatchObject({ minzoom: HOSPITAL_ZOOM, layout: { "icon-allow-overlap": true } });
      // Then nothing else would keep off it.
      expect(layer(id).layout).not.toHaveProperty("icon-ignore-placement");
    }
    expect(layer(HOSPITAL_SIGNS).layout).toMatchObject({ "text-optional": true });
    expect(layer(HOSPITAL_GROUPS).layout).toMatchObject({ "text-allow-overlap": true });
  });

  it("are each a sign or in a group, never neither", () => {
    const [one, many] = [layer(HOSPITAL_SIGNS), layer(HOSPITAL_GROUPS)].map((l) => featureFilter((l as unknown as { filter: never }).filter, "f"));
    const shown = (properties: object) => [one!, many!].map((f) => f.filter({ zoom: 12 }, { type: 1, id: 1, properties, geometry: [] } as never, {} as never));
    expect(shown({ id: "1", name: "A" })).toEqual([true, false]);
    expect(shown({ cluster: true, point_count: 2 })).toEqual([false, true]);
  });

  const at = (id: string, lat: number, lon: number): StormPlace => ({ id, kind: "hospital", name: id, lat, lon });

  it("stand side by side when they are in one building, and stay on their points otherwise", () => {
    const far = at("far", 29.71, -95.4);
    const near = [at("b", 29.7077, -95.4004), at("a", 29.7077, -95.4004), at("c", 29.7077, -95.4003)];
    const placed = apart([far, ...near]);
    expect(placed).toHaveLength(4);
    expect(placed).toContain(far);
    for (const [i, p] of placed.entries()) for (const q of placed.slice(0, i)) expect(haversineKm(p, q) * 1000).toBeGreaterThanOrEqual(APART_M);
    // None is moved farther than next door, and the order they come in changes nothing.
    for (const p of near) expect(haversineKm(p, placed.find((q) => q.id === p.id)!) * 1000).toBeLessThan(30);
    const sorted = (all: StormPlace[]) => [...all].sort((a, b) => a.id.localeCompare(b.id));
    expect(sorted(apart([...near].reverse()))).toEqual(sorted(placed).filter((p) => p !== far));
  });

  it("have room for a sign each from the zoom where groups end", () => {
    // Guam: the farther south, the more ground in a pixel.
    const metres = (zoom: number, lat: number) => (78_271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
    expect(APART_M / metres(HOSPITAL_SOURCE.clusterMaxZoom + 1, 13)).toBeGreaterThan(HOSPITAL_SOURCE.clusterRadius);
  });

  it("emergency hospitals have the hospitals' sign", () => {
    expect(signFeature({ ...at("e", 32, -85), kind: "emergencyHospital" }).properties).toMatchObject({ id: "e", kind: "hospital" });
  });

  it("the signs that give way come from another source, without hospitals", () => {
    expect(JSON.stringify(signLayers(FONT, "night", ["hospital"], false).find((l) => l.id === PLACE_SIGNS))).not.toMatch(/"literal",\["hospital/);
    expect(signsFrom(["hospital", "school"])).toBe(HOSPITAL_ZOOM);
  });
});

describe("the key", () => {
  const key = (kinds: PlaceKind[]) => renderToString(createElement(SignKey, { kinds }));
  it("names the signs that are on the map, with their own drawings, and no others", () => {
    expect(key(["hospital", "school"])).toMatch(/Hospital.*School/s);
    expect(key(["hospital", "school"])).toContain(DRAWING.hospital[0]);
    expect(key(["hospital"])).not.toMatch(/School|airport/);
    expect(key([])).toBe("");
  });
});

describe("one name for each airport", () => {
  it("knows the base map's own names and ours", () => {
    const layers = [{ id: "Airport labels", type: "symbol", "source-layer": "aerodrome_label" }, { id: "Runway", type: "line", "source-layer": "aeroway" }] as BaseLayer[];
    expect(airportNameLayers(layers)).toEqual(["Airport labels", "own-airports"]);
  });
  it("leaves out only the airports with a sign", () => {
    const own = ["all", ["==", ["get", "kind"], "aerodrome"], ["has", "name"]] as never;
    expect(withoutSigned(own, [])).toBe(own);
    expect(withoutSigned(undefined, [])).toBeNull();
    const filter = withoutSigned(own, [[-97.6, 35.39], [-97.47, 35.25]])!;
    // Tile 10/234/403 holds Oklahoma City.
    const [z, x, y] = [10, 234, 403];
    const at = (lon: number, lat: number) => {
      const r = (lat * Math.PI) / 180;
      return { x: (((lon + 180) / 360) * 2 ** z - x) * 8192, y: (((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z - y) * 8192 };
    };
    const shown = (lon: number, lat: number) => featureFilter(filter, "layers[0].filter").filter({ zoom: z }, { type: 1, id: 1, properties: { kind: "aerodrome", name: "A" }, geometry: [[at(lon, lat)]] } as never, { z, x, y } as never);
    expect(shown(-97.605, 35.395)).toBe(false);
    expect(shown(-97.4, 35.41)).toBe(true);
  });
});
