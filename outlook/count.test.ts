import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLS, middleOf, ROWS } from "../src/lib/auto-outlook/grid";
import type { Tally } from "../src/lib/auto-outlook/record-file";
import { add, countDay, DAY, endOf, HOUR, noTally, readKept, readReports, recordOf, sharesOf, startOf, type DayCount, type Report } from "./count";
import { due, judge, savedDays } from "./judge";
import { fileFor, packChances, packSquares, type Kept } from "./record";

const HEADER = "VALID,VALID2,LAT,LON,MAG,WFO,TYPECODE,TYPETEXT,CITY,COUNTY,STATE,SOURCE,REMARK,UGC,UGCNAME,QUALIFIER";
const line = (time: string, code: string, size: string, lat = 35, lon = -97, state = "OK") => `${time},x,${lat.toFixed(2)},${lon.toFixed(2)},${size},OUN,${code},x,x,x,${state},x,x,x,x,M`;
const list = (...lines: string[]) => [HEADER, ...lines, ""].join("\n");

/** 8 by 8 squares in Kansas and Oklahoma. */
const CORNER = 70 * COLS + 150;
const block = (at = CORNER, n = 8) => Array.from({ length: n * n }, (_, i) => at + (i % n) + Math.floor(i / n) * COLS);
const land = new Uint8Array(COLS * ROWS).fill(1);
const kept = (run: string, areas: number[][] = [block()], more: Partial<Kept> = {}): Kept => ({
  v: 1,
  run,
  made: run,
  formula: "1-a",
  areas: areas.map((s) => ({ squares: packSquares(s), chances: packChances(s.map(() => 0.5)), chance: { any: 0.5, tornado: 0, hail: 0, wind: 0.5 }, balloon: null })),
  simple: [],
  ...more,
});
const at = (time: string, square = CORNER + 3 + 3 * COLS, kind: Report["kind"] = "wind"): Report => ({ time: Date.parse(time), kind, lat: middleOf(square)[0], lon: middleOf(square)[1] });
const FAR = 20 * COLS + 200;

