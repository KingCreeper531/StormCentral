/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
/**
 * Follows the rotation through the scans that read.ts wrote and holds it against the surveys (RULES.md).
 *   node count.mjs choose <folder of choose> <out settings.json>
 *   node count.mjs count <folder of choose> <folder of count> <settings.json> <out.json>
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { motionAhead, Tracker, type Column, type Look, type Settings, type Track } from "../../../src/lib/pro/rotation/track";
import { hasDebris, type DebrisLimits } from "../../../src/lib/pro/rotation/debris";
import { CORRELATIONS, ECHOES, fromRadar, type Low, type Scan } from "./scans";

const MILE = 1.609344, NEAR_KM = 5 * MILE, START_KM = 10, OFF_KM = 5;
export const LEADS = [0, 5, 10, 15, 20];

interface Case { case: number; kind: "tornado" | "no tornado"; band: number; miles: number; day: string; radar: string; warned?: boolean; group?: string; tornado?: any; seen?: { t: number; lat: number; lon: number }; }
export interface Read { c: Case; radar: { lat: number; lon: number }; looks: Look[]; truth: ((ms: number) => { x: number; y: number } | null) | null; from: number; to: number; }

/** The surveyed place at a time, km east and north of the radar. */
export function truthOf(t: any, radar: { lat: number; lon: number }) {
  const p = t.lat.map((la: number, i: number) => fromRadar(radar, la, t.lon[i])) as { x: number; y: number }[];
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1]! + Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.y - p[i - 1]!.y));
  const k = t.knots as [number, number][], long = s.at(-1)! / k.at(-1)![1];
  return (ms: number) => {
    const at = ms / 1000;
    if (at < k[0]![0] || at > k.at(-1)![0]) return null;
    let j = 1;
    while (j < k.length - 1 && k[j]![0] < at) j++;
    const [a, b] = [k[j - 1]!, k[j]!], d = (a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0])) * long;
    let i = 1;
    while (i < s.length - 1 && s[i]! < d) i++;
    const w = Math.min(1, Math.max(0, (d - s[i - 1]!) / Math.max(1e-9, s[i]! - s[i - 1]!)));
    return { x: p[i - 1]!.x + (p[i]!.x - p[i - 1]!.x) * w, y: p[i - 1]!.y + (p[i]!.y - p[i - 1]!.y) * w };
  };
}

/** Each lowest scan with the newest scans above it that had ended by then. */
export function looksOf(scans: Scan[]): Look[] {
  return scans.filter((s) => s.low).map((s) => {
    const newest = new Map<number, Scan>();
    for (const q of scans) if (!q.low && q.end <= s.end && s.end - q.time <= 7 * 60_000 && (newest.get(Math.round(q.elevation * 10))?.time ?? 0) <= q.time) newest.set(Math.round(q.elevation * 10), q);
    return { time: s.end, low: s.rotations as Low[], above: [...newest.values()].map((q) => ({ elevation: q.elevation, rotations: q.rotations })) };
  });
}

export function load(folder: string, part: string): Read[] {
  const cases = (JSON.parse(readFileSync("trial-3d/rotation/measure/cases.json", "utf8")) as (Case & { part: string })[]).filter((c) => c.part === part), out: Read[] = [];
  for (const c of cases) {
    const f = `${folder}/${c.case}.json`;
    if (!existsSync(f)) { console.log("not read:", c.case, c.kind, c.day, c.radar); continue; }
    const r = JSON.parse(readFileSync(f, "utf8")), looks = r.radar ? looksOf(r.scans) : [];
    const from = c.tornado ? c.tornado.t0 * 1000 : c.seen!.t * 1000 - 5 * 60_000, to = c.tornado ? c.tornado.t1 * 1000 : c.seen!.t * 1000 + 35 * 60_000;
    if (looks.filter((l) => l.time >= from && l.time <= to).length < 2) { console.log("too few scans:", c.case, c.kind, c.day, c.radar, looks.length); continue; }
    out.push({ c, radar: r.radar, looks, truth: c.tornado ? truthOf(c.tornado, r.radar) : null, from, to });
  }
  return out;
}

