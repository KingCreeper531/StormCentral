import { describe, expect, it } from "vitest";
import { cellAt, HEIGHT, levelOf, WIDTH } from "../../mosaic/noaa";
import { haversineKm } from "../../src/lib/geo";
import { translator } from "../../src/lib/i18n/core";
import { airportsOf, momentOf, sentenceAt, toldBy } from "./check";

const now = Date.parse("2026-12-24T15:55:00Z");
const csv = `station,valid,lon,lat,tmpf,metar
DLH,2026-12-24 14:55,-92.1936,46.8421,20.00,KDLH 241455Z 04008KT 10SM OVC020 M07/M09 A3001 RMK AO2
DLH,2026-12-24 15:53,-92.1936,46.8421,21.20,KDLH 241553Z 04008KT 2SM -SN BR OVC011 M06/M08 A3001 RMK AO2 SNB20
SUW,2026-12-24 15:53,-92.09,46.69,M,KSUW 241553Z AUTO 04008KT 10SM CLR M06/M08 A3001 RMK AO1
CYQT,2026-12-24 15:53,-89.32,48.37,10.00,CYQT 241553Z 04008KT 2SM -SN OVC011 M12/M14 A3001 RMK AO2
`;
/** A mosaic with a round echo of `dbz`, `km` in radius, over a place. */
const mosaic = (p: { lat: number; lon: number }, dbz: number, km = 15) => {
  const m = new Uint8Array(WIDTH * HEIGHT);
  for (let lat = p.lat - 0.4; lat < p.lat + 0.4; lat += 0.01) for (let lon = p.lon - 0.6; lon < p.lon + 0.6; lon += 0.01) if (haversineKm(p, { lat, lon }) <= km) m[cellAt(lat, lon)] = levelOf(dbz);
  return m;
};

describe("the check of Radar's sentence", () => {
  const [duluth] = airportsOf(csv, now);

  it("takes the newest report of each US airport that can tell", () => {
    expect(airportsOf(csv, now)).toEqual([expect.objectContaining({ id: "DLH", falls: "-SN", at: now - 2 * 60_000, temp: expect.closeTo(-6) })]);
    expect(() => airportsOf("Too many requests", now)).toThrow("another format");
  });

  it("looks at a moment that has enough reports", () => {
    expect(airportsOf(csv, now - 30 * 60_000)).toEqual([expect.objectContaining({ id: "DLH", falls: "" })]);
    const reports = [10, 11, 12, 13, 30, 31, 50];
    expect([momentOf([20, 34, 60], reports, 13, 2), momentOf([20, 34, 60], reports, 13, 3), momentOf([20, 34, 60], reports, 13, 9), momentOf([100], reports, 13, 1)]).toEqual([34, 20, 20, null]);
  });

  it("reads the mosaic as the app reads the map, to the 5 dBZ", () => {
    const say = (dbz: number, airports = [duluth!].slice(1)) => sentenceAt(duluth!, { newer: mosaic(duluth!, dbz), gapMin: 1, ageMin: 2 }, airports, now, translator("en"));
    expect([4, 5, 9.5, 12, 15, 20].map((dbz) => toldBy(say(dbz)))).toEqual(["nothing", "probably", "probably", "probably", "here", "here"]);
    expect(toldBy(say(5, [duluth!]))).toBe("here");
    expect(toldBy(say(0, [duluth!]))).toBe("airport");
    expect(say(0).text).toBe("Radar shows nothing within 60 mi.");
  });

  it("sees which way rain moves from the older one", () => {
    const place = { lat: 40, lon: -95, temp: 10 };
    // 45 km west now, and 15 km further a quarter of an hour ago.
    const at = (km: number) => mosaic({ lat: 40, lon: -95 - km / 85.3 }, 30);
    expect(sentenceAt(place, { newer: at(45), older: at(60), gapMin: 15, ageMin: 0 }, [], now, translator("en")).text).toMatch(/^Light rain \d+ mi west, moving toward you/);
  });

  it("tells what a sentence says of the place from what it says of the airport", () => {
    const told = (meaning: string) => toldBy({ meaning });
    expect(["here-2-ending", "light-here", "light-probably-near-1-away", "light-maybe", "airport-SN-ice-maybe", "airport--SN-near-1-here", "near-1-here", "nothing"].map(told)).toEqual(["here", "here", "probably", "maybe", "maybe", "airport", "nothing", "nothing"]);
  });
});
