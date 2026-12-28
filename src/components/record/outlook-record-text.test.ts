import { expect, it } from "vitest";
import type { OutlookRecord, Share, Shares, Tally } from "@/lib/auto-outlook/record-file";
import { parseRecord, UNREADABLE } from "@/lib/feeds/outlook-record";
import { addWords, translator } from "@/lib/i18n/core";
import { ES, fillEs } from "@/lib/i18n/es";
import { byHours, byPlace, bySize, compared, earlierText, gapsText, missed, oldText, rest, restsOn, shareText, soFar, uncountedText, type Version } from "./outlook-record-text";

addWords("es", ES, fillEs);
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
const DAYS = { all: 30, full: 29, withAreas: 12, sizes: [9, 8, 5, 4, 3], kinds: [2, 12, 12], places: [0, 1, 12, 9, 0, 0, 0, 0, 0, 0, 0] };
const version = (o: Partial<Version> = {}): Version => ({
  formula: "1-a", since: "2026-12-24", until: "2027-01-22", days: DAYS, gaps: { data: 3, ours: 2, late: 1 },
  ours: { all: tally, tested: tally, between: tally }, simple: { all: tally, tested: tally, between: tally },
  shares: { ours: { all: shares, tested: shares, between: nothing }, simple: { all: nothing, tested: nothing, between: nothing } },
  stop: null,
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
  const rows = bySize(version(), en, "mi");
  expect(rows.map((r) => r.name)).toEqual(["Under 7,700\u00a0mi²", "7,700\u00a0mi² to 15,400\u00a0mi²", "15,400\u00a0mi² to 30,900\u00a0mi²", "30,900\u00a0mi² to 46,300\u00a0mi²", "46,300\u00a0mi² or more"]);
  expect(rows.map((r) => r.cells.map((c) => c.main))).toEqual([["40", "35", "35"], ["25", "64", "66"], ["15", "80", "79"], ["5", "too few yet", "85"], ["5", "too few yet", "100"]]);
  expect(bySize(version(), es, "km")[0]!.name).toContain("km²");
  expect(byPlace(version())).toEqual([{ said: 20, was: 21 }, { said: 30, was: 29 }]);
  // Forty small areas and thousands of squares, all from four days.
  const few = version({ days: { ...DAYS, sizes: [4, 8, 5, 4, 3], kinds: [2, 4, 12], places: Array(11).fill(4) } });
  expect(bySize(few, en, "mi")[0]!.cells[1]!.main).toBe("too few yet");
  expect(missed(few, en).kinds.map((k) => k.value)).toEqual(["too few reports yet", "too few reports yet", "48 of 100"]);
  expect(byPlace(few)).toEqual([]);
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
  expect(soFar(version({ shares: null, until: "2027-01-04", days: { ...DAYS, full: 10, withAreas: 2 } }), es)[1]).toContain("el 12 de enero de 2027 como muy pronto");
  expect(soFar(version({ shares: null }), en)).toHaveLength(1);
  for (const l of soFar(version({ shares: null, days: { ...DAYS, full: 10, withAreas: 9 } }), en)) expect(l).not.toMatch(/of 100|%/);
  const lines = soFar(version({ shares: null }), en);
  expect(lines[0]).toContain("14 days with at least 12 outlooks each (29 so far), 30 areas, and 10 days with areas");
});

it("names the gaps and earlier versions", () => {
  expect(gapsText(version(), en)).toBe("Hours missing from the record: 3 because NOAA's data was missing, 2 because of us, 1 because the outlook went out too late to count. They are never filled in.");
  expect(gapsText(version({ gaps: { data: 0, ours: 0, late: 0 } }), en)).toBeNull();
  expect(earlierText(version(), en)).toBe("December 24, 2026 to January 22, 2027: 67 (58 to 74) of 100 areas right, 61 (50 to 70) of 100 reports found");
  expect(earlierText(version({ shares: null }), en)).toContain("too short to say");
});

it("says what it rests on, a count that's old, days without reports, and a version that failed", () => {
  expect(restsOn(version(), en)).toBe("Counted until January 22, 2027. Outlooks: 700. Areas: 90. Days: 30, with areas: 12.");
  const made = "2027-01-26T19:35:00.000Z";
  expect(oldText(made, Date.parse("2027-01-28T19:00:00Z"), en)).toBeNull();
  expect(oldText(made, Date.parse("2027-01-28T20:00:00Z"), en)).toBe("The last count was on January 26, 2027. Newer days are missing.");
  expect(oldText("", Date.parse(made), en)).toBeNull();
  expect(uncountedText([], en)).toBeNull();
  expect(uncountedText(["2026-12-30", "2027-01-02"], en)).toContain("read: December 30, 2026 and January 2, 2027.");
  expect(earlierText(version({ stop: "2027-02-20" }), en)).toMatch(/reports found\. Failed by the rules on February 20, 2027\.$/);
  expect(earlierText(version({ stop: "2027-02-20" }), es)).toMatch(/Falló según las reglas el 20 de febrero de 2027\.$/);
});

it("refuses a record that isn't whole, in both languages", () => {
  const good: OutlookRecord = { v: 1, made: "2027-01-26T19:35:00.000Z", uncounted: ["2026-12-30"], versions: [version({ stop: "2027-01-22" })] };
  expect(parseRecord(JSON.parse(JSON.stringify(good)))).toEqual(good);
  // As the job's first run left it.
  expect(parseRecord({ v: 1, made: good.made, versions: [] })).toEqual({ v: 1, made: good.made, uncounted: [], versions: [] });
  expect(es(UNREADABLE)).not.toBe(UNREADABLE);
  // Every single field taken away or made null, however deep it lies.
  const holes = (v: unknown, at: (string | number)[] = []): (string | number)[][] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [[...at, k], ...holes(x, [...at, k])]) : []);
  const mayBeNull = /shares$|shares\.(ours|simple)\.\w+$|\.(right|found|drawn|hit)$|\.stop$|^uncounted$/;
  for (const path of holes(good)) {
    for (const bad of [undefined, null, "x"]) {
      if ((mayBeNull.test(path.join(".")) && bad !== "x") || (path.at(-1) === "formula" && bad === "x")) continue;
      const broken = JSON.parse(JSON.stringify(good));
      const parent = path.slice(0, -1).reduce((o, k) => o[k], broken);
      parent[path.at(-1)!] = bad;
      expect(() => parseRecord(JSON.parse(JSON.stringify(broken))), `${path.join(".")}: ${bad}`).toThrow(UNREADABLE);
    }
  }
  for (const bad of [null, "busy", [], { ...good, v: 2 }]) expect(() => parseRecord(bad)).toThrow(UNREADABLE);
});

it("shows no share below the minimum, even when the file has one", () => {
  const read = (o: Partial<Version>) => parseRecord({ v: 1, made: "2027-01-26T19:35:00.000Z", uncounted: [], versions: [version(o)] }).versions[0]!.shares;
  expect(read({})).not.toBeNull();
  for (const days of [{ full: 13 }, { withAreas: 9 }]) expect(read({ days: { ...DAYS, ...days } })).toBeNull();
  const few = { ...tally, areas: [29, 20] as [number, number] };
  expect(read({ ours: { all: few, tested: few, between: few } })).toBeNull();
});
