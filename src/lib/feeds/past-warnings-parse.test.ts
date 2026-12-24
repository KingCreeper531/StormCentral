import { describe, expect, it } from "vitest";
import { daysByYear, parsePastWarnings, stormDateOf, totalOf } from "./past-warnings-parse";

const w = (issue: string, phenomena: string, eventid: number, more: object = {}) => ({ issue, expire: issue, phenomena, significance: "W", eventid, wfo: "OUN", name: "x", ...more });

describe("the archive of a place's warnings", () => {
  it("counts them by storm day, newest first, each warning once", () => {
    const days = parsePastWarnings({
      sbws: [
        w("2010-05-10T21:30Z", "SV", 56),
        // The same one again, as an update of it.
        w("2010-05-10T21:50Z", "SV", 56),
        w("2010-05-10T22:05Z", "TO", 12),
        // After midnight UTC, and in the small hours: the same evening's storms.
        w("2010-05-11T01:00Z", "TO", 13),
        w("2010-05-11T11:59Z", "FF", 3),
        w("2010-05-11T12:00Z", "SV", 57),
        // Another office's or another year's number 56 is another warning.
        w("2010-05-11T13:00Z", "SV", 56, { wfo: "TSA" }),
        w("2024-05-07T03:00Z", "SV", 56),
      ],
    });
    expect(days).toEqual([
      { date: "2024-05-06", counts: { SV: 1 } },
      { date: "2010-05-11", counts: { SV: 2 } },
      { date: "2010-05-10", counts: { SV: 1, TO: 2, FF: 1 } },
    ]);
    expect([totalOf(days), totalOf(days, "TO"), totalOf(days, "DS")]).toEqual([7, 2, 0]);
    expect(stormDateOf("2024-01-01T11:59:00Z")).toBe("2023-12-31");
  });

  it("leaves out watches, advisories, flood warnings that last for days, and what's from before 2008", () => {
    expect(parsePastWarnings({ sbws: [w("2012-04-01T20:00Z", "FA", 1), w("2012-04-01T20:00Z", "TO", 1, { significance: "A" }), w("2002-05-17T06:49Z", "SV", 181), w("2008-01-01T05:00Z", "SV", 1), w("nonsense", "SV", 2), null] })).toEqual([]);
  });

  it("never takes an answer it can't read for a place without warnings", () => {
    for (const raw of [null, {}, { sbws: null }, "maintenance"]) expect(() => parsePastWarnings(raw)).toThrow();
  });

  it("has every year from 2008 on, also the quiet ones", () => {
    const days = parsePastWarnings({ sbws: [w("2010-05-10T21:30Z", "SV", 1), w("2010-05-10T22:30Z", "TO", 2), w("2010-06-10T21:30Z", "SV", 3)] });
    const years = daysByYear(days, 2012);
    expect(years.map((y) => y.year)).toEqual([2008, 2009, 2010, 2011, 2012]);
    expect(years.map((y) => y.days)).toEqual([0, 0, 2, 0, 0]);
    expect(daysByYear(days, 2012, "TO")[2]!.days).toBe(1);
  });
});
