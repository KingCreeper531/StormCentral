/**
 * Which path of the damage survey belongs to which tornado of the official record. The survey (NWS Damage Assessment
 * Toolkit) is preliminary, its times can be hours off, and paths are missing; the record (NOAA's Storm Events) has the
 * final word on times, length, width and rating. A path is only shown where both agree.
 *
 * THE RULE, written before the first run (December 25, 2026). A path belongs to a tornado when all of these hold:
 *  1. Day: they start at most 12 hours apart.
 *  2. Distance: the path's two ends lie within 2 km of the official start and end. Which end is the start goes by the record.
 *  3. Length: the path is as long as the official length, give or take 15 % or 800 m.
 *  4. Rating: the same. (Added after the first run: the survey's "UNKNOWN" is the record's EFU, "couldn't be rated".)
 *  5. One each: no other path and no other tornado fits. Several paths that lie within 300 m of each other are the same
 *     one, entered twice; the one edited last counts.
 * Width isn't asked for: it's missing for one in ten. Where the survey's differs by more than a quarter and 50 yards, the
 * official width is drawn and the page gives both.
 * Everything else is "no surveyed path in the archive", which doesn't say that there was no survey.
 */
import type { LatLon } from "../geo";
import { apart, lengths, nearestOn, plane } from "./line";

export const RULE = { hours: 12, endsM: 2000, lengthShare: 0.15, lengthM: 800, sameM: 300, widthShare: 0.25, widthYd: 50 } as const;

/** One county's part of a tornado, as Storm Events lists it. */
export interface Part {
  id: number;
  from: number;
  to: number;
  start: LatLon;
  end: LatLon;
  rating: number;
  miles: number;
  yards: number;
  killed?: number;
  hurt?: number;
  /** State and county: Storm Events cuts a tornado at every county line, and only there. */
  county?: string;
  /** The month of its start by its own clock: one still going at a month's end is cut there too. */
  month?: string;
}

/** A whole tornado: its parts in order. */
export interface Official extends Part {
  parts: Part[];
}

export interface Survey {
  id: number;
  from: number;
  line: LatLon[];
  rating: number;
  yards: number | null;
  edited: number;
}

const HOUR = 3_600_000;
const metres = (a: LatLon, b: LatLon) => apart([0, 0], plane(a).to(b));

/**
 * Pairs looked at by hand on December 28, 2026, by what the entries say of themselves: the first number's tornado went on
 * as the second's, though their ends lie farther apart than the rule below allows. Two reasons: somebody died or was
 * hurt in one of them, or NOAA names the other county in the entry and both accounts tell of the crossing.
 */
export const SAME: readonly (readonly [number, number])[] = [
  [301829, 304706], [300459, 300460], [87295, 87298], [351147, 351152], [297492, 297552], [116822, 116832], [301882, 343727], [85074, 79453], [107422, 107423],
  [106254, 107431], [267568, 275103], [293512, 301297], [423982, 422089], [422089, 420570], [359741, 359693], [365575, 359707], [412029, 412030], [444681, 444682],
  [621845, 621846], [743463, 743476], [1223222, 1223228], [79458, 79465], [100705, 100715], [132094, 132095], [239944, 239948], [325083, 325089], [422499, 430812],
  [414295, 414332], [643745, 643746], [785411, 785416], [820424, 822096], [946129, 937925], [1066127, 1066128], [1130710, 1136351], [1220985, 1210444], [1257561, 1257563], [79453, 79454], [987670, 979869], [251492, 255613],
]; // prettier-ignore
/** And pairs that fit the rule but call themselves two tornadoes. */
export const APART: readonly (readonly [number, number])[] = [[830454, 830455], [896672, 896675], [1030837, 1030884], [1166361, 1166364]]; // prettier-ignore

/**
 * Storm Events cuts a tornado at every county line. A part goes on in another county where it ends: within 2 km and 3
 * minutes, the nearest pairs first. Two entries of one county are two tornadoes (they say so themselves, nearly always),
 * except where a month ends in between.
 */
