import { describe, expect, it } from "vitest";
import type { AirportNow } from "../aviation/now";
import { reportedAlong } from "./reported";

const NOW = Date.UTC(2026, 11, 28, 15);
const MIN = 60_000;
/** East along 41 degrees north, ten minutes and 17 km from place to place. */
const places = Array.from({ length: 13 }, (_, i) => ({ lat: 41, lon: -78 + i * 0.2, seconds: i * 600, km: i * 17, zone: "America/New_York" }));
const airport = (id: string, i: number, falls: string, more: Partial<AirportNow> = {}): AirportNow => ({ id, town: id, lat: 41.05, lon: -78 + i * 0.2, at: NOW - 10 * MIN, falls, ...more });
const at = (airports: AirportNow[], leave = NOW) => reportedAlong(places, leave, NOW, airports).map((r) => [r.kind, r.town, r.km]);

describe("what airports beside the way report", () => {
  it("is told once each, freezing rain first, where the airport is nearest", () => {
    expect(at([airport("Snowy", 1, "+SN"), airport("Icy", 3, "-FZRA"), airport("Stormy", 2, "TSRA")])).toEqual([["ice", "Icy", 51], ["thunder", "Stormy", 34], ["snow", "Snowy", 17]]);
  });

  it("holds for whom gets there within the hour", () => {
    expect(at([airport("Far", 9, "FZRA")])).toEqual([]);
    expect(at([airport("Near", 3, "FZRA")], NOW + 55 * MIN)).toEqual([]);
    expect(at([airport("Door", 0, "FZRA")], NOW + 55 * MIN)).toEqual([["ice", "Door", 0]]);
  });

  it("leaves out light snow, plain rain, old reports, and airports far beside the way", () => {
    expect(at([airport("a", 1, "-SN"), airport("b", 2, "RA"), airport("c", 3, "FZRA", { at: NOW - 80 * MIN }), airport("d", 2, "FZRA", { lat: 41.3 })])).toEqual([]);
  });
});
