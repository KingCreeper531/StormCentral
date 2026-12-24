/**
 * Reads the record without trusting any of it: every field is checked, so that a file that's half right gives a plain
 * sentence and not a broken page. Shares that rest on less than the rules ask for (outlook/RECORD.md) are dropped, whatever the file says.
 */
import { ENOUGH, REPORT_KINDS, SIZES, type OutlookRecord, type Share, type Shares, type Tally } from "./record-file";

type Raw = Record<string, unknown>;
type Version = OutlookRecord["versions"][number];
class Bad extends Error {}

const object = (v: unknown): Raw => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Bad();
  return v as Raw;
};
const list = (v: unknown, max = 100_000): unknown[] => {
  if (!Array.isArray(v) || v.length > max) throw new Bad();
  return v;
};
const exactly = (v: unknown, n: number): unknown[] => {
  if (list(v).length !== n) throw new Bad();
  return v as unknown[];
};
const number = (v: unknown, max = Number.MAX_SAFE_INTEGER): number => {
  if (typeof v !== "number" || !(v >= 0 && v <= max)) throw new Bad();
  return v;
};
const count = (v: unknown): number => {
  if (!Number.isInteger(v)) throw new Bad();
  return number(v);
};
const day = (v: unknown): string => {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d$/.test(v) || !Number.isFinite(Date.parse(v))) throw new Bad();
  return v;
};
/** How many, and how many of those had it. */
const pair = (v: unknown): [number, number] => {
  const [all, had] = exactly(v, 2).map(count) as [number, number];
  if (had > all) throw new Bad();
  return [all, had];
};

function tally(v: unknown): Tally {
  const t = object(v);
  return {
    outlooks: count(t.outlooks),
    areas: pair(t.areas),
    sizes: exactly(t.sizes, SIZES.length + 1).map(pair),
    reports: pair(t.reports),
    kinds: exactly(t.kinds, REPORT_KINDS.length).map(pair),
    ground: pair(t.ground),
    places: exactly(t.places, 11).map((p) => {
      const [n, said, had] = exactly(p, 3);
      const [all, was] = pair([n, had]);
      return [all, number(said, all + 1), was];
    }),
  };
}

function share(v: unknown): Share {
  if (v === null) return null;
  const s = object(v);
  const [from, is, to] = [number(s.from, 1), number(s.is, 1), number(s.to, 1)];
  if (from > to) throw new Bad();
  return { is, from, to };
}
const shares = (v: unknown): Shares | null => {
  if (v === null) return null;
  const s = object(v);
  return { right: share(s.right), found: share(s.found), drawn: share(s.drawn), hit: share(s.hit) };
};
function parts<T>(v: unknown, read: (x: unknown) => T): Record<"all" | "tested" | "between", T> {
  const p = object(v);
  return { all: read(p.all), tested: read(p.tested), between: read(p.between) };
}

function version(v: unknown): Version {
  const r = object(v);
  if (typeof r.formula !== "string" || r.formula.length > 40) throw new Bad();
  const [d, g] = [object(r.days), object(r.gaps)];
  const days = {
    all: count(d.all),
    full: count(d.full),
    withAreas: count(d.withAreas),
    sizes: exactly(d.sizes, SIZES.length + 1).map(count),
    kinds: exactly(d.kinds, REPORT_KINDS.length).map(count),
    places: exactly(d.places, 11).map(count),
  };
  const ours = parts(r.ours, tally);
  const raw = r.shares === null ? null : object(r.shares);
  const own = raw && { ours: parts(raw.ours, shares), simple: parts(raw.simple, shares) };
  const enough = days.full >= ENOUGH.days && days.withAreas >= ENOUGH.withAreas && ours.all.areas[0] >= ENOUGH.areas;
  return {
    formula: r.formula,
    since: day(r.since),
    until: day(r.until),
    days,
    gaps: { data: count(g.data), ours: count(g.ours), late: count(g.late) },
    ours,
    simple: parts(r.simple, tally),
    shares: enough && own?.ours.all ? own : null,
    stop: r.stop === null ? null : day(r.stop),
    list: list(r.list).map((x) => {
      const [on, outlooks, areas, right, reports, found] = exactly(x, 6);
      return [day(on), count(outlooks), ...pair([areas, right]), ...pair([reports, found])];
    }),
  };
}

/** Throws for anything that isn't a whole record. */
export function readRecord(raw: unknown): OutlookRecord {
  const r = object(raw);
  if (r.v !== 1 || typeof r.made !== "string" || !Number.isFinite(Date.parse(r.made))) throw new Bad();
  // The first files had no list of days without reports: there were none.
  return { v: 1, made: r.made, uncounted: list(r.uncounted ?? []).map(day), versions: list(r.versions, 100).map(version) };
}
