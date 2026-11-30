import { describe, expect, it } from "vitest";
import { narration } from "../narration";
import { drawn, oddsAt, pickLead, REGIONS, regionLeans, rewind, seasonalText, seasonOf, sideOf, summarize, withoutSpecks, type OutlookCollection, type OutlookFeature } from "./seasonal";

/** A lon/lat box as a CPC outlook polygon. */
const box = (cat: string, prob: number, [w, s, e, n]: [number, number, number, number], holes: number[][][] = []): OutlookFeature => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]], ...holes] },
  properties: { cat, prob, valid_seas: "DJF 2026-2027", fcst_date: Date.parse("2026-10-15T00:00:00Z") },
});
const fc = (...features: OutlookFeature[]): OutlookCollection => ({ type: "FeatureCollection", features });

// Like NOAA's 2026-27 Winter Outlook: warmer across the north (most likely around the Great Lakes), wetter across the south.
const TEMP = fc(box("EC", 33, [-180, 10, -50, 75]), box("Above", 33, [-130, 40.3, -66, 50]), box("Above", 40, [-126, 41, -67, 50]), box("Above", 50, [-90, 40.5, -77, 47]));
const PRCP = fc(box("Above", 33, [-125, 24, -74, 38]), box("Above", 40, [-125, 24, -79, 37]), box("Below", 33, [-118, 43.5, -104, 49]));
const WINTER = seasonOf("DJF 2026-2027")!;