export interface Step { time: number; end: number; found: boolean; following: boolean; error: number | null; other: boolean; lead: { own: (number | null)[][]; } | null; column: Column | null; t: Track | null; shown: number; ahead: { x: number; y: number }[] | null }
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** How often a shown column would be within 5 miles of a place that isn't the tornado's: eight places 25 km away from it. */
function chance(r: Read, shown: Track[]): number {
  let hits = 0;
  for (let a = 0; a < 8; a++) if (shown.some((t) => { const c = t.columns.at(-1)!, p = r.truth?.(c.time); return !!p && dist(c, { x: p.x + 25 * Math.cos((a * Math.PI) / 4), y: p.y + 25 * Math.sin((a * Math.PI) / 4) }) <= NEAR_KM; })) hits++;
  return hits / 8;
}

/** One case, followed as a live run would. `again`: after a loss it begins again at the column nearest to the tornado, which a live run can't know. */
export function follow(r: Read, s: Settings, again = true) {
  const tracker = new Tracker(s), steps: { look: Look; shown: Track[]; followed: Track | null; column: Column | null; error: number | null; found: boolean; chance: number }[] = [];
  let mine: Track | null = null, losses = 0, starts = 0;
  for (const look of r.looks) {
    const shown = tracker.look(look);
    if (look.time < r.from) continue;
    const here = (c: Column) => (r.truth ? r.truth(c.time) : null);
    if (r.truth ? !r.truth(look.time) : look.time > r.to) break;
    const last = (t: Track) => t.columns.at(-1)!;
    const off = shown.map((t) => { const p = here(last(t)); return p ? dist(last(t), p) : Infinity; });
    if (mine?.over) (losses++, (mine = null));
    if (!mine && (!starts || (r.truth && again))) {
      // A tornado: the shown column nearest to it. Without one: nearest to where the radars' list had it.
      const d = r.truth ? off : shown.map((t) => (look.time <= r.c.seen!.t * 1000 + 10 * 60_000 ? dist(last(t), fromRadar(r.radar, r.c.seen!.lat, r.c.seen!.lon)) : Infinity));
      const i = d.indexOf(Math.min(...d));
      if (d[i]! <= START_KM) (mine = shown[i]!), starts++;
    }
    const column = mine && shown.includes(mine) ? last(mine) : null;
    steps.push({ look, shown, followed: mine, column, error: column && r.truth ? off[shown.indexOf(mine!)]! : null, found: off.some((d) => d <= NEAR_KM), chance: chance(r, shown) });
  }
  let jumps = 0, was = false;
  steps.forEach((q, i) => {
    if (r.truth) {
      if (q.error === null || q.error === Infinity) return;
      const others = q.shown.filter((t) => t !== q.followed).map((t) => dist(t.columns.at(-1)!, r.truth!(t.columns.at(-1)!.time) ?? { x: 1e9, y: 1e9 }));
      const off = q.error > OFF_KM && others.some((d) => d <= q.error! - 3);
      if (off && was) jumps++;
      was = q.error <= OFF_KM;
    } else if (i && q.column) {
      const c = q.followed!.columns, k = c.indexOf(q.column);
      if (!k) return;
      const p = c[k - 1]!, m = motionAhead({ columns: c.slice(0, k) }, { share: 0, over: 15 }), dt = (q.column.time - p.time) / 60_000;
      if (dist(q.column, { x: p.x + m.east * dt, y: p.y + m.north * dt }) > 4) jumps++;
    }
  });
  return { steps, losses, starts, jumps };
}

/** Errors of the place ahead from every scan with the followed column, for each lead: [case, error]. */
export function ahead(reads: Read[], follows: ReturnType<typeof follow>[], s: Pick<Settings, "share" | "over">, ownPlace = false) {
  return LEADS.map((lead) => reads.flatMap((r, i) => follows[i]!.steps.flatMap((q) => {
    if (!q.column) return [];
    const all = q.followed!.columns, k = all.indexOf(q.column), t = q.column.time + lead * 60_000;
    let truth: { x: number; y: number } | null;
    if (ownPlace) {
      const j = all.findIndex((c) => c.time >= t);
      if (j < 0 || all[j]!.time - t > 4 * 60_000) return [];
      const [a, b] = [all[Math.max(0, j - 1)]!, all[j]!], w = b.time > a.time ? (t - a.time) / (b.time - a.time) : 1;
      truth = { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w };
    } else truth = r.truth?.(t) ?? null;
    if (!truth) return [];
    const m = motionAhead({ columns: all.slice(0, k + 1) }, s);
    return [{ r, step: q, e: dist({ x: q.column.x + m.east * lead, y: q.column.y + m.north * lead }, truth), at: q.column, m, lead }];
  })));
}

