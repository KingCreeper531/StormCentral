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

  it("leaves out light snow, plain rain and old reports", () => {
    expect(at([airport("a", 10, 1, "-SN"), airport("b", 20, 1, "RA"), airport("c", 5, 1, "FZRA", { at: NOW - 80 * MIN })])).toEqual([]);
  });
});
