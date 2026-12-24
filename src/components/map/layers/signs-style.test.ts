import { featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import type { FeatureCollection } from "geojson";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import type { BaseLayer } from "@/lib/map/style";
import {
  AIRPORT_SIGNS,
  AIRPORT_ZOOM,
  airportNameLayers,
  isSignKind,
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

  it("have no hospital, and tidy names", () => {
    expect(isSignKind("hospital") || isSignKind("emergencyHospital")).toBe(false);
    expect(signFeature({ id: "1", kind: "school", name: "MOORE HS", lat: 35, lon: -97 }).properties).toEqual({ id: "1", kind: "school", name: "Moore HS" });
    expect(signFeature({ id: "1", kind: "school", name: null, lat: 35, lon: -97 }).properties?.name).toBe("");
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