describe("seasonal outlook", () => {
  it("winds rings clockwise for d3, the short way across the 180th meridian too", () => {
    // GeoJSON order (counterclockwise) is turned round; a clockwise ring is left alone.
    const mainland = [[-150, 60], [-140, 60], [-140, 65], [-150, 65], [-150, 60]];
    expect(rewind([mainland])[0]).toEqual([...mainland].reverse());
    expect(rewind([[...mainland].reverse()])[0]).toEqual([...mainland].reverse());
    // The Aleutians, 170°E to 165°W, counterclockwise: measured the long way round this ring
    // would look clockwise and be left as it was, which d3 would draw as the whole globe.
    const aleutians = [[170, 50], [-165, 50], [-165, 56], [170, 56], [170, 50]];
    expect(rewind([aleutians])[0]).toEqual([...aleutians].reverse());
    // Holes go the other way.
    const hole = [[-145, 61], [-145, 63], [-142, 63], [-142, 61], [-145, 61]];
    expect(rewind([mainland, hole])[1]).toEqual([...hole].reverse());
  });

  it("drops the specks CPC's simplified shapes are full of (one drew the Winter Outlook all orange)", () => {
    const square = (x: number, y: number, k: number) => [[x, y], [x + k, y], [x + k, y + k], [x, y + k], [x, y]];
    // Flattened to a line along a parallel: no area, so no telling which way round it goes.
    const flat = [[-150, 60], [-149.95, 60], [-149.9, 60], [-150, 60]];
    expect(withoutSpecks([[square(-150, 60, 1)], [flat], [square(-140, 60, 0.01)], [[[-150, 60], [-149, 61], [-150, 60]]]])).toEqual([[square(-150, 60, 1)]]);
    // A speck of a hole goes; a real hole stays; a polygon whose outer ring is a speck goes with its holes.
    expect(withoutSpecks([[square(-100, 30, 10), square(-96, 34, 1), square(-90, 35, 0.001)]])).toEqual([[square(-100, 30, 10), square(-96, 34, 1)]]);
    // Like the real Alaska piece: hundreds of fragments with specks among them. Every polygon left is wound
    // clockwise for d3 (negative planar area) and the shape is drawn as a MultiPolygon.
    const pieces = [[square(-147, 60, 0.5)], [flat], [square(-145, 61, 0.3)], [[[-146, 62], [-145.9, 62], [-145.8, 62], [-146, 62]]]];
    const out = drawn(fc({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: pieces }, properties: { cat: "Above", prob: 50 } }, { type: "Feature", geometry: { type: "Polygon", coordinates: [flat] }, properties: { cat: "Below", prob: 40 } }));
    expect(out.features).toHaveLength(1);
    const polys = out.features[0]!.geometry.coordinates;
    expect(polys).toHaveLength(2);
    const planar = (r: number[][]) => r.reduce((t, [x, y], i) => t + x! * r[(i + 1) % r.length]![1]! - r[(i + 1) % r.length]![0]! * y!, 0);
    for (const p of polys) expect(planar(p[0]!)).toBeLessThan(0);
  });

  it("reads CPC's seasons, across the new year too", () => {
    expect(WINTER).toMatchObject({ code: "DJF", name: "Winter", month: 11, year: 2026, range: "Dec 2026 – Feb 2027", spoken: "December through February", years: "2026-27" });
    expect(seasonOf("NDJ 2026-2027")).toMatchObject({ name: null, range: "Nov 2026 – Jan 2027", years: "2026-27" });
    expect(seasonOf("JFM 2027")).toMatchObject({ name: null, month: 0, range: "Jan 2027 – Mar 2027", years: "2027" });
    expect(seasonOf("MAM 2027")?.name).toBe("Spring");
    expect(seasonOf("XYZ 2027")).toBeNull();
    expect(seasonOf("")).toBeNull();
  });

  it("shows the next winter, spring, summer or fall when it starts within two months", () => {
    expect(pickLead("NDJ 2026-2027", "DJF 2026-2027")).toBe(2); // October: the Winter Outlook
    expect(pickLead("DJF 2026-2027", "JFM 2027")).toBe(1); // November
    expect(pickLead("JFM 2027", "FMA 2027")).toBe(1); // December: the next three months
  });

  it("finds the highest odds at a point, outside holes and in multipolygons", () => {
    expect(oddsAt(TEMP, [-83.05, 42.33])).toEqual({ cat: "Above", prob: 50 });
    expect(oddsAt(TEMP, [-97.52, 35.47])).toBeNull(); // equal chances
    const holed = fc(box("Below", 40, [-100, 30, -90, 40], [[[-96, 34], [-94, 34], [-94, 36], [-96, 36], [-96, 34]]]));
    expect(oddsAt(holed, [-95, 35])).toBeNull();
    expect(oddsAt(holed, [-98, 35])).toEqual({ cat: "Below", prob: 40 });
    const multi: OutlookCollection = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "MultiPolygon", coordinates: [box("x", 0, [0, 0, 1, 1]).geometry!.coordinates as number[][][], box("x", 0, [5, 5, 6, 6]).geometry!.coordinates as number[][][]] }, properties: { cat: "Normal", prob: 40 } }] };
    expect(oddsAt(multi, [5.5, 5.5])).toEqual({ cat: "Normal", prob: 40 });
  });

  it("names the regions where most of their cities lean the same way", () => {
    const leans = regionLeans(TEMP);
    expect(leans.every((l) => l.cat === "Above")).toBe(true);
    expect(leans.map((l) => l.region.name)).toEqual(expect.arrayContaining(["Pacific Northwest", "Northern Plains", "Great Lakes", "Northeast"]));
    expect(leans.map((l) => l.region.name)).not.toContain("Southern Plains");
    expect(leans.find((l) => l.region.name === "Great Lakes")!.prob).toBe(50);
    expect(leans.find((l) => l.region.name === "Northeast")!.prob).toBe(40);
    expect(sideOf(leans.map((l) => l.region))).toBe("north");
    expect(sideOf(REGIONS.filter((r) => ["Southwest", "Southern Plains", "Florida"].includes(r.name)))).toBe("south");
    expect(sideOf(REGIONS.slice(0, 2))).toBeNull();
    // NOAA's 2026-27 winter: wetter across the southern tier and up the East Coast.
    const wet = REGIONS.filter((r) => ["California", "Southwest", "Southern Plains", "Southeast", "Florida", "Mid-Atlantic", "Northeast", "Ohio Valley"].includes(r.name));
    expect(sideOf(wet)).toBe("south and east");
  });

  it("writes the lines, the panel and the headline from the leans", () => {
    const t = summarize("temp", TEMP, WINTER);
    expect(t.lines[0]).toBe("Warmer than normal is favored across much of the north, including the Upper Midwest, the Great Lakes and the Pacific Northwest.");
    expect(t.lines[1]).toBe("The odds are highest in the Upper Midwest: 50 percent or more for a warmer than normal winter.");
    expect(t.panel[0]).toMatch(/^Warmer: Pacific Northwest, .*Northeast$/);
    expect(t.headline).toBe("Warmer North");
    const p = summarize("prcp", PRCP, WINTER);
    expect(p.headline).toBe("Wetter South");
    expect(p.lines[1]).toBe("Drier than normal is favored across the Northern Rockies.");
    expect(p.panel).toEqual([expect.stringMatching(/^Wetter: California, .*Florida/), "Drier: Northern Rockies"]);
    expect(p.headlineEs).toBe("Más húmedo en el sur");
  });

  it("says so when nothing leans", () => {
    const s = summarize("temp", fc(box("EC", 33, [-180, 10, -50, 75])), WINTER);
    expect(s.headline).toBeNull();
    expect(s.panel).toEqual(["Equal chances nearly everywhere"]);
    expect(s.lines[0]).toBe("For temperatures, no region leans clearly either way.");
  });

  it("titles and describes it in English and Spanish", () => {
    const issued = Date.parse("2026-10-15T00:00:00Z");
    const text = seasonalText(WINTER, summarize("temp", TEMP, WINTER), summarize("prcp", PRCP, WINTER), issued);
    expect(text.title).toBe("NOAA Winter Outlook 2026-27: Warmer North, Wetter South #shorts");
    expect(text.es.title).toBe("NOAA, pronóstico de invierno 2026-27: Más cálido en el norte, Más húmedo en el sur #shorts");
    for (const t of [text.title, text.es.title]) {
      expect(t.length).toBeLessThanOrEqual(100);
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
    expect(text.description).toContain("issued October 15, 2026");
    expect(text.description).toContain("December through February (Dec 2026 – Feb 2027)");
    expect(text.description).toContain("https://www.stormcentralwx.com");
    expect(text.es.description).toContain("diciembre a febrero");
    const ndj = seasonOf("NDJ 2026-2027")!;
    expect(seasonalText(ndj, summarize("temp", TEMP, ndj), summarize("prcp", PRCP, ndj), issued).title).toBe("NOAA 3-Month Outlook Nov–Jan 2026-27: Warmer North, Wetter South #shorts");
  });

  it("narrates each map's lines in its scene", () => {
    const t = summarize("temp", TEMP, WINTER);
    const p = summarize("prcp", PRCP, WINTER);
    const cues = narration({ template: "seasonal.html", data: { season: { name: "Winter", spoken: WINTER.spoken }, temp: { lines: t.lines }, prcp: { lines: p.lines } } });
    expect(cues.map((c) => c.at)).toEqual([0.2, 4.6, 8.4, 11.7, 13.9, 19.4, 25.7]);
    expect(cues[0]!.text).toBe("Will this winter be warmer or colder than normal? Here are NOAA's odds.");
    expect(cues[1]!.text).toBe(t.lines[0]);
    expect(cues[3]!.text).toBe("And wetter or drier?");
    expect(cues[4]!.text).toBe(p.lines[0]);
  });
});
