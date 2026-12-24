/**
 * Holds the kept outlooks against the severe weather that was reported, by the rules in RECORD.md. Only numbers in and
 * out: judge.ts loads and saves. The counting is the test's (research/auto-discussions/common.py on the research branch).
 */
import { placeChance, type Formula } from "../src/lib/auto-outlook/fields";
import { BLOCK, CELL_KM, COLS, ROWS, squareOf, toPoint } from "../src/lib/auto-outlook/grid";
import { unpackChances, unpackSquares, type Kept } from "./record";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** The first counted day, from 12 UTC. The rules were on main before it. */
export const FIRST_DAY = "2026-12-24";

export const REPORT_KINDS = ["tornado", "hail", "wind"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export interface Report {
  /** Unix ms. */
  time: number;
  kind: ReportKind;
  lat: number;
  lon: number;
}

const HEADER = "VALID,VALID2,LAT,LON,MAG,WFO,TYPECODE,TYPETEXT,CITY,COUNTY,STATE,SOURCE,REMARK,UGC,UGCNAME,QUALIFIER";
const ELSEWHERE = new Set(["AK", "HI", "PR", "GU", "VI", "AS"]);

/** The severe reports in IEM's list, in order of time, repeats dropped. */
export function readReports(csv: string): Report[] {
  const [header, ...lines] = csv.trimEnd().split(/\r?\n/);
  if (header !== HEADER) throw new Error("The list of storm reports has another form");
  // A day without a single report of anything, snow and rain included, doesn't happen: that's an answer without data.
  if (!lines.length) throw new Error("The list of storm reports is empty");
  const all = lines.flatMap((line): Report[] => {
    const f = line.split(",");
    const t = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(f[0]!);
    if (!t || f.length < 16) throw new Error(`A storm report can't be read: ${line.slice(0, 80)}`);
    const size = Number(f[4]) || 0;
    const code = f[6];
    const kind = code === "T" ? "tornado" : code === "D" || (code === "G" && size >= 58) ? "wind" : code === "H" && size >= 1 ? "hail" : null;
    const [lat, lon] = [Number(f[2]), Number(f[3])];
    if (!kind || ELSEWHERE.has(f[10]!) || !f[2] || !f[3] || squareOf(lat, lon) < 0) return [];
    return [{ time: Date.UTC(+t[1]!, +t[2]! - 1, +t[3]!, +t[4]!, +t[5]!), kind, lat, lon }];
  });
  const kept: Report[] = [];
  for (const r of all.sort((a, b) => a.time - b.time)) {
    let again = false;
    for (let i = kept.length - 1; i >= 0 && r.time - kept[i]!.time <= 10 * 60_000 && !again; i--) again = kept[i]!.kind === r.kind && apart(kept[i]!, r) < 5;
    if (!again) kept.push(r);
  }
  return kept;
}

/** Kilometers on the grid. */
function apart(a: Report, b: Report): number {
  const [p, q] = [toPoint(a.lat, a.lon), toPoint(b.lat, b.lon)];
  return Math.hypot(p[0] - q[0], p[1] - q[1]) * (CELL_KM / BLOCK);
}

/** The squares of land whose middle lies within 40 km of a report. */
function hitBy(reports: readonly Report[], land: Uint8Array): Set<number> {
  const out = new Set<number>();
  for (const { lat, lon } of reports) {
    const [x, y] = toPoint(lat, lon).map((v) => (v - (BLOCK - 1) / 2) / BLOCK) as [number, number];
    for (let r = Math.max(0, Math.round(y) - 4); r <= Math.min(ROWS - 1, Math.round(y) + 4); r++) {
      for (let c = Math.max(0, Math.round(x) - 4); c <= Math.min(COLS - 1, Math.round(x) + 4); c++) {
        if (land[r * COLS + c] && Math.hypot(c - x, r - y) * CELL_KM <= 40) out.add(r * COLS + c);
      }
    }
  }
  return out;
}

/** Up to these sizes in km², and above the last. */
export const SIZES = [20_000, 40_000, 80_000, 120_000];

/** What is counted, summed over outlooks. Pairs are [all, those that had it]. */
export interface Tally {
  outlooks: number;
  areas: [number, number];
  /** By size, SIZES. */
  sizes: [number, number][];
  /** Reports in the outlooks' hours, and those inside an area; by REPORT_KINDS below. */
  reports: [number, number];
  kinds: [number, number][];
  /** Squares drawn, and those with a report within 40 km. */
  ground: [number, number];
  /** Squares drawn by the text's chance for a place, in tenths from 0 to 10: how many, the sum of the chances, how many had a report. */
  places: [number, number, number][];
}

export const noTally = (): Tally => ({
  outlooks: 0,
  areas: [0, 0],
  sizes: Array.from({ length: SIZES.length + 1 }, () => [0, 0]),
  reports: [0, 0],
  kinds: REPORT_KINDS.map(() => [0, 0]),
  ground: [0, 0],
  places: Array.from({ length: 11 }, () => [0, 0, 0]),
});

type Numbers = number | readonly Numbers[];
const plus = (a: Numbers, b: Numbers): Numbers => (typeof a === "number" ? a + (b as number) : a.map((x, i) => plus(x, (b as readonly Numbers[])[i]!)));
export const add = (a: Tally, b: Tally): Tally => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, plus(v, b[k as keyof Tally])])) as unknown as Tally;

