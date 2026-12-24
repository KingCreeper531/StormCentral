import { expect, it } from "vitest";
import type { OutlookRecord, Share, Shares, Tally } from "@/lib/auto-outlook/record-file";
import { readRecord } from "@/lib/feeds/outlook-record";
import { addWords, translator } from "@/lib/i18n/core";
import { ES } from "@/lib/i18n/es";
import { byHours, byPlace, bySize, compared, earlierText, gapsText, missed, rest, shareText, soFar, type Version } from "./outlook-record-text";

addWords("es", ES);
const [en, es] = [translator("en"), translator("es")];
const share = (is: number, from: number, to: number): Share => ({ is, from, to });
const tally: Tally = {
  outlooks: 700,
  areas: [90, 60],
  sizes: [[40, 14], [25, 16], [15, 12], [5, 4], [5, 5]],
  reports: [1000, 610],
  kinds: [[29, 20], [300, 240], [671, 350]],
  ground: [20_000, 6000],
  places: [[0, 0, 0], [299, 40, 20], [8000, 1600, 1700], [5000, 1500, 1450], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
};
const shares: Shares = { right: share(0.667, 0.58, 0.74), found: share(0.61, 0.5, 0.7), drawn: share(0.0123, 0.008, 0.017), hit: share(0.3, 0.25, 0.34) };
const nothing: Shares = { right: null, found: null, drawn: share(0, 0, 0), hit: null };
const version = (o: Partial<Version> = {}): Version => ({
  formula: "1-a", since: "2026-12-24", until: "2027-01-22", days: { full: 29, withAreas: 12 }, gaps: { data: 3, ours: 2, late: 1 },
  ours: { all: tally, tested: tally, between: tally }, simple: { all: tally, tested: tally, between: tally },
  shares: { ours: { all: shares, tested: shares, between: nothing }, simple: { all: nothing, tested: nothing, between: nothing } },
  stop: false,
  list: [["2026-12-24", 24, 3, 2, 40, 30], ["2026-12-28", 24, 0, 0, 25, 0], ["2026-12-31", 23, 9, 8, 300, 100], ["2027-01-02", 24, 1, 1, 5, 5], ["2027-01-03", 24, 1, 1, 9, 8]],
  ...o,
});

it("says what it missed, with the range turned around", () => {
  expect(rest(share(0.61, 0.5, 0.7))).toEqual({ is: 0.39, from: expect.closeTo(0.3), to: 0.5 });
  const m = missed(version(), en);
  expect(m.lines).toEqual(["Of 100 severe reports, 39 (30 to 50) were outside every area.", "Of 100 areas, 33 (26 to 42) had no severe report in their hours."]);
  expect(m.kinds.map((k) => k.value)).toEqual(["too few reports yet", "20 of 100", "48 of 100"]);
  expect(m.days).toEqual([
    { name: "December 31, 2026", value: "67 of 100" },
    { name: "December 28, 2026", value: "all of them, no area drawn" },
    { name: "December 24, 2026", value: "25 of 100" },
  ]);
  expect(missed(version(), es).lines[0]).toBe("De cada 100 reportes severos, 39 (de 30 a 50) quedaron fuera de todas las áreas.");
});

it("puts the simple rule and the test beside it, and how much was drawn", () => {
  const rows = compared(version(), en, "25 mi");
  expect(rows.map((r) => r.cells.map((c) => [c.main, c.under]))).toEqual([
    [["67", "58–74"], ["70", undefined], ["–", undefined], ["65", undefined]],
    [["61", "50–70"], ["63", undefined], ["–", undefined], ["49", undefined]],
    [["30", "25–34"], ["29", undefined], ["–", undefined], ["24", undefined]],
    [["1.2", "0.8–1.7"], ["–", undefined], ["0.0", "0.0–0.0"], ["–", undefined]],
  ]);
});

it("never says a share of a few", () => {
  const rows = bySize(tally, en, "mi");
  expect(rows.map((r) => r.name)).toEqual(["Under 7,700 mi²", "7,700 mi² to 15,400 mi²", "15,400 mi² to 30,900 mi²", "30,900 mi² to 46,300 mi²", "46,300 mi² or more"]);
  expect(rows.map((r) => r.cells.map((c) => c.main))).toEqual([["40", "35", "35"], ["25", "64", "66"], ["15", "80", "79"], ["5", "too few yet", "85"], ["5", "too few yet", "100"]]);
  expect(bySize(tally, es, "km")[0]!.name).toContain("km²");
  expect(byPlace(tally)).toEqual([{ said: 20, was: 21 }, { said: 30, was: 29 }]);
  expect(byHours(version(), en).map((r) => r.cells.map((c) => c.main))).toEqual([["67", "61"], ["–", "–"]]);
  expect(shareText(null, en)).toBe("–");
  // A part with too few days with areas of its own.
  const v = version({ shares: { ours: { all: shares, tested: shares, between: null }, simple: { all: null, tested: null, between: null } } });
  expect(byHours(v, en)[1]!.cells.map((c) => c.main)).toEqual(["too few yet", "too few yet"]);
  expect(compared(v, en, "25 mi").map((r) => r.cells[2]!.main)).toEqual(Array(4).fill("too few yet"));
});

it("has no result before there's enough, only how far it is", () => {
  expect(soFar(undefined, en)).toEqual(["No day is counted yet: storm reports often come late, so each day is counted three days after it ends.", "The first results can come on January 10, 2027 at the earliest, and later when few areas are drawn."]);
  // Ten full days by January 4: four more, and four until the last one is counted.
  expect(soFar(version({ shares: null, until: "2027-01-04", days: { full: 10, withAreas: 2 } }), es)[2]).toContain("el 12 de enero de 2027 como muy pronto");
  expect(soFar(version({ shares: null }), en)).toHaveLength(2);
  for (const l of soFar(version({ shares: null, days: { full: 10, withAreas: 9 } }), en)) expect(l).not.toMatch(/of 100|%/);
  const lines = soFar(version({ shares: null }), en);
  expect(lines[0]).toBe("Counted so far: 700 outlooks and 90 areas. Full days: 29. Days with areas: 12.");
  expect(lines[1]).toContain("14 days with at least 12 outlooks each, 30 areas, and 10 days with areas");
});

it("names the gaps and earlier versions", () => {
  expect(gapsText(version(), en)).toBe("Hours without an outlook: 3 because NOAA's data was missing, 2 because of us, 1 because it went out too late to count. They are never filled in.");
  expect(gapsText(version({ gaps: { data: 0, ours: 0, late: 0 } }), en)).toBeNull();
  expect(earlierText(version(), en)).toBe("December 24, 2026 to January 22, 2027: 67 (58 to 74) of 100 areas right, 61 (50 to 70) of 100 reports found");
  expect(earlierText(version({ shares: null }), en)).toContain("too short to say");
});

it("refuses a record that isn't whole", () => {
  const good: OutlookRecord = { v: 1, made: "x", versions: [version()] };
  expect(readRecord(good)).toBe(good);
  expect(readRecord({ v: 1, made: "", versions: [] }).versions).toEqual([]);
  for (const bad of [null, {}, "busy", { v: 2, versions: [] }, { v: 1, versions: [{}] }, { ...good, versions: [{ ...version(), shares: {} }] }]) expect(() => readRecord(bad)).toThrow("can't be read");
});