describe("severe reports", () => {
  it("takes the severe ones of the lower 48 states", () => {
    const csv = list(
      line("202405062300", "T", ""),
      line("202405062301", "H", "1.00", 36),
      line("202405062302", "H", "0.88", 37),
      line("202405062303", "G", "58.0", 38),
      line("202405062304", "G", "57.0", 39),
      line("202405062305", "D", "None", 40),
      line("202405062306", "S", "12", 41),
      line("202405062307", "T", "", 21.3, -157.8, "HI"),
    );
    expect(readReports(csv).map((r) => [r.kind, r.lat])).toEqual([["tornado", 35], ["hail", 36], ["wind", 38], ["wind", 40]]);
  });

  it("counts a repeat within 5 km and 10 minutes once, a gust and damage as one kind", () => {
    const csv = list(line("202405062300", "D", ""), line("202405062310", "G", "60", 35.03), line("202405062305", "H", "1.5"), line("202405062311", "D", "", 35), line("202405062312", "D", "", 35.1));
    expect(readReports(csv).map((r) => [r.kind, new Date(r.time).getUTCMinutes()])).toEqual([["wind", 0], ["hail", 5], ["wind", 11], ["wind", 12]]);
  });

  it("puts a remark with a line break together, and leaves out only a line that can't be read", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    // As it came on 2011-05-22 (IEM), without the quotes; and as it would with them.
    const torn = "201105220128,2011/05/22 01:28,42.81,-96.27,None,FSD,D,TSTM WND DMG,BRUNSVILLE,PLYMOUTH,IA,TRAINED SPOTTER,SEVERAL 6-10 BRANCHES DOWN\n,IAC149,Plymouth,";
    const quoted = '201105220130,x,36.00,-97.00,None,OUN,T,x,"Here, there",x,OK,x,"One, two\n\nthree ""four""",x,x,M';
    const csv = list(line("201105220100", "T", ""), torn, quoted, "201105220135,x,35", "", line("201105220140", "H", "2"));
    expect(readReports(csv).map((r) => [r.kind, r.lat])).toEqual([["tornado", 35], ["wind", 42.81], ["tornado", 36], ["hail", 35]]);
    expect(console.log).toHaveBeenCalledTimes(1);
    // The last one too, when it's whole.
    expect(readReports([HEADER, torn, ""].join("\n"))).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it("refuses an answer that isn't the list", () => {
    expect(() => readReports("<html>busy</html>")).toThrow("another form");
    expect(() => readReports(list())).toThrow("empty");
    expect(() => readReports(`${list(line("202405062300", "T", ""))}202405062301,x,35`)).toThrow("cut off");
    const bad = Array.from({ length: 4 }, () => "202405062301,x,35");
    expect(() => readReports(list(line("202405062300", "T", ""), ...bad, line("202405062302", "T", "")))).toThrow("4 of 6");
  });
});

describe("a day's count", () => {
  const run = "2026-12-24T18:00:00.000Z";
  const count = (reports: Report[], outlooks = [kept(run)]) => countDay("2026-12-24", outlooks, 0, reports, land, false).counts[0]!.ours;

  it("asks for reports from 2 to 7 hours after the run", () => {
    const o = count([at("2026-12-24T19:59:00Z"), at("2026-12-24T20:00:00Z"), at("2026-12-25T00:59:00Z", undefined, "hail"), at("2026-12-25T01:00:00Z"), at("2026-12-24T22:00:00Z", FAR, "tornado")]).tested;
    expect(o).toMatchObject({ outlooks: 1, areas: [1, 1], reports: [3, 2], kinds: [[1, 0], [1, 1], [1, 1]] });
    // 64 squares are 20,736 km².
    expect(o.sizes).toEqual([[0, 0], [1, 1], [0, 0], [0, 0], [0, 0]]);
    // Middles within 40 km: two squares to each side, one diagonally, and the knight's moves just outside at 40.2 km.
    expect(o.ground).toEqual([64, 13]);
    // A raw 0.5 is a corrected 0.42.
    expect(o.places[4]!.map((v) => Math.round(v))).toEqual([64, 27, 13]);
  });

  it("counts an area without a report as wrong, and a silent outlook's misses", () => {
    expect(count([]).tested).toMatchObject({ areas: [1, 0], reports: [0, 0], ground: [64, 0] });
    expect(count([at("2026-12-24T22:00:00Z")], [kept(run, [])]).tested).toMatchObject({ outlooks: 1, areas: [0, 0], reports: [1, 0] });
  });

  it("keeps the hours the test had apart from the others, and versions from each other", () => {
    const day = countDay("2026-12-24", [kept(run), kept("2026-12-24T19:00:00.000Z"), kept("2026-12-24T20:00:00.000Z", [], { formula: "2-b", simple: [packSquares(block())] })], 2, [at("2026-12-24T22:30:00Z")], land, false);
    expect(day.counts.map((c) => [c.formula, c.ours.tested.outlooks, c.ours.between.outlooks])).toEqual([["1-a", 1, 1], ["2-b", 0, 1]]);
    expect(day.counts[1]!.simple.between).toMatchObject({ areas: [1, 1], reports: [1, 1] });
    expect(day.gaps).toEqual({ data: 2, ours: 19, late: 0 });
    expect(day.reports).toEqual([[630, 2, expect.any(Number), expect.any(Number)]]);
  });

  it("doesn't count an outlook that went out after its hours began", () => {
    const written = (made: string) => countDay("2026-12-24", [kept(run, [block()], { made })], 1, [at("2026-12-24T20:20:00Z")], land, false);
    expect(written("2026-12-24T20:00:00.000Z")).toMatchObject({ gaps: { data: 1, ours: 22, late: 0 }, counts: [{ ours: { tested: { areas: [1, 1] } } }] });
    expect(written("2026-12-24T21:10:00.000Z")).toMatchObject({ gaps: { data: 1, ours: 22, late: 1 }, counts: [] });
  });

  it("goes over New Year", () => {
    const o = countDay("2026-12-31", [kept("2026-12-31T21:00:00.000Z"), kept("2027-01-01T11:00:00.000Z")], 0, [at("2027-01-01T01:00:00Z"), at("2027-01-01T17:59:00Z")], land, false);
    expect(o.counts[0]!.ours.tested.reports).toEqual([1, 1]);
    expect(o.counts[0]!.ours.between.reports).toEqual([1, 1]);
    expect(o.reports).toHaveLength(2);
  });

  it("refuses a kept file that's broken", () => {
    const good = kept(run);
    expect(readKept(JSON.parse(JSON.stringify(good)))).toEqual(good);
    for (const bad of [null, {}, { ...good, v: 2 }, { ...good, areas: [{ ...good.areas[0]!, chances: "A" }] }, { ...good, areas: [{ ...good.areas[0]!, squares: "zzzz.1", chances: "A" }] }, { ...good, simple: ["-"] }, { ...good, run: "yesterday" }, { ...good, made: "2026-12-24T17:00:00.000Z" }, { ...good, made: undefined }]) expect(() => readKept(bad)).toThrow();
  });
});

describe("the sums", () => {
  const tally = (outlooks: number, areas: [number, number], reports: [number, number]): Tally => ({ ...noTally(), outlooks, areas, reports, ground: [areas[0] * 100, areas[1] * 30] });
  const days = (n: number, of: (i: number) => Tally, formula = "1-a", from = "2026-12-24"): DayCount[] =>
    Array.from({ length: n }, (_, i) => ({
      v: 1, day: new Date(startOf(from) + i * DAY).toISOString().slice(0, 10), fixed: true, gaps: { data: 1, ours: 0, late: 0 }, reports: [],
      counts: [{ formula, ours: { tested: of(i), between: noTally() }, simple: { tested: noTally(), between: noTally() } }],
    }));

  it("has no shares before 14 days with 12 outlooks and 30 areas", () => {
    const has = (d: DayCount[]) => recordOf(d, 24_000, "x").versions[0]!.shares !== null;
    expect(has(days(13, () => tally(24, [10, 7], [10, 6])))).toBe(false);
    expect(has(days(20, (i) => tally(i < 13 ? 12 : 11, [10, 7], [10, 6])))).toBe(false);
    expect(has(days(14, (i) => tally(12, [i < 1 ? 3 : 2, 1], [10, 6])))).toBe(false);
    expect(has(days(14, (i) => tally(12, [i < 2 ? 3 : 2, 1], [10, 6])))).toBe(true);
    expect(recordOf([], 24_000, "x").versions).toEqual([]);
    expect(recordOf(days(1, () => tally(0, [0, 0], [0, 0])).map((d) => ({ ...d, counts: [] })), 24_000, "x").versions).toEqual([]);
  });

  it("has none from a few stormy days either, nor for a part with too few of its own", () => {
    const storm = (n: number) => days(20, (i) => (i < n ? tally(24, [33, 33], [100, 97]) : tally(24, [0, 0], [2, 0])));
    expect(recordOf(storm(1), 24_000, "x").versions[0]!.shares).toBeNull();
    expect(recordOf(storm(9), 24_000, "x").versions[0]!.shares).toBeNull();
    const s = recordOf(storm(10), 24_000, "x").versions[0]!.shares!;
    expect(s.ours).toMatchObject({ all: { right: { is: 1 } }, tested: { right: { is: 1 } }, between: null });
    expect(s.simple).toEqual({ all: null, tested: null, between: null });
  });

  it("draws whole days again for the ranges, the same every time", () => {
    const same = sharesOf(Array.from({ length: 20 }, () => tally(24, [10, 7], [10, 6])), 24_000);
    expect(same).toEqual({ right: { is: 0.7, from: 0.7, to: 0.7 }, found: { is: 0.6, from: 0.6, to: 0.6 }, drawn: { is: 0.0017, from: 0.0017, to: 0.0017 }, hit: { is: 0.21, from: 0.21, to: 0.21 } });
    const uneven = Array.from({ length: 20 }, (_, i) => tally(24, [10, i % 2 ? 10 : 2], [10, 6]));
    const { right } = sharesOf(uneven, 24_000);
    expect(right!.is).toBe(0.6);
    // Twenty days of 0.2 or 1.0: 1.64 times 0.4 / √20 to each side.
    expect(right!.from).toBeCloseTo(0.453, 1);
    expect(right!.to).toBeCloseTo(0.747, 1);
    expect(sharesOf(uneven, 24_000).right).toEqual(right);
    expect(sharesOf([tally(24, [0, 0], [0, 0])], 24_000)).toMatchObject({ right: null, found: null, hit: null, drawn: { is: 0 } });
  });

  it("says stop only after 30 days with areas and with the whole range under a half", () => {
    const stop = (n: number, right: number, found: number) => recordOf(days(n, () => tally(24, [10, right], [10, found])), 24_000, "x").versions[0]!.stop;
    expect([stop(30, 4, 6), stop(33, 7, 4), stop(29, 4, 4), stop(30, 5, 5), stop(40, 7, 6)]).toEqual(["2027-01-22", "2027-01-22", null, null, null]);
  });

  it("keeps a stop after better days, late reports and a new formula", () => {
    const own = days(400, (i) => tally(24, [10, i < 40 ? 2 : 10], [10, 6]));
    const record = recordOf(own, 24_000, "x").versions[0]!;
    expect(record.shares!.ours.all!.right!.is).toBeGreaterThan(0.9);
    expect(record.stop).toBe("2027-01-22");
    const better = days(40, () => tally(24, [10, 7], [10, 6]));
    const before = { v: 1 as const, made: "x", uncounted: [], versions: [record] };
    expect(recordOf(better, 24_000, "x", before).versions[0]!.stop).toBe("2027-01-22");
    const { versions } = recordOf([...better, ...days(2, () => tally(24, [1, 1], [1, 1]), "2-b", "2027-02-02")], 24_000, "x", before);
    expect(versions.map((v) => [v.formula, v.stop])).toEqual([["2-b", null], ["1-a", "2027-01-22"]]);
  });

  it("counts the days behind each row", () => {
    const own = days(6, (i) => ({ ...tally(24, [1, 1], [1, 1]), sizes: [[i < 2 ? 3 : 0, 0], [1, 1], [0, 0], [0, 0], [0, 0]], kinds: [[0, 0], [2, 1], [i, 0]] }));
    expect(recordOf(own, 24_000, "x").versions[0]!.days).toEqual({ all: 6, full: 6, withAreas: 6, sizes: [2, 6, 0, 0, 0], kinds: [0, 6, 5], places: Array(11).fill(0) });
  });

  it("starts anew with another version, keeps the old one, and has silent days in the gaps", () => {
    const old = days(3, () => tally(24, [1, 1], [2, 1]));
    const now = days(2, () => tally(20, [2, 1], [4, 1]), "2-b", "2026-12-27");
    const silent: DayCount = { v: 1, day: "2026-12-29", fixed: false, gaps: { data: 0, ours: 24, late: 0 }, counts: [], reports: [] };
    const { versions } = recordOf([silent, ...now, ...old], 24_000, "x");
    expect(versions.map((v) => [v.formula, v.since, v.until, v.gaps, v.ours.all.areas])).toEqual([
      ["2-b", "2026-12-27", "2026-12-29", { data: 2, ours: 24, late: 0 }, [4, 2]],
      ["1-a", "2026-12-24", "2026-12-26", { data: 3, ours: 0, late: 0 }, [3, 3]],
    ]);
    expect(versions[0]!.list[0]).toEqual(["2026-12-27", 20, 2, 1, 4, 1]);
    expect(add(tally(1, [1, 0], [2, 1]), tally(2, [1, 1], [0, 0]))).toMatchObject({ outlooks: 3, areas: [2, 1], reports: [2, 1] });
  });
});

describe("the daily job", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "record-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
    vi.restoreAllMocks();
  });
  const put = (name: string, text: string) => {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  };
  const putRun = (run: string) => put(fileFor(run), JSON.stringify(kept(run)));
  const save = (files: Map<string, string>) => files.forEach((text, name) => put(name, text));
  const end = endOf("2026-12-24");
  const some = async () => [at("2026-12-24T22:00:00Z")];

  it("has nothing to count for the first three days", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    const load = vi.fn(some);
    const { files, look } = await judge(folder, land, end + 3 * DAY - 1, load);
    expect([...files.keys()]).toEqual(["record.json"]);
    expect(JSON.parse(files.get("record.json")!).versions).toEqual([]);
    expect(load).not.toHaveBeenCalled();
    expect(look).toBeNull();
  });

  it("reads a day's reports again until the tenth day, then never", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    save((await judge(folder, land, end + 3 * DAY, some)).files);
    expect(savedDays(folder).get("2026-12-24")).toMatchObject({ fixed: false, gaps: { data: 0, ours: 23 } });
    // A report that came late.
    save((await judge(folder, land, end + 10 * DAY, async (day) => (day === "2026-12-24" ? [at("2026-12-24T22:00:00Z"), at("2026-12-24T23:00:00Z", FAR)] : []))).files);
    const saved = savedDays(folder);
    expect(saved.get("2026-12-24")).toMatchObject({ fixed: true, counts: [{ ours: { tested: { reports: [2, 1] } } }] });
    expect(saved.size).toBe(8);
    expect(due(saved, end + 10 * DAY)).not.toContain("2026-12-24");
  });

  it("takes a broken file, another hour's file and a note for what they are", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    put(fileFor("2026-12-24T19:00:00.000Z"), "{");
    put(fileFor("2026-12-24T20:00:00.000Z"), JSON.stringify(kept("2026-12-24T18:00:00.000Z")));
    put(fileFor("2026-12-24T21:00:00.000Z", true), JSON.stringify({ v: 1, why: "data" }));
    put(fileFor("2026-12-24T22:00:00.000Z", true), JSON.stringify({ v: 1, why: "code" }));
    // An outlook that came after its note counts.
    put(fileFor("2026-12-24T18:00:00.000Z", true), JSON.stringify({ v: 1, why: "data" }));
    put("counts/2026-12-24.json", "not json");
    save((await judge(folder, land, end + 3 * DAY, some)).files);
    expect(savedDays(folder).get("2026-12-24")).toMatchObject({ gaps: { data: 1, ours: 22 }, counts: [{ ours: { tested: { outlooks: 1 } } }] });
  });

  it("mails once for one outage, and again for the next", async () => {
    const down = async () => { throw new Error("down"); };
    let up = false;
    const mails: number[] = [];
    for (let n = 3; n <= 60; n++) {
      up = n >= 40 && n < 44;
      const { files, look } = await judge(folder, land, end + n * DAY + HOUR, up ? some : down);
      save(files);
      if (look) mails.push(n);
    }
    // The first late day after three days of trying; what was given up stays so, and after the source was back it's another outage.
    expect(mails).toEqual([6, 47]);
    expect(savedDays(folder).get("2026-12-24")!.failed).toBe("down");
  });

  it("never gives up a day that was counted once, when its file is damaged and the source is down", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    const later = end + 40 * DAY;
    save((await judge(folder, land, later, some)).files);
    const { counts } = savedDays(folder).get("2026-12-24")!;
    for (const text of ['{"v":1,"day"', '{"v":1,"day":"2026-12-24","counts":{}}']) {
      put("counts/2026-12-24.json", text);
      const down = await judge(folder, land, later, async () => { throw new Error("down for a moment"); });
      expect(down.files.has("counts/2026-12-24.json")).toBe(false);
      expect(down.look).toContain("2026-12-24");
      expect(JSON.parse(down.files.get("record.json")!).uncounted).toEqual([]);
      save(down.files);
      save((await judge(folder, land, later + DAY, some)).files);
      expect(savedDays(folder).get("2026-12-24")).toMatchObject({ fixed: true, counts });
    }
  });

  it("counts a day again whose saved count isn't whole", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    const good = (await judge(folder, land, end + 3 * DAY, some)).files.get("counts/2026-12-24.json")!;
    const bad = JSON.parse(good);
    delete bad.counts[0].simple.between.kinds;
    for (const counts of [[{}], bad.counts, [null]]) {
      put("counts/2026-12-24.json", JSON.stringify({ ...bad, counts }));
      expect((await judge(folder, land, end + 3 * DAY, some)).files.get("counts/2026-12-24.json")).toBe(good);
    }
  });

  it("gives a day up after two weeks, without a mail, and keeps one that was counted", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    putRun("2026-12-25T18:00:00.000Z");
    const down = async () => { throw new Error("torn"); };
    save((await judge(folder, land, end + 4 * DAY, async (day) => (day === "2026-12-25" ? some() : down()))).files);
    expect((await judge(folder, land, end + 14 * DAY - 1, down)).look).toContain("2026-12-24");
    const last = await judge(folder, land, end + 15 * DAY, down);
    save(last.files);
    expect(savedDays(folder).get("2026-12-24")).toMatchObject({ fixed: true, failed: "torn", counts: [] });
    expect(savedDays(folder).get("2026-12-25")).toMatchObject({ fixed: true, counts: [{ ours: {} }] });
    const record = JSON.parse(last.files.get("record.json")!);
    expect(record).toMatchObject({ uncounted: ["2026-12-24"], versions: [{ since: "2026-12-25", until: "2026-12-25" }] });
    expect(due(savedDays(folder), end + 15 * DAY)[0]).toBe("2026-12-26");
  });

  it("leaves a day alone while the reports are out, catches up, and speaks up after days", async () => {
    putRun("2026-12-24T18:00:00.000Z");
    const down = async () => { throw new Error("down"); };
    const first = await judge(folder, land, end + 3 * DAY, down);
    expect([[...first.files.keys()], first.look]).toEqual([["record.json"], null]);
    expect((await judge(folder, land, end + 6 * DAY + HOUR, down)).look).toContain("2026-12-24");
    save((await judge(folder, land, end + 6 * DAY + HOUR, some)).files);
    expect(savedDays(folder).size).toBe(4);
    // Counted once, it isn't lost when a later reading fails.
    const { files, look } = await judge(folder, land, end + 7 * DAY, down);
    expect(JSON.parse(files.get("record.json")!).versions[0].ours.all.outlooks).toBe(1);
    expect(look).toBeNull();
  });
});