/** A quantile where every case weighs the same. */
export function quantile(v: { id: number; e: number }[], q: number): number {
  if (!v.length) return NaN;
  const n = new Map<number, number>();
  for (const x of v) n.set(x.id, (n.get(x.id) ?? 0) + 1);
  const s = [...v].sort((a, b) => a.e - b.e), total = n.size;
  let w = 0;
  for (const x of s) if ((w += 1 / n.get(x.id)! / total) >= q - 1e-9) return x.e;
  return s.at(-1)!.e;
}
export function share(v: { id: number; yes: boolean }[]): number {
  const by = new Map<number, [number, number]>();
  for (const x of v) { const b = by.get(x.id) ?? [0, 0]; b[0] += +x.yes; b[1]++; by.set(x.id, b); }
  return [...by.values()].reduce((a, [y, n]) => a + y / n, 0) / by.size;
}
/** 95% range: days drawn again. */
export function range<T extends { id: number }>(v: T[], day: (id: number) => string, f: (v: T[]) => number, draws = 2000): [number, number] {
  const by = new Map<string, T[]>();
  for (const x of v) { const d = day(x.id); by.set(d, [...(by.get(d) ?? []), x]); }
  const days = [...by.values()], got: number[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < draws; k++) {
    const pick: T[] = [];
    // A day drawn twice counts as two sets of cases.
    for (let i = 0; i < days.length; i++) for (const x of days[Math.floor(rnd() * days.length)]!) pick.push({ ...x, id: x.id + 10_000 * i });
    const y = f(pick);
    if (y === y) got.push(y);
  }
  got.sort((a, b) => a - b);
  return [got[Math.floor(got.length * 0.025)]!, got[Math.floor(got.length * 0.975)]!];
}

/** The small-sample 90% mark: of n cases the (n + 1) · 0.9th. */
export const mark90 = (v: { id: number; e: number }[]) => { const n = new Set(v.map((x) => x.id)).size; return quantile(v, Math.min(1, (0.9 * (n + 1)) / n)); };

export const debrisAt = (c: Column, l: DebrisLimits) => hasDebris(c.speed, Math.hypot(c.x, c.y), (c as unknown as Low).debris[CORRELATIONS.indexOf(l.correlation)]![ECHOES.indexOf(l.echo)]!, l);

/** Every shown column of every scan of all cases with the sign, right or false. */
export function debris(reads: Read[], s: Settings, l: DebrisLimits, tornadoes: { t0: number; t1: number; lat: number[]; lon: number[]; knots: any }[]) {
  const right = new Set<number>(), wrong: string[] = [], late: number[] = [];
  let flags = 0, bad = 0, columns = 0;
  for (const r of reads) {
    const tracker = new Tracker(s), near = tornadoes.filter((t) => t.t0 * 1000 < r.looks.at(-1)!.time && t.t1 * 1000 > r.looks[0]!.time - 20 * 60_000).map((t) => ({ t, at: truthOf(t, r.radar) }));
    for (const look of r.looks) for (const t of tracker.look(look)) {
      const c = t.columns.at(-1)!;
      columns++;
      if (!debrisAt(c, l)) continue;
      flags++;
      const ok = near.some(({ t: q, at }) => {
        const p = c.time < q.t0 * 1000 - 60_000 ? null : c.time <= q.t1 * 1000 ? at(Math.max(c.time, q.t0 * 1000)) : c.time <= q.t1 * 1000 + 15 * 60_000 ? at(q.t1 * 1000) : null;
        // Gone for a while: the debris goes on with the storm.
        return p && dist(c, p) <= NEAR_KM + Math.max(0, c.time / 1000 - q.t1) * 0.02;
      });
      if (ok) { if (r.truth && r.truth(c.time) && dist(c, r.truth(c.time)!) <= NEAR_KM) right.add(r.c.case); } else { bad++; wrong.push(`${r.c.case} ${r.c.kind} ${r.c.day} K${r.c.radar} ${new Date(c.time).toISOString()} ${Math.round(Math.hypot(c.x, c.y) / MILE)} mi ${c.speed.toFixed(0)} m/s`); }
    }
  }
  return { flags, bad, columns, right: [...right], wrong, late };
}
