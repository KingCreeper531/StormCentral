import { describe, expect, it } from "vitest";
import type { AirportNow } from "../aviation/now";
import type { DrivePoint } from "./alerts-along";
import { reportedAlong } from "./reported";

const NOW = Date.UTC(2026, 11, 28, 15);
const MIN = 60_000;
const KM_PER_DEG = 111.19 * Math.cos((41 * Math.PI) / 180);
/** Three hours east along 41 degrees north at 100 km an hour, with a corner every 2 km. */
const way: DrivePoint[] = Array.from({ length: 151 }, (_, i) => [41, -80 + (i * 2) / KM_PER_DEG, i * 72, i * 2]);
/** So many km from the start, and so many north of the road; reported at NOW. */
const airport = (id: string, km: number, beside: number, falls: string, more: Partial<AirportNow> = {}): AirportNow => ({ id, town: id, lat: 41 + beside / 111.19, lon: -80 + km / KM_PER_DEG, at: NOW, falls, ...more });
const at = (airports: AirportNow[], leave = NOW) => reportedAlong(way, () => "America/New_York", leave, NOW, airports).map((r) => [r.kind, r.town]);

describe("what airports beside the way report", () => {
  it("is told once each, freezing rain first, where the airport is nearest to the road", () => {
    const got = reportedAlong(way, () => "America/New_York", NOW, NOW, [airport("Snowy", 20, 3, "+SN"), airport("Icy", 60, 12, "-FZRA"), airport("Stormy", 40, 5, "TSRA")]);
    expect(got.map((r) => [r.kind, r.town, Math.round(r.km / 5) * 5, Math.round(r.away)])).toEqual([["ice", "Icy", 60, 12], ["thunder", "Stormy", 40, 5], ["snow", "Snowy", 20, 3]]);
  });

  it("counts ice up to 40 km beside the road, snow up to 10", () => {
    expect(at([airport("a", 50, 38, "FZRA"), airport("b", 50, 42, "FZRA"), airport("c", 30, 8, "SN"), airport("d", 30, 12, "SN")])).toEqual([["ice", "a"], ["snow", "c"]]);
  });

  it("holds for whom gets there within 90 minutes of a report of ice, and 40 of one of snow", () => {
    // 145 and 200 km on are 87 minutes and two hours; near the second nobody comes within 40 km in time.
    expect(at([airport("a", 145, 1, "FZRA"), airport("b", 200, 1, "FZRA"), airport("c", 60, 1, "SN"), airport("d", 85, 1, "SN")])).toEqual([["ice", "a"], ["snow", "c"]]);
    // From when it was reported, not from now.
    expect(at([airport("a", 145, 1, "FZRA", { at: NOW - 50 * MIN }), airport("c", 60, 1, "SN", { at: NOW - 20 * MIN })])).toEqual([]);
    expect(at([airport("a", 0, 1, "FZRA")], NOW + 80 * MIN)).toEqual([["ice", "a"]]);
    expect(at([airport("a", 0, 1, "FZRA")], NOW + 95 * MIN)).toEqual([]);
  });

  it("finds every airport beside a freeway whose line has a point only each 9 km, and tells how far it really is", () => {
    const straight = way.filter((_, i) => i % 5 === 0);
    for (let km = 1; km < 60; km += 0.7)
      for (const beside of [1, 5, 9.7]) {
        const [got] = reportedAlong(straight, () => "", NOW, NOW, [airport("a", km, beside, "SN")]);
        expect([km, beside, got && Math.abs(got.away - beside) < 0.6, got && Math.abs(got.km - km) < 1.6]).toEqual([km, beside, true, true]);
      }
  });

  it("goes by the height of the airport nearest to the road: a pass keeps its snow beside a dry valley, and a town doesn't get a peak's", () => {
    // Copper Mountain and Leadville, Colorado; then Glenwood Springs and Sunlight Peak.
    expect(at([airport("Copper", 30, 3, "SN", { elevM: 3680 }), airport("Leadville", 34, 25, "", { elevM: 3026 })])).toEqual([["snow", "Copper"]]);
    expect(at([airport("Peak", 30, 9, "SN", { elevM: 3229 }), airport("Glenwood", 30, 2, "RA", { elevM: 1757 })])).toEqual([]);
    // At the sea too, where the height is 0.
    expect(at([airport("Peak", 30, 9, "SN", { elevM: 900 }), airport("Shore", 30, 2, "RA", { elevM: 0 })])).toEqual([]);
    // Thunder is heard at any height.
    expect(at([airport("Peak", 30, 9, "TS", { elevM: 3229 }), airport("Glenwood", 30, 2, "", { elevM: 1757 })])).toEqual([["thunder", "Peak"]]);
  });

  it("finds the snow behind other weather in a report", () => {
    expect(at([airport("a", 10, 1, "-RA SN"), airport("b", 20, 1, "RA -SN"), airport("c", 15, 1, "-FZRA SN")])).toEqual([["ice", "c"], ["snow", "a"]]);
  });

  it("leaves out light snow, plain rain, old reports and any from ahead of now", () => {
    expect(at([airport("a", 10, 1, "-SN"), airport("b", 20, 1, "RA"), airport("c", 5, 1, "FZRA", { at: NOW - 95 * MIN }), airport("d", 5, 1, "FZRA", { at: NOW + 30 * MIN })])).toEqual([]);
  });
});
