import { describe, expect, it } from "vitest";
import { isRedFlag, withFireAlerts, type FireDay } from "./fire-weather";

/** Midnight on December 22, 23 and 24, 2026 in Laredo, Texas. */
const day = (d: number) => Date.parse(`2026-12-${d}T06:00:00Z`);
const days = [22, 23, 24].map((d) => ({ time: day(d), level: 0, minRh: 30, maxGust: 5 }) as unknown as FireDay);
const alert = (event: string, onset: string, ends: string) => ({ event, onset, sent: "2026-12-22T19:00:00Z", ends, expires: ends });
const levels = (d: readonly FireDay[]) => d.map((x) => x.level);

describe("withFireAlerts", () => {
  it("doesn't call a day low that has a Red Flag Warning", () => {
    expect(levels(withFireAlerts(days, [alert("Red Flag Warning", "2026-12-23T12:00:00Z", "2026-12-24T00:00:00Z")]))).toEqual([0, 2, 0]);
  });
  it("raises a day under a Fire Weather Watch less", () => {
    expect(levels(withFireAlerts(days, [alert("Fire Weather Watch", "2026-12-23T12:00:00Z", "2026-12-24T12:00:00Z")]))).toEqual([0, 1, 1]);
  });
  it("never lowers what the forecast says, and leaves other alerts alone", () => {
    const extreme = days.map((d) => ({ ...d, level: 3 as const }));
    expect(levels(withFireAlerts(extreme, [alert("Red Flag Warning", "2026-12-23T12:00:00Z", "2026-12-24T00:00:00Z")]))).toEqual([3, 3, 3]);
    expect(withFireAlerts(days, [alert("Air Quality Alert", "2026-12-22T12:00:00Z", "2026-12-25T00:00:00Z")])).toEqual(days);
  });
  it("knows a warning from a watch", () => {
    expect(isRedFlag({ event: "Red Flag Warning" })).toBe(true);
    expect(isRedFlag({ event: "Fire Weather Watch" })).toBe(false);
  });
});
