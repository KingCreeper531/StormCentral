import { describe, expect, it } from "vitest";
import { isRedFlag, withFireAlerts, type FireDay } from "./fire-weather";

/** Midnight on December 22, 23 and 24, 2026 in Laredo, Texas. */
const day = (d: number) => Date.parse(`2026-12-${d}T06:00:00Z`);
const days = [22, 23, 24].map((d): FireDay => ({ time: day(d), end: day(d) + 86_400_000, level: 0, minRh: 30, maxGust: 5, maxTemp: 25, rainMm: 0 }));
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
  it("keeps to the day's own hours when the clocks change", () => {
    // Sunday, March 14, 2027 in Laredo has 23 hours; the warning begins with Monday.
    const sunday = { ...days[0]!, time: Date.parse("2027-03-14T06:00:00Z"), end: Date.parse("2027-03-15T05:00:00Z") };
    expect(levels(withFireAlerts([sunday], [alert("Red Flag Warning", "2027-03-15T05:00:00Z", "2027-03-15T23:00:00Z")]))).toEqual([0]);
  });
  it("knows a warning from a watch", () => {
    expect(isRedFlag({ event: "Red Flag Warning" })).toBe(true);
    expect(isRedFlag({ event: "Fire Weather Watch" })).toBe(false);
  });
});