function tallyOf(areas: { squares: number[]; chances?: number[] }[], reports: readonly Report[], hit: Set<number>, place: Formula["place"]): Tally {
  const out = noTally();
  out.outlooks = 1;
  const areaOf = new Map(areas.flatMap((a, i) => a.squares.map((s) => [s, i] as const)));
  const right = new Set<number>();
  for (const r of reports) {
    const area = areaOf.get(squareOf(r.lat, r.lon));
    for (const pair of [out.reports, out.kinds[REPORT_KINDS.indexOf(r.kind)]!]) {
      pair[0]++;
      if (area !== undefined) pair[1]++;
    }
    if (area !== undefined) right.add(area);
  }
  areas.forEach(({ squares, chances }, i) => {
    const km2 = squares.length * CELL_KM ** 2;
    const size = SIZES.findIndex((s) => km2 < s);
    for (const pair of [out.areas, out.sizes[size < 0 ? SIZES.length : size]!]) {
      pair[0]++;
      if (right.has(i)) pair[1]++;
    }
    squares.forEach((s, n) => {
      const was = hit.has(s) ? 1 : 0;
      out.ground[0]++;
      out.ground[1] += was;
      if (!chances) return;
      const p = placeChance(Math.min(0.999, Math.max(0.001, chances[n]!)), { place });
      const bin = out.places[Math.round(p * 10)]!;
      bin[0]++;
      bin[1] += p;
      bin[2] += was;
    });
  });
  return out;
}

/** A file that isn't an outlook throws: its hour is a gap then. */
export function readKept(raw: unknown): Kept {
  const k = raw as Kept;
  if (k?.v !== 1 || typeof k.formula !== "string" || !Array.isArray(k.areas) || !Array.isArray(k.simple) || new Date(k.run).toISOString() !== k.run || !(Date.parse(k.made) >= Date.parse(k.run))) throw new Error("Not a kept outlook");
  const fits = (s: number[]) => s.length > 0 && s.at(-1)! < COLS * ROWS;
  for (const a of k.areas) if (!fits(unpackSquares(a.squares)) || unpackSquares(a.squares).length !== a.chances.length || !/^[\w-]+$/.test(a.chances)) throw new Error("An area that can't be read");
  if (!k.simple.every((s) => fits(unpackSquares(s)))) throw new Error("An area of the simple rule that can't be read");
  return k;
}

/**
 * Its hours start 2 hours after the run's time. Written later than that (an older run stood in for a missing one), it
 * could be right about storms that had come before it went out: it isn't counted.
 */
export const tooLate = (k: Pick<Kept, "run" | "made">) => Date.parse(k.made) - Date.parse(k.run) > 2 * HOUR;

/** Runs of these hours were in the test; those in between never were. */
const tested = (run: string) => new Date(run).getUTCHours() % 3 === 0;

export interface FormulaCount {
  formula: string;
  /** This outlook and the simple rule, each in the hours the test had and in those between. */
  ours: { tested: Tally; between: Tally };
  simple: { tested: Tally; between: Tally };
}

