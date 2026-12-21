import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { incomingStorms } from "./storm-eta";

const SCAN = "2023-04-20T00:27:00Z";
const HOME = { lat: 35.2226, lon: -97.4395 };
/** Moving east at 26 kt (48 km/h), 17 km west of home when the radar saw it. */
const at = destination(HOME, 270, 17);
const cell = { id: "TLX-A0", radar: "TLX", stormId: "A0", ...at, time: SCAN, motion: { fromDeg: 270, speedKt: 26 }, tvs: "TVS", meso: 7, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 68 } as unknown as StormCell;

describe("incomingStorms", () => {
  it("gives the distance and the arrival from the same moment, however old the scan is", () => {
    const now = Date.parse(SCAN);
    const [fresh] = incomingStorms([cell], HOME, now);
    expect(fresh!.distanceKm).toBeCloseTo(17, 0);
    expect(fresh!.etaMin).toBe(21);
    // Eight minutes on it has covered 6.4 km.
    const [later] = incomingStorms([cell], HOME, now + 8 * 60_000);
    expect(later!.distanceKm).toBeCloseTo(10.6, 0);
    expect(later!.etaMin).toBe(13);
    expect(later!.distanceKm / later!.etaMin).toBeCloseTo((26 * 1.852) / 60, 1);
    expect([later!.lat, later!.lon]).toEqual([at.lat, at.lon]);
  });
});
