import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { valueFromColor } from "../pro/sample";
import { hrrrTileUrl } from "../radar/hrrr";
import { mosaicOffsetFrames, ridgeTileUrl } from "../radar/frames";
import { radarKey } from "./radar-key";

const en = translator("en");
const at = new Date("2026-12-23T08:30:00Z");
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

describe("the radar's key", () => {
  it("has the colours of the picture on screen, not one set for all", () => {
    const now = radarKey("reflectivity", ridgeTileUrl("USCOMP", "N0Q", at), en).colors;
    const old = radarKey("reflectivity", ridgeTileUrl("USCOMP", "N0R", new Date("2005-05-12T22:00:00Z")), en).colors;
    expect(old[0]).toBe("#04e9e7");
    expect(now[0]).toBe("#536aa3");
    expect(now).toHaveLength(old.length);
    // The same newer colours: one radar's super-res, the stand-in when the list of scans is missing, future radar, NOAA's own.
    const same = [ridgeTileUrl("FWS", "N0B", at), mosaicOffsetFrames(at, 1)[0]!.tileUrl, hrrrTileUrl(at.getTime(), 60), "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?layers=conus_bref_qcd", null];
    for (const url of same) expect(radarKey("reflectivity", url, en).colors).toEqual(now);
  });
  it("means the same on NOAA's pictures, within one step", () => {
    const { colors } = radarKey("reflectivity", null, en);
    // Up to 50 dBZ: above it NOAA's ramp and IEM's change colour a few dBZ apart.
    colors.slice(0, 9).forEach((c, i) => expect(Math.abs(valueFromColor(rgb(c), NOAA_REFLECTIVITY.stops)!.value - (7.5 + i * 5)), c).toBeLessThanOrEqual(5));
  });
  it("runs from towards the radar to away from it for the wind", () => {
    for (const [family, code] of [["velocity", "N0G"], ["velocity", "N0V"], ["srv", "N0S"]] as const) {
      const { colors, low, high } = radarKey(family, ridgeTileUrl("GLD", code, at), en);
      expect([low, high]).toEqual(["Toward the radar", "Away"]);
      const red = (c: string) => rgb(c)[0] - rgb(c)[1];
      expect(red(colors[3]!), `${code} towards`).toBeLessThan(0);
      expect(red(colors.at(-4)!), `${code} away`).toBeGreaterThan(0);
    }
  });
});