/** Hours without an outlook that counts: nothing to work with at NOAA, ours, or one that went out too late. */
export interface Gaps {
  data: number;
  ours: number;
  late: number;
}

/** One day from 12 to 12 UTC, as it's saved. */
export interface DayCount {
  v: 1;
  day: string;
  /** Nothing is read again after the tenth day. */
  fixed: boolean;
  gaps: Gaps;
  counts: FormulaCount[];
  /** What was reported: minute after 12 UTC, kind's place in REPORT_KINDS, latitude, longitude. */
  reports: [number, number, number, number][];
}

export const startOf = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** The hours an outlook is about. */
const hoursOf = (run: string): [number, number] => [Date.parse(run) + 2 * HOUR, Date.parse(run) + 7 * HOUR];
/** The last hours of a day's outlooks end then. */
export const endOf = (day: string) => startOf(day) + 30 * HOUR;

export function countDay(day: string, outlooks: readonly Kept[], missingData: number, reports: readonly Report[], land: Uint8Array, fixed: boolean): DayCount {
  const counts = new Map<string, FormulaCount>();
  const inTime = outlooks.filter((k) => !tooLate(k));
  for (const k of inTime) {
    const [from, to] = hoursOf(k.run);
    const own = reports.filter((r) => r.time >= from && r.time < to);
    const hit = hitBy(own, land);
    // Files from before the correction was kept with them are all from the first version.
    const place = k.place ?? { a: 0.708, b: -0.3298 };
    const c = counts.get(k.formula) ?? { formula: k.formula, ours: { tested: noTally(), between: noTally() }, simple: { tested: noTally(), between: noTally() } };
    const hours = tested(k.run) ? "tested" : "between";
    c.ours[hours] = add(c.ours[hours], tallyOf(k.areas.map((a) => ({ squares: unpackSquares(a.squares), chances: unpackChances(a.chances) })), own, hit, place));
    c.simple[hours] = add(c.simple[hours], tallyOf(k.simple.map((s) => ({ squares: unpackSquares(s) })), own, hit, place));
    counts.set(k.formula, c);
  }
  for (const c of counts.values()) for (const t of [...Object.values(c.ours), ...Object.values(c.simple)]) for (const p of t.places) p[1] = Number(p[1].toFixed(3));
  const start = startOf(day);
  return {
    v: 1,
    day,
    fixed,
    gaps: { data: missingData, ours: 24 - outlooks.length - missingData, late: outlooks.length - inTime.length },
    counts: [...counts.values()],
    reports: reports.filter((r) => r.time >= start + 2 * HOUR && r.time < endOf(day)).map((r) => [(r.time - start) / 60_000, REPORT_KINDS.indexOf(r.kind), r.lat, r.lon]),
  };
}

/** A share of 100 with its 90 % range, or null when there's nothing to take it of. */
export type Share = { is: number; from: number; to: number } | null;
export interface Shares {
  right: Share;
  found: Share;
  /** Of the lower 48 states, on average over the outlooks. */
  drawn: Share;
  /** Of the drawn ground, what had a report within 40 km. */
  hit: Share;
}

/** What the page reads. */
export interface OutlookRecord {
  v: 1;
  made: string;
  /** One for each version of the formula, the newest first. */
  versions: {
    formula: string;
    since: string;
    until: string;
    days: { full: number; withAreas: number };
    gaps: Gaps;
    ours: { all: Tally; tested: Tally; between: Tally };
    simple: { all: Tally; tested: Tally; between: Tally };
    /** Null until there are enough days, areas and days with areas; each part of it also until it has enough days with areas of its own. */
    shares: { ours: Record<"all" | "tested" | "between", Shares | null>; simple: Record<"all" | "tested" | "between", Shares | null> } | null;
    /** The experiment has failed in real use. */
    stop: boolean;
    /** Every day: outlooks, areas, right ones, reports asked, found. */
    list: [day: string, outlooks: number, areas: number, right: number, reports: number, found: number][];
  }[];
}

/** One stormy day alone can have 30 areas, and says as much as one day does. */
export const ENOUGH = { days: 14, outlooks: 12, areas: 30, withAreas: 10 };
export const STOP = { days: 30, under: 0.5 };

