import { describe, expect, it } from "vitest";
import { looksLikeAddress, parseCensusMatches, titleCase } from "./address";
import { parseLsrGeoJson } from "./storm-parse";
import { hailSizeName, parsePointWarnings, parseStormAttrsCsv, radarImageUrl, stormDay, summarize, timelineSlots } from "./storm-history-parse";

// The May 16, 2025 hailstorm near La Center, Kentucky (rows trimmed from IEM's archives).
const PLACE = { lat: 37.07, lon: -88.98 };
const CSV = `VALID,STORM_ID,NEXRAD,AZIMUTH,RANGE,TVS,MESO,POSH,POH,MAX_SIZE,VIL,MAX_DBZ,MAZ_DBZ_H,TOP,DRCT,SKNT,LAT,LON
202505162130,L1,PAH,250,27,NONE,8,100,100,3.0,70,70,16.3,42.3,267,49,37.10,-88.90
202505162144,H4,NQA,40,207,NONE,9,100,100,3.0,67,67,16.3,42.3,267,49,37.075,-88.99
202505162149,E3,VWX,220,168,NONE,9,100,100,4.0,70,70,16.3,42.3,267,49,37.06,-89.05
202505162149,Z9,DVN,220,400,NONE,9,100,100,4.5,70,70,16.3,42.3,267,49,37.07,-88.98
202505162150,Q1,PAH,250,90,NONE,0,40,100,2.0,70,70,16.3,42.3,267,49,37.70,-88.20
202505170130,K2,PAH,250,27,NONE,0,0,60,0.5,50,55,16.3,42.3,267,49,37.08,-88.97
202505171300,K3,PAH,250,27,NONE,0,90,100,2.5,50,55,16.3,42.3,267,49,37.07,-88.98
garbage,row
202505162155,X1,PAH,250,27,NONE,0,40,100,-999,50,55,16.3,42.3,267,49,abc,-88.98`;

const LSR = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [-88.97, 37.1] }, properties: { valid: "2025-05-16T21:45:00Z", type: "H", typetext: "HAIL", magnitude: 4.5, unit: "Inch", qualifier: "M", city: "2 NNE La Center", county: "Ballard", state: "KY", source: "Public" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [-89.02, 37.08] }, properties: { valid: "2025-05-16T21:44:00Z", type: "H", typetext: "HAIL", magnitude: 2.75, unit: "Inch", city: "1 S Barlow", county: "Ballard", state: "KY" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [-88.5, 37.5] }, properties: { valid: "2025-05-16T22:00:00Z", type: "H", typetext: "HAIL", magnitude: 5, unit: "Inch", city: "Far away", state: "KY" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [-88.98, 37.07] }, properties: { valid: "2025-05-15T22:00:00Z", type: "H", typetext: "HAIL", magnitude: 3, unit: "Inch", city: "The day before", state: "KY" } },
  ],
};

const SBW = {
  sbws: [
    { phenomena: "TO", significance: "W", eventid: 121, wfo: "PAH", issue: "2025-05-16T21:27Z", expire: "2025-05-16T22:15Z", name: "Tornado Warning", issue_hailtag: 3.0, issue_tornadotag: "OBSERVED", url: "/vtec/?year=2025&wfo=KPAH&phenomena=TO&significance=W&eventid=0121" },
    { phenomena: "TO", significance: "W", eventid: 121, wfo: "PAH", issue: "2025-05-16T21:27Z", expire: "2025-05-16T22:15Z", name: "Tornado Warning" },
    { phenomena: "SV", significance: "A", eventid: 300, wfo: "SPC", issue: "2025-05-16T18:00Z", expire: "2025-05-17T02:00Z", name: "Severe Thunderstorm Watch" },
    { phenomena: "SV", significance: "W", eventid: 90, wfo: "PAH", issue: "2025-05-16T08:00Z", expire: "2025-05-16T09:00Z", name: "Severe Thunderstorm Warning" },
    { phenomena: "SV", significance: "W", eventid: 140, wfo: "PAH", issue: "2025-05-17T00:09Z", expire: "2025-05-17T00:35Z", name: "Severe Thunderstorm Warning", issue_windtag: 60, url: "javascript:alert(1)" },
  ],
};

describe("stormDay", () => {
  const now = Date.UTC(2026, 10, 30, 18);
  it("runs from 12:00 UTC to 12:00 UTC the next day", () => {
    expect(stormDay("2025-05-16", now)).toEqual({ date: "2025-05-16", start: Date.UTC(2025, 4, 16, 12), end: Date.UTC(2025, 4, 17, 12) });
  });
  it("rejects dates that aren't real, are too old or are in the future", () => {
    for (const bad of ["2025-02-30", "2025-5-16", "", null, "2007-12-31", "2026-12-01", "nonsense"]) expect(stormDay(bad, now)).toBeNull();
    expect(stormDay("2008-01-01", now)).not.toBeNull();
  });
});

describe("parseStormAttrsCsv", () => {
  it("reads the rows and skips junk", () => {
    const cells = parseStormAttrsCsv(CSV);
    expect(cells).toHaveLength(7);
    expect(cells[0]).toMatchObject({ time: "2025-05-16T21:30:00.000Z", radar: "PAH", stormId: "L1", maxSize: 3, posh: 100, poh: 100, rangeKm: 27, lat: 37.1, lon: -88.9 });
  });
  it("returns nothing for a body that isn't the CSV (an error page)", () => {
    expect(parseStormAttrsCsv("ERROR: no results found for your query")).toEqual([]);
    expect(parseStormAttrsCsv("")).toEqual([]);
  });
});

