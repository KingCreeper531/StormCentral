import { describe, expect, it } from "vitest";
import { PHOTO_LEFT, photoOpacity } from "./photo-layers";
import { photoPaint, SATELLITE_MAP_SOURCE, satelliteMapPlan } from "./satellite-map";

// The start of CARTO's dark-matter style (positron has the same layers), then ours.
const CARTO = [
  ["background", "background"],
  ["landcover", "fill"],
  ["park_national_park", "fill"],
  ["landuse", "fill"],
  ["waterway", "line"],
  ["boundary_state", "line"],
  ["water", "fill"],
  ["road_mot_fill_noramp", "line"],
  ["building", "fill"],
  ["building-top", "fill"],
  ["boundary_country_inner", "line"],
  ["place_city_r6", "symbol"],
] as const;
const OURS = [
  ["slot-base", "background"],
  ["slot-satellite", "background"],
  ["sat-1760000000000", "raster"],
  ["plg-abc-true-color", "raster"],
  ["radar-0", "raster"],
] as const;
const layers = [...CARTO, ...OURS].map(([id, type]) => ({ id, type }));
const basemap = new Set(CARTO.map(([id]) => id));

describe("satelliteMapPlan", () => {
  it("goes just above the background and hides the basemap's area fills", () => {
    const plan = satelliteMapPlan(layers, basemap);
    expect(plan.before).toBe("landcover");
    expect(plan.hide).toEqual(["landcover", "park_national_park", "landuse", "water", "building", "building-top"]);
  });

  it("restyles only the basemap's labels", () => {
    expect(satelliteMapPlan(layers, basemap).labels).toEqual(["place_city_r6"]);
  });

  it("never touches our layers (GOES, plugins, radar) or the basemap's lines and labels", () => {
    const { hide } = satelliteMapPlan(layers, basemap);
    for (const [id] of OURS) expect(hide).not.toContain(id);
    for (const id of ["waterway", "boundary_state", "road_mot_fill_noramp", "boundary_country_inner", "place_city_r6"]) expect(hide).not.toContain(id);
  });

  it("copes with a basemap that's only a background", () => {
    expect(satelliteMapPlan([{ id: "bg", type: "background" }, { id: "slot-base", type: "background" }], new Set(["bg"]))).toEqual({ before: undefined, hide: [], labels: [] });
  });
});

describe("SATELLITE_MAP_SOURCE", () => {
  it("is the CC BY 2016 mosaic (later years are non-commercial), attributed", () => {
    const [t] = SATELLITE_MAP_SOURCE.tiles;
    expect(t).toMatch(/^https:\/\/tiles\.maps\.eox\.at\/wmts\/1\.0\.0\/s2cloudless_3857\/default\/g\/\{z\}\/\{y\}\/\{x\}\.jpg$/);
    expect(SATELLITE_MAP_SOURCE.attribution).toMatch(/EOX.*Copernicus Sentinel data 2016.*CC BY 4\.0/);
  });
});

describe("photoOpacity", () => {
  it("fades the blur past the last sharp zoom, unless there are no houses of ours to come instead", () => {
    expect(photoOpacity([], false)).toEqual(["interpolate", ["linear"], ["zoom"], 16.3, 1, 17, 0.45]);
    expect(photoOpacity([12.5, 0, 13.1, 1], false, PHOTO_LEFT.sharp)).toEqual(["interpolate", ["linear"], ["zoom"], 12.5, 0, 13.1, 1, 16.3, 1, 17, 0.8]);
    expect(photoOpacity([], true)).toBe(1);
    expect(photoOpacity([12.5, 0, 13.1, 1], true)).toEqual(["interpolate", ["linear"], ["zoom"], 12.5, 0, 13.1, 1]);
  });
});

describe("photoPaint", () => {
  const at = (v: unknown, z: number) => {
    if (typeof v === "number") return v;
    const s = (v as unknown[]).slice(3) as number[];
    if (z <= s[0]!) return s[1]!;
    if (z >= s[2]!) return s[3]!;
    return s[1]! + ((s[3]! - s[1]!) * (z - s[0]!)) / (s[2]! - s[0]!);
  };
  const themes = ["dark", "light"] as const;

  it("keeps the world's pictures as dim as ever far out in color", () => {
    expect(at(photoPaint("dark", "color")["raster-brightness-max"], 9)).toBe(0.72);
    expect(at(photoPaint("light", "color")["raster-brightness-max"], 9)).toBe(0.88);
  });

  it("takes the color out of both for black and white, and only then", () => {
    for (const theme of themes) for (const sharp of [false, true]) {
      expect(photoPaint(theme, "gray", sharp)["raster-saturation"]).toBe(-1);
      expect(photoPaint(theme, "color", sharp)["raster-saturation"]).toBe(0);
    }
  });

  it("gives the sharp ones light and contrast close in, for houses under the radar", () => {
    for (const theme of themes) for (const look of ["color", "gray"] as const) {
      const p = photoPaint(theme, look, true);
      expect(at(p["raster-contrast"], 12.5)).toBe(0);
      expect(at(p["raster-contrast"], 15)).toBe(look === "gray" ? 0.25 : 0.2);
      expect(at(p["raster-brightness-max"], 15)).toBeGreaterThanOrEqual(at(p["raster-brightness-max"], 12.5));
    }
  });

  it("keeps black and white short of white, the radar's color for hail", () => {
    for (const theme of themes) expect(at(photoPaint(theme, "gray", true)["raster-brightness-max"], 16)).toBeLessThanOrEqual(0.8);
  });

  it("sets the same values for every look, so another one leaves nothing behind", () => {
    const keys = Object.keys(photoPaint("dark", "color"));
    for (const theme of themes) for (const look of ["color", "gray"] as const) for (const sharp of [false, true]) expect(Object.keys(photoPaint(theme, look, sharp))).toEqual(keys);
  });
});
