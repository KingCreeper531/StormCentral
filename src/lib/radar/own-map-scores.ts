/**
 * How our own radar map does against NOAA's two, as the server scores it every hour (mosaic/score.ts) and the page of
 * numbers shows it (/radar-scores). The rules are the ones the map was tested by: airport stations say where rain or
 * snow falls, and no map uses them.
 */
export const SCORED_MAPS = ["ours", "base", "lowest"] as const;
/** From these strengths on a map shows something, dBZ. Always both. */
export const SCORED_FROM = [5, 15] as const;

/** For each of SCORED_MAPS and each of SCORED_FROM: at how many stations the map shows something. */
export type Counts = [number, number][];

/** Wet and dry stations of one moment, and where the maps show something. */
export interface Tally {
  wet: number;
  dry: number;
  seen: Counts;
  false: Counts;
}

export interface ScoreRow {
  /** The moment on the map. The stations are read 10 minutes later. */
  time: number;
  all: Tally;
  /** West of 105 degrees, where our map isn't shown (or wasn't at first). */
  west: Tally;
  /** Stations with snow, and dry ones with rain within 40 km (`false` is what counts there). */
  snow: Tally;
  near: Tally;
  /** Storms: km2 of 45 dBZ and more in ours that neither NOAA map has anything like within 3 km, the strongest of them, and km2 of storms both have, and of those ours lacks. */
  strange: { km2: number; worst: [lat: number, lon: number, dbz: number][] };
  storms: { km2: number; missing: number };
  /** How old our scans were, minutes: the middle one. */
  age: number;
  /** The process since the row before: scans a minute, percent of one core, the most memory in MB, and minutes it has been running. */
  server: { scans: number; cpu: number; memory: number; up: number };
}

export interface ScoreFile {
  rows: ScoreRow[];
}

export interface MapScore {
  /** 50 is chance, about 90 the best possible: the middle of the next two. */
  score: number;
  seen: number;
  empty: number;
}

/**
 * The maps' scores over some moments. Dry stations count as much as their moment has wet ones, so a map that only knows
 * "it's a rainy day" earns nothing. null: too few stations to say anything.
 */
export function scoreOf(tallies: readonly Tally[], map: number, from: number): MapScore | null {
  let wet = 0;
  let seen = 0;
  let wrong = 0;
  for (const t of tallies) {
    if (!t.wet || !t.dry) continue;
    wet += t.wet;
    seen += t.seen[map]![from]!;
    wrong += (t.wet * t.false[map]![from]!) / t.dry;
  }
  if (wet < 40) return null;
  const s = (100 * seen) / wet;
  const e = 100 - (100 * wrong) / wet;
  return { score: (s + e) / 2, seen: s, empty: e };
}

/** The share of dry stations that are empty on a map, percent, or null without any. */
export function emptyOf(tallies: readonly Tally[], map: number, from: number): number | null {
  const dry = tallies.reduce((n, t) => n + t.dry, 0);
  return dry ? 100 - (100 * tallies.reduce((n, t) => n + t.false[map]![from]!, 0)) / dry : null;
}

/** How sure a lead is: in how many of 100 other mixes of the same days ours would be ahead of a map. */
export function sureOf(rows: readonly ScoreRow[], map: number, from: number): number | null {
  const days = new Map<number, Tally[]>();
  for (const r of rows) {
    const day = Math.floor(r.time / 86_400_000);
    days.set(day, [...(days.get(day) ?? []), r.all]);
  }
  if (days.size < 5) return null;
  const all = [...days.values()];
  // The same draws every time, so the page doesn't change by itself.
  let seed = 7;
  const next = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  let ahead = 0;
  const mixes = 400;
  for (let i = 0; i < mixes; i++) {
    const some = all.flatMap(() => all[Math.floor(next() * all.length)]!);
    const ours = scoreOf(some, 0, from);
    const other = scoreOf(some, map, from);
    if (ours && other && ours.score > other.score) ahead++;
  }
  return Math.round((100 * ahead) / mixes);
}