describe("parsePointWarnings", () => {
  const day = stormDay("2025-05-16", Date.UTC(2026, 0, 1))!;
  it("keeps the warnings in effect during the day, once each, with their tags", () => {
    const w = parsePointWarnings(SBW, day.start, day.end);
    expect(w.map((x) => x.name)).toEqual(["Tornado Warning", "Severe Thunderstorm Warning"]);
    expect(w[0]).toMatchObject({ office: "PAH", hailInches: 3, tornado: "OBSERVED", url: "https://mesonet.agron.iastate.edu/vtec/?year=2025&wfo=KPAH&phenomena=TO&significance=W&eventid=0121" });
    expect(w[1]).toMatchObject({ windMph: 60, hailInches: null, url: null });
  });
  it("tolerates junk", () => {
    expect(parsePointWarnings(null, day.start, day.end)).toEqual([]);
    expect(parsePointWarnings({ sbws: [null, 3, {}] }, day.start, day.end)).toEqual([]);
  });
});

describe("summarize", () => {
  const day = stormDay("2025-05-16", Date.UTC(2026, 0, 1))!;
  const h = summarize({ place: PLACE, day, cells: parseStormAttrsCsv(CSV), reports: parseLsrGeoJson(LSR), warnings: parsePointWarnings(SBW, day.start, day.end), radars: ["KPAH", "KVWX"], timeZone: "America/Chicago" });

  it("takes the largest hail estimate from nearby cells of radars in range", () => {
    // The 4.5 in from 400 km away (beyond the algorithm's range) and the far cell don't count.
    expect(h.hail).toMatchObject({ inches: 4, posh: 100, radar: "VWX", time: "2025-05-16T21:49:00.000Z" });
    expect(h.hail!.distanceKm).toBeGreaterThan(5);
    expect(h.hail!.distanceKm).toBeLessThan(8);
    expect(h.peak).toBe("2025-05-16T21:49:00.000Z");
  });

  it("builds the timeline from nearby cells within the day", () => {
    expect(h.timeline.map((b) => [b.time.slice(11, 16), b.inches])).toEqual([
      ["21:30", 3],
      ["21:40", 4],
      ["01:30", 0.5],
    ]);
    const slots = timelineSlots(h.timeline);
    expect(slots[0]!.time).toBe("2025-05-16T21:30:00.000Z");
    expect(slots.at(-1)!.time).toBe("2025-05-17T01:30:00.000Z");
    expect(slots).toHaveLength(25);
    expect(slots.filter((s) => s.inches != null)).toHaveLength(3);
  });

  it("keeps reports within the radius and the day, nearest-first on ties", () => {
    expect(h.reports.map((r) => r.place)).toEqual(["1 S Barlow", "2 NNE La Center"]);
    expect(h.largestHailReport).toMatchObject({ magnitude: 4.5, place: "2 NNE La Center" });
    expect(h.largestHailReport!.distanceMi).toBeCloseTo(2.2, 0);
  });

  it("lists what couldn't be read, and still reports the rest", () => {
    const partial = summarize({ place: PLACE, day, cells: null, reports: [], warnings: null, radars: [] });
    expect(partial.missing).toEqual(["radar", "warnings"]);
    expect(partial.hail).toBeNull();
    expect(partial.peak).toBeNull();
    expect(partial.timeZone).toBeNull();
  });

  it("falls back to the biggest report, then the first warning, for the radar picture's time", () => {
    const noCells = summarize({ place: PLACE, day, cells: [], reports: parseLsrGeoJson(LSR), warnings: [], radars: [] });
    expect(noCells.peak).toBe("2025-05-16T21:45:00.000Z");
    const onlyWarnings = summarize({ place: PLACE, day, cells: [], reports: [], warnings: parsePointWarnings(SBW, day.start, day.end), radars: [] });
    expect(onlyWarnings.peak).toBe("2025-05-16T21:27:00.000Z");
  });
});

describe("radarImageUrl", () => {
  it("centres a 4:3 picture on the place at the 5-minute scan", () => {
    const url = new URL(radarImageUrl(PLACE, "2025-05-16T21:49:30Z"));
    expect(url.searchParams.get("ts")).toBe("202505162145");
    const [w, s, e, n] = url.searchParams.get("bbox")!.split(",").map(Number);
    expect((w! + e!) / 2).toBeCloseTo(PLACE.lon, 3);
    expect((s! + n!) / 2).toBeCloseTo(PLACE.lat, 3);
    expect(url.searchParams.getAll("layers[]")).toContain("nexrad");
  });
});

describe("hailSizeName", () => {
  it("names the size at or just under the estimate", () => {
    expect(hailSizeName(1)).toBe("quarter size");
    expect(hailSizeName(1.8)).toBe("golf ball size");
    expect(hailSizeName(4)).toBe("softball size");
    expect(hailSizeName(0.25)).toBeNull();
  });
});

describe("addresses", () => {
  it("tells a street address from a town name", () => {
    expect(looksLikeAddress("123 Main St, Springfield")).toBe(true);
    expect(looksLikeAddress("4500 W 12th Ave")).toBe(true);
    expect(looksLikeAddress("Paducah")).toBe(false);
    expect(looksLikeAddress("12")).toBe(false);
  });
  it("reads the Census geocoder's matches", () => {
    const raw = { result: { addressMatches: [{ matchedAddress: "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500", coordinates: { x: -77.03535, y: 38.89871 } }, { matchedAddress: "BAD", coordinates: { x: "x" } }] } };
    expect(parseCensusMatches(raw)).toEqual([{ address: "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500", lat: 38.89871, lon: -77.03535 }]);
    expect(parseCensusMatches({})).toEqual([]);
  });
  it("writes matched addresses in title case", () => {
    expect(titleCase("1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500")).toBe("1600 Pennsylvania Ave NW, Washington, DC, 20500");
  });
});