/** The same numbers every time for the same days. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Shares with the ranges from drawing whole days again, 1,000 times. */
export function sharesOf(days: readonly Tally[], landSquares: number): Shares {
  const pairs = days.map((t) => [t.areas, t.reports, [t.outlooks * landSquares, t.ground[0]], t.ground] as [number, number][]);
  const shares = (pick: (i: number) => number) => {
    const sum = [0, 1, 2, 3].map(() => [0, 0]);
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[pick(i)]!;
      for (let k = 0; k < 4; k++) {
        sum[k]![0]! += p[k]![0];
        sum[k]![1]! += p[k]![1];
      }
    }
    return sum.map(([all, had]) => had! / all!);
  };
  const is = shares((i) => i);
  const next = dice(1);
  const again = Array.from({ length: 1000 }, () => shares(() => Math.floor(next() * pairs.length)));
  const [right, found, drawn, hit] = is.map((v, k): Share => {
    if (!Number.isFinite(v)) return null;
    const s = again.map((a) => a[k]!).filter(Number.isFinite).sort((a, b) => a - b);
    const at = (q: number) => Number(s[Math.round(q * (s.length - 1))]!.toFixed(4));
    return { is: Number(v.toFixed(4)), from: at(0.05), to: at(0.95) };
  }) as [Share, Share, Share, Share];
  return { right, found, drawn, hit };
}

export function recordOf(days: readonly DayCount[], landSquares: number, made: string): OutlookRecord {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const byFormula = new Map<string, { day: DayCount; count: FormulaCount }[]>();
  for (const day of sorted) for (const count of day.counts) byFormula.set(count.formula, [...(byFormula.get(count.formula) ?? []), { day, count }]);
  const versions = [...byFormula].map(([formula, own]): OutlookRecord["versions"][number] => {
    // The version in use goes on to the newest day, whether anything was kept of that or not.
    const last = own.at(-1)!.day;
    const inUse = last === sorted.findLast((d) => d.counts.length);
    const [since, until] = [own[0]!.day.day, (inUse ? sorted.at(-1)! : last).day];
    const each = (who: "ours" | "simple") => {
      const tested = own.map((o) => o.count[who].tested);
      const between = own.map((o) => o.count[who].between);
      return { all: tested.map((t, i) => add(t, between[i]!)), tested, between };
    };
    const [ours, simple] = [each("ours"), each("simple")];
    const sums = (e: typeof ours) => ({ all: e.all.reduce(add), tested: e.tested.reduce(add), between: e.between.reduce(add) });
    const daysWithAreas = (days: readonly Tally[]) => days.filter((t) => t.areas[0] > 0).length;
    const part = (days: readonly Tally[]) => (daysWithAreas(days) >= ENOUGH.withAreas ? sharesOf(days, landSquares) : null);
    const shares = (e: typeof ours) => ({ all: part(e.all), tested: part(e.tested), between: part(e.between) });
    const full = ours.all.filter((t) => t.outlooks >= ENOUGH.outlooks).length;
    const withAreas = daysWithAreas(ours.all);
    const enough = full >= ENOUGH.days && withAreas >= ENOUGH.withAreas && ours.all.reduce((n, t) => n + t.areas[0], 0) >= ENOUGH.areas;
    const s = enough ? { ours: shares(ours), simple: shares(simple) } : null;
    // Every day from its first to its last is asked for gaps, those nothing was kept of too: a day has a file all the same.
    const gaps = sorted.filter((d) => d.day >= since && d.day <= until).reduce((g, d) => ({ data: g.data + d.gaps.data, ours: g.ours + d.gaps.ours, late: g.late + d.gaps.late }), { data: 0, ours: 0, late: 0 });
    return {
      formula,
      since,
      until,
      days: { full, withAreas },
      gaps,
      ours: sums(ours),
      simple: sums(simple),
      shares: s,
      stop: !!s && withAreas >= STOP.days && [s.ours.all?.right, s.ours.all?.found].some((x) => !!x && x.to < STOP.under),
      list: own.map(({ day }, i) => [day.day, ours.all[i]!.outlooks, ...ours.all[i]!.areas, ...ours.all[i]!.reports]),
    };
  });
  return { v: 1, made, versions: versions.sort((a, b) => b.until.localeCompare(a.until) || b.since.localeCompare(a.since)) };
}
