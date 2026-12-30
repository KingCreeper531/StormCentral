import { describe, expect, it } from "vitest";
import { addRadars, INTL_RADARS, intlFrame, intlRadarsInView, intlMinutes, isOutside, matchFrames } from "./intl";
import "./intl-far";
import { jmaStamp, tableOf } from "./intl-table";
import { PRO_RADARS } from "./intl-pro";
import { gridTimes, parseJmaTimes } from "./intl-times";

it("asks for the same list of times while a loop's span changes by a few minutes with each scan", () => {
  const loop = (span: number) => [0, span * 60_000, Number.NaN];
  expect([56, 60, 66, 70].map((m) => intlMinutes(loop(m)))).toEqual([90, 90, 90, 90]);
  expect(intlMinutes(loop(120))).toBe(150);
  expect(intlMinutes(loop(240))).toBe(250);
  expect(intlMinutes([0])).toBe(60);
});

describe("international radar", () => {
  it("builds WMS tile templates with the time", () => {
    const url = INTL_RADARS.eccc.tileUrl("2026-10-19T17:18:00Z");
    expect(url).toContain("LAYERS=RADAR_1KM_RRAI");
    expect(url).toContain("BBOX={bbox-epsg-3857}");
    expect(url).toContain("TIME=2026-10-19T17%3A18%3A00Z");
    expect(PRO_RADARS.dwd.tileUrl("2026-10-19T17:20:00Z")).toMatch(/^https:\/\/maps\.dwd\.de\/geoserver\/dwd\/wms\?SERVICE=WMS/);
    expect(INTL_RADARS.brazil.tileUrl("2026-10-19T17:20:00Z")).toBe("/api/radar/own/brazil/20261019T1720/{z}/{x}/{y}.png");
  });

  it("uses JMA's stamps for its XYZ tiles and keeps observed frames only", () => {
    expect(jmaStamp("2026-10-19T17:25:00Z")).toBe("20261019172500");
    expect(INTL_RADARS.jma.tileUrl("2026-10-19T17:25:00Z")).toBe("https://www.jma.go.jp/bosai/jmatile/data/nowc/20261019172500/none/20261019172500/surf/hrpns/{z}/{x}/{y}.png");
    expect(
      parseJmaTimes([
        { basetime: "20261019172500", validtime: "20261019172500" },
        { basetime: "20261019172500", validtime: "20261019173000" },
        { basetime: "20261019172000", validtime: "20261019172000" },
      ]),
    ).toEqual(["2026-10-19T17:20:00Z", "2026-10-19T17:25:00Z"]);
  });

  it("lists grid times up to the newest that should be out", () => {
    const now = Date.parse("2026-10-19T17:33:20Z");
    const t = gridTimes({ stepMin: 5, latencyMin: 10 }, now, 20);
    expect(t.at(-1)).toBe("2026-10-19T17:20:00Z");
    expect(t[0]).toBe("2026-10-19T17:00:00Z");
    expect(t).toHaveLength(5);
  });

  it("picks the sources in view", () => {
    expect(intlRadarsInView([-114, 54, -108, 58]).map((r) => r.id)).toEqual(["eccc"]);
    // Germany's and the Netherlands' own are on the Pro page only: the shared picture has their radars.
    expect(intlRadarsInView([3, 47, 12, 55]).map((r) => r.id)).toEqual(["opera"]);
    // Athens, Ankara, Kyiv: in Europe's box, but none of its radars sees them.
    for (const [lat, lon] of [[37.98, 23.73], [39.9, 32.9], [50.45, 30.5]] as const) expect(intlRadarsInView([lon, lat, lon, lat])).toEqual([]);
    // São Paulo; Manaus and Buenos Aires, which none of Brazil's twelve sees.
    expect([[-23.55, -46.63], [-3.1, -60], [-34.6, -58.4]].map(([lat, lon]) => intlRadarsInView([lon!, lat!, lon!, lat!]).map((r) => r.id))).toEqual([["brazil"], [], []]);
    // Singapore's sees Malacca, and neither Kuala Lumpur nor Jakarta; a map there asks for it, and one of Guam doesn't.
    addRadars(tableOf(["singapore"], false));
    expect([[1.3, 103.8], [2.2, 102.25], [3.14, 101.69], [-6.2, 106.8]].map(([lat, lon]) => intlRadarsInView([lon!, lat!, lon!, lat!]).map((r) => r.id))).toEqual([["singapore"], ["singapore"], [], []]);
    expect([isOutside([103, 0.8, 104.5, 1.9]), isOutside([140, 9, 150, 18]), isOutside([-100, 20, -60, 50])]).toEqual([true, false, false]);
    addRadars(tableOf(["opera", "brazil"], false));
    expect(intlRadarsInView([130, 30, 140, 40]).map((r) => r.id)).toEqual(["jma"]);
    expect(intlRadarsInView(null)).toEqual([]);
  });

  it("leaves Canada to NOAA's mosaic as far as that goes, and takes over beyond it", () => {
    const at = (lat: number, lon: number, d = 1.5) => intlRadarsInView([lon - d, lat - d, lon + d, lat + d]).map((r) => r.id);
    // Toronto, Edmonton, Vancouver, Halifax: the same radars are in NOAA's.
    for (const [lat, lon] of [[43.7, -79.4], [53.5, -113.5], [49.3, -123.1], [44.6, -63.6]] as const) expect(at(lat, lon)).toEqual([]);
    // Fort McMurray, Fort St. John, St. John's.
    for (const [lat, lon] of [[56.7, -111.4], [56.2, -120.8], [47.6, -52.7]] as const) expect(at(lat, lon)).toEqual(["eccc"]);
    // Off Corner Brook, inside NOAA's box where nothing is in it; the Gulf further west, which no radar sees.
    expect([at(49, -60.7, 0.2), at(49, -62.5, 0.2)]).toEqual([["eccc"], []]);
    // South of Grande Prairie, which NOAA's mosaic only sees from far above; Edmonton, whose radar it has.
    expect([at(54.7, -118.5, 0.2), at(53.5, -113.5, 0.2)]).toEqual([["eccc"], []]);
    // Yellowknife and Iqaluit: inside the composite's box, but no radar sees them.
    for (const [lat, lon] of [[62.5, -114.4], [63.7, -68.5]] as const) expect(at(lat, lon)).toEqual([]);
  });

  it("asks for a time the way the services write it", () => {
    const url = intlFrame(INTL_RADARS.eccc, "2026-10-19T17:18:00.000Z").tileUrl;
    expect(url).toContain("TIME=2026-10-19T17%3A18%3A00Z");
  });

  it("time-matches a source to the loop, sharing frames and leaving gaps empty", () => {
    const times = ["2026-10-19T17:00:00Z", "2026-10-19T17:06:00Z", "2026-10-19T17:12:00Z"];
    const loop = ["2026-10-19T16:40:00Z", "2026-10-19T17:02:00Z", "2026-10-19T17:05:00Z", "2026-10-19T17:13:00Z", "2026-10-19T17:40:00Z"].map(Date.parse);
    const m = matchFrames(INTL_RADARS.eccc, times, loop, 14);
    // 16:40 is before the first scan; 17:05 takes 17:06 (a minute of clock slack); 17:40 is too far past 17:12.
    expect(m.index).toEqual([-1, 0, 1, 2, -1]);
    expect(m.frames.map((f) => new Date(f.time).toISOString())).toEqual(["2026-10-19T17:00:00.000Z", "2026-10-19T17:06:00.000Z", "2026-10-19T17:12:00.000Z"]);
    expect(m.frames[0]!.bounds).toEqual(INTL_RADARS.eccc.bounds);
  });
});
