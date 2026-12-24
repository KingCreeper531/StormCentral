import { describe, expect, it } from "vitest";
import { GROUND_YEARS, overUS, savesData, sharpGround } from "./sharp-ground";

const around = (lat: number, lon: number, d = 0.03) => ({ west: lon - d, south: lat - d, east: lon + d, north: lat + d });

describe("sharpGround", () => {
  it("asks the USGS for tile zooms 14 to 16 only, from map zoom 12.5", () => {
    const { from, source, opacity } = sharpGround(false);
    expect(from).toBe(12.5);
    expect(source).toMatchObject({ type: "raster", tileSize: 256, minzoom: 14, maxzoom: 16 });
    expect(source.tiles).toEqual(["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"]);
    expect(opacity.slice(3)).toEqual([12.5, 0, 13.1, 1]);
  });

  it("starts where tile zoom 14 is due, also with the bigger tiles of someone who saves data", () => {
    for (const saving of [false, true]) {
      const { from, source } = sharpGround(saving);
      // How MapLibre picks a raster tile's zoom.
      expect(Math.round(from + Math.log2(512 / source.tileSize))).toBe(source.minzoom);
    }
    expect(sharpGround(true).source.tileSize).toBe(512);
  });

  it("credits both and says the years", () => {
    const { attribution } = sharpGround(false).source;
    expect(attribution).toContain("USDA, USGS The National Map: Orthoimagery");
    expect(attribution).toContain("U.S. Geological Survey, National Geospatial Program");
    expect(attribution).toContain(`${GROUND_YEARS.from}-${GROUND_YEARS.to}`);
    // MapLibre and the picture on air split credits at this.
    expect(attribution).not.toContain("|");
  });
});

describe("savesData", () => {
  it("is for data saver and slow lines; browsers that don't say get everything", () => {
    expect(savesData({ saveData: true, effectiveType: "4g" })).toBe(true);
    for (const effectiveType of ["slow-2g", "2g", "3g"]) expect(savesData({ effectiveType })).toBe(true);
    expect(savesData({ saveData: false, effectiveType: "4g" })).toBe(false);
    expect(savesData(undefined)).toBe(false);
  });
});

describe("overUS", () => {
  it("covers every state and territory", () => {
    for (const [lat, lon] of [[35.33, -97.49], [61.2, -149.9], [52.9, 173.1], [21.3, -157.9], [18.4, -66.1], [13.45, 144.75], [-14.3, -170.7], [25.9, -97.5]] as const) expect(overUS(around(lat, lon))).toBe(true);
  });
  it("leaves the rest of the world out", () => {
    for (const [lat, lon] of [[51.5, -0.1], [35.7, 139.7], [19.4, -99.1], [-33.9, 151.2], [53.5, -113.5], [22, -80]] as const) expect(overUS(around(lat, lon))).toBe(false);
  });
  it("works when the map was turned around the world, or lies across the date line", () => {
    expect(overUS(around(35.33, 262.51))).toBe(true);
    expect(overUS(around(35.33, -457.49))).toBe(true);
    expect(overUS(around(52, 180, 0.5))).toBe(true);
    expect(overUS(around(52, -180, 0.5))).toBe(true);
    expect(overUS(around(51.5, 359.9))).toBe(false);
  });
});