export function joinParts(parts: readonly Part[]): Official[] {
  const order = [...parts].sort((a, b) => a.from - b.from || a.to - b.to);
  const next = new Map<Part, Part>();
  const taken = new Set<Part>();
  const pairs: { a: Part; b: Part; d: number }[] = [];
  const id = new Map(order.map((p) => [p.id, p]));
  for (const [x, y] of SAME) if (id.has(x) && id.has(y)) pairs.push({ a: id.get(x)!, b: id.get(y)!, d: -1 });
  const MINUTE = 60_000;
  // In order of their start, so only those around another's end are looked at.
  let low = 0;
  for (const a of order) {
    while (low < order.length && order[low]!.from < a.from) low++;
    for (let i = low; i < order.length && order[i]!.from <= a.to + 3 * MINUTE; i++) {
      const b = order[i]!;
      if (b === a || b.from < a.to - 3 * MINUTE || (b.from === a.from && b.to <= a.to)) continue;
      if (APART.some(([x, y]) => x === a.id && y === b.id)) continue;
      const d = metres(a.end, b.start);
      const county = a.county !== undefined && a.county === b.county;
      if (county ? a.month !== b.month && d <= 300 && b.from <= a.to + 2 * MINUTE : d <= 2000) pairs.push({ a, b, d });
    }
  }
  for (const { a, b } of pairs.sort((p, q) => p.d - q.d)) {
    if (next.has(a) || taken.has(b)) continue;
    next.set(a, b);
    taken.add(b);
  }
  return order
    .filter((p) => !taken.has(p))
    .map((first) => {
      const list = [first];
      for (let p = next.get(first); p && !list.includes(p); p = next.get(p)) list.push(p);
      const last = list.at(-1)!;
      return {
        id: first.id,
        from: first.from,
        to: Math.max(...list.map((p) => p.to)),
        start: first.start,
        end: last.end,
        rating: Math.max(...list.map((p) => p.rating)),
        miles: Math.round(list.reduce((s, p) => s + p.miles, 0) * 100) / 100,
        yards: Math.max(...list.map((p) => p.yards)),
        killed: list.reduce((s, p) => s + (p.killed ?? 0), 0),
        hurt: list.reduce((s, p) => s + (p.hurt ?? 0), 0),
        parts: list,
      };
    });
}

/** Whether rules 1 to 4 hold, and whether the path has to be turned round. */
export function fits(o: Official, s: Survey): "as it is" | "turned" | null {
  if (Math.abs(o.from - s.from) > RULE.hours * HOUR || o.rating !== s.rating || s.line.length < 2) return null;
  const { to } = plane(o.start);
  const [a, b, x, y] = [to(o.start), to(o.end), to(s.line[0]!), to(s.line.at(-1)!)];
  const [same, turned] = [Math.max(apart(a, x), apart(b, y)), Math.max(apart(a, y), apart(b, x))];
  if (Math.min(same, turned) > RULE.endsM) return null;
  const [long, official] = [lengths(s.line.map(to)).at(-1)!, o.miles * 1609.344];
  if (Math.abs(long - official) > Math.max(RULE.lengthM, RULE.lengthShare * official)) return null;
  return same <= turned ? "as it is" : "turned";
}

export function sameLine(a: Survey, b: Survey): boolean {
  const { to } = plane(a.line[0]!);
  const [p, q] = [a.line.map(to), b.line.map(to)];
  const [ps, qs] = [lengths(p), lengths(q)];
  return p.every((v) => nearestOn(q, qs, v).off <= RULE.sameM) && q.every((v) => nearestOn(p, ps, v).off <= RULE.sameM);
}

/** Each tornado with its path, by the rule above. */
export function matchAll(officials: readonly Official[], surveys: readonly Survey[]): Map<Official, Survey> {
  const byDay = new Map<number, Survey[]>();
  const day = (t: number) => Math.floor(t / (24 * HOUR));
  for (const s of surveys) byDay.set(day(s.from), [...(byDay.get(day(s.from)) ?? []), s]);
  const wanted = new Map<Official, Survey>();
  const claims = new Map<number, Official[]>();
  for (const o of officials) {
    const found = [-1, 0, 1].flatMap((d) => byDay.get(day(o.from) + d) ?? []).filter((s) => fits(o, s));
    if (!found.length) continue;
    const newest = found.reduce((a, b) => (b.edited > a.edited ? b : a));
    if (found.some((s) => s !== newest && !sameLine(s, newest))) continue;
    wanted.set(o, newest);
    for (const s of found) claims.set(s.id, [...(claims.get(s.id) ?? []), o]);
  }
  const out = new Map<Official, Survey>();
  for (const [o, s] of wanted) {
    if (claims.get(s.id)!.length > 1) continue;
    out.set(o, fits(o, s) === "turned" ? { ...s, line: [...s.line].reverse() } : s);
  }
  return out;
}

/** The survey's width, when the page has to give both. */
export const otherWidth = (official: number, survey: number | null): number | undefined =>
  survey != null && Math.abs(survey - official) > Math.max(RULE.widthYd, RULE.widthShare * official) ? Math.round(survey) : undefined;
