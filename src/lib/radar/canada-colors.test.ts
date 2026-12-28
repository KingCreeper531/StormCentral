import { describe, expect, it } from "vitest";
import { NOAA_REFLECTIVITY } from "../pro/scales";
import { latToY, lonToX } from "./nowcast-view";
import { CANADA_RAIN, dbzOfRain } from "./canada-colors";
import { INTL_RADARS } from "./intl";
import measured from "../pro/noaa-colors.json";
import { scaleOf } from "./picture-colors";
import { boxOf, dbzOf, keepBeyondNoaa, recolor } from "./recolor";

const color = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

it("the sentence reads NOAA's own colours as NOAA's values", () => {
  const all = Object.entries(measured);
  const read = dbzOf(Uint8ClampedArray.from(all.flatMap(([, c]) => [...c, 255])));
  all.forEach(([dbz], i) => expect(Math.abs(read[i]! - Number(dbz)), `${dbz} dBZ`).toBeLessThan(0.25));
});

describe("Canada's radar beside NOAA's", () => {
  it("is read back as the rain it was painted for", () => {
    const px = new Uint8ClampedArray(CANADA_RAIN.flatMap((s) => [...color(s.color), 255]));
    recolor(px, "canada", "noaa");
    const read = dbzOf(px);
    CANADA_RAIN.forEach((s, i) => expect(Math.abs(read[i]! - s.value), `${s.value} dBZ`).toBeLessThan(0.7));
  });

  it("reads rain rates as reflectivity", () => {
    expect(dbzOfRain(1)).toBeCloseTo(23, 0);
    expect(dbzOfRain(50)).toBeCloseTo(50, 0);
    const values = CANADA_RAIN.map((s) => s.value);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });

  it("is painted in NOAA's own colours, stronger rain in stronger ones, and stays as see-through", () => {
    const url = INTL_RADARS.eccc.tileUrl("2026-10-19T17:18:00Z");
    expect(scaleOf(url)).toBe("canada");
    // Light blue at 0.1 mm/h, blue at 1, yellow at 16, red at 64.
    const px = new Uint8ClampedArray(["#98cbff", "#009df8", "#fee900", "#fe016c"].flatMap((c) => [...color(c), 200]).concat([0, 0, 0, 0]));
    recolor(px, "canada", "noaa");
    const at = (i: number) => [...px.slice(i * 4, i * 4 + 4)];
    // 7, 24, 42 and 52 dBZ on NOAA's scale.
    const noaa = (dbz: number) => color(NOAA_REFLECTIVITY.stops.reduce((a, b) => (Math.abs(b.value - dbz) < Math.abs(a.value - dbz) ? b : a)).color);
    [7, 23.5, 42.4, 51.9].forEach((dbz, i) => expect(at(i)).toEqual([...noaa(dbz), 200]));
    expect(at(4)).toEqual([0, 0, 0, 0]);
  });

  it("starts where NOAA's pictures end", () => {
    // A picture from 54° to 56° north and 112° to 110° west, 100 rows high.
    const box = [lonToX(-112), latToY(54), lonToX(-110), latToY(56)] as const;
    const px = new Uint8ClampedArray(4 * 100 * 4).fill(255);
    keepBeyondNoaa(px, 4, box);
    const edge = Math.round(((latToY(56) - latToY(55)) / (latToY(56) - latToY(54))) * 100);
    const kept = Array.from({ length: 100 }, (_, y) => px[y * 16 + 3]! > 0);
    expect(kept.indexOf(false)).toBe(edge);
    expect(kept.lastIndexOf(true)).toBe(edge - 1);
  });

  it("keeps Newfoundland, east of them, and drops a picture that's all NOAA's", () => {
    // From 62° to 58° west, 40 columns; from 46° to 52° north, 60 rows.
    const px = new Uint8ClampedArray(40 * 60 * 4).fill(255);
    keepBeyondNoaa(px, 40, [lonToX(-62), latToY(46), lonToX(-58), latToY(52)]);
    const from = (lat: number) => {
      const y = Math.floor(((latToY(52) - latToY(lat)) / (latToY(52) - latToY(46))) * 60);
      return Array.from({ length: 40 }, (_, x) => px[(y * 40 + x) * 4 + 3]! > 0).indexOf(true);
    };
    expect([from(46.5), from(51.5)]).toEqual([20, 20]);
    // West of Newfoundland NOAA's picture is empty before its box ends: Marble Mountain's radar is only in Canada's.
    expect([from(48), from(49), from(50)]).toEqual([8, 8, 8]);
    // Around Grande Prairie it looks far above the snow: Spirit River's radar isn't in it either.
    const alberta = new Uint8ClampedArray(40 * 20 * 4).fill(255);
    keepBeyondNoaa(alberta, 40, [lonToX(-121), latToY(54), lonToX(-116), latToY(55)]);
    const row = (y: number) => Array.from({ length: 40 }, (_, x) => alberta[(y * 40 + x) * 4 + 3]! > 0);
    expect([row(3).indexOf(true), row(3).lastIndexOf(true), row(18).includes(true)]).toEqual([10, 31, false]);
    const all = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    keepBeyondNoaa(all, 4, [lonToX(-80), latToY(43), lonToX(-78), latToY(45)]);
    expect(all.every((v) => v === 0)).toBe(true);
  });

  it("finds the box in a tile's address", () => {
    expect(boxOf(INTL_RADARS.eccc.tileUrl("2026-10-19T17:18:00Z").replace("{bbox-epsg-3857}", "-1,2.5,3,4"))).toEqual([-1, 2.5, 3, 4]);
    expect(boxOf("https://example.com/1/2/3.png")).toBeNull();
  });
});
