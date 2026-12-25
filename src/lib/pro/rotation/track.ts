/**
 * A storm's rotation as a column, and followed from one lowest scan to the next.
 *
 * A column is a rotation in the lowest tilt with others above it, each moved to the same minute with the storm's motion:
 * the tilts are scanned one after the other, and a storm goes a mile or two in the time between.
 * A track looks for its next column where the last one should be by then. It never looks into the future, so what is
 * counted in trial-3d/rotation is what a live run would have had.
 *
 * Places are km east and north of the radar, times epoch ms.
 */
import type { Rotation } from "./find";

/** km per minute. */
export interface Motion {
  east: number;
  north: number;
}

export interface Tilt {
  /** Degrees. */
  elevation: number;
  rotations: Rotation[];
}

/** One lowest scan, with the newest scans of the tilts above it that were there when it ended. */
export interface Look {
  /** The end of the lowest scan. */
  time: number;
  low: (Rotation & { motion?: Motion | null })[];
  above: Tilt[];
}

export interface Level {
  x: number;
  y: number;
  z: number;
  speed: number;
  across: number;
  /** When the beam was there. The place is moved from then to the column's time. */
  seen: number;
}

export interface Column extends Rotation {
  /** From the lowest up, the lowest tilt's own first. */
  levels: Level[];
  /** The storm's motion here, from its echo. Null when it couldn't be told. */
  motion: Motion | null;
}

export interface Track {
  id: number;
  columns: Column[];
  /** Lowest scans in a row in which it wasn't found. */
  missed: number;
  over: boolean;
}

export interface Settings {
  /** A new column needs this strength, m/s. */
  least: number;
  /** The next one is looked for this near to where it should be, km. */
  reach: number;
  /** So many scans in a row without it end the track. */
  misses: number;
  /** The place ahead: this share of the track's own motion, the rest the storm's. */
  share: number;
  /** The track's own motion over so many minutes. */
  over: number;
}

/** A column that's followed may get weaker than a new one by this much, m/s. */
export const WEAKER = 2.5;
/** A tilt above has its rotation at most this far from the one below, km, and is at most this old, minutes. */
const LEAN_KM = 3;
const OLD_MIN = 6;
/** So many tilts in a row may be without it. */
const GAPS = 1;
/** A stronger rotation may be this much further away for each m/s, km. */
const PULL = 0.1;

const still: Motion = { east: 0, north: 0 };
const minutes = (ms: number) => ms / 60_000;

/** The rotations above one in the lowest tilt. */
export function columnOf(low: Rotation & { motion?: Motion | null }, above: readonly Tilt[], motion: Motion = low.motion ?? still): Column {
  const levels: Level[] = [{ x: low.x, y: low.y, z: low.z, speed: low.speed, across: low.across, seen: low.time }];
  let gaps = 0;
  for (const tilt of [...above].sort((a, b) => a.elevation - b.elevation)) {
    const last = levels.at(-1)!;
    let best: Level | null = null, off = LEAN_KM;
    for (const r of tilt.rotations) {
      const dt = minutes(low.time - r.time);
      if (Math.abs(dt) > OLD_MIN || r.z <= last.z) continue;
      const x = r.x + motion.east * dt, y = r.y + motion.north * dt, d = Math.hypot(x - last.x, y - last.y);
      if (d <= off) (off = d), (best = { x, y, z: r.z, speed: r.speed, across: r.across, seen: r.time });
    }
    if (best) levels.push(best), (gaps = 0);
    else if (++gaps > GAPS) break;
  }
  const { motion: _, ...own } = low;
  return { ...own, levels, motion: low.motion ?? null };
}

/** The storm's motion as last known on a track. */
export const stormMotion = (t: Pick<Track, "columns">): Motion => t.columns.findLast((c) => c.motion)?.motion ?? still;

/** The track's own motion: a line through its places of the last `over` minutes. Null with fewer than three places or 8 minutes. */
export function ownMotion(t: Pick<Track, "columns">, over: number): Motion | null {
  const last = t.columns.at(-1)!, c = t.columns.filter((q) => minutes(last.time - q.time) <= over);
  if (c.length < 3 || minutes(last.time - c[0]!.time) < 8) return null;
  const at = c.map((q) => minutes(q.time - last.time)), n = c.length;
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / n;
  const mt = mean(at), mx = mean(c.map((q) => q.x)), my = mean(c.map((q) => q.y));
  let tt = 0, tx = 0, ty = 0;
  c.forEach((q, i) => {
    tt += (at[i]! - mt) ** 2;
    tx += (at[i]! - mt) * (q.x - mx);
    ty += (at[i]! - mt) * (q.y - my);
  });
  return { east: tx / tt, north: ty / tt };
}

/** How the column is taken to move on. */
export function motionAhead(t: Pick<Track, "columns">, { share, over }: Pick<Settings, "share" | "over">): Motion {
  const storm = stormMotion(t), own = ownMotion(t, over);
  if (!own) return storm;
  // Without the echo's motion the track's own is all there is.
  const w = t.columns.some((c) => c.motion) ? share : 1;
  return { east: w * own.east + (1 - w) * storm.east, north: w * own.north + (1 - w) * storm.north };
}

/** Where it should be at a time, worked out and not measured. */
export function placeAt(t: Pick<Track, "columns">, time: number, s: Pick<Settings, "share" | "over">): { x: number; y: number } {
  const last = t.columns.at(-1)!, m = motionAhead(t, s), dt = minutes(time - last.time);
  return { x: last.x + m.east * dt, y: last.y + m.north * dt };
}

export class Tracker {
  readonly tracks: Track[] = [];
  private next = 1;

  constructor(readonly settings: Settings) {}

  /** Takes in the next lowest scan. Gives the columns in it, each on its track. */
  look(look: Look): Track[] {
    const { least, reach, misses } = this.settings;
    const found = look.low.filter((r) => r.speed >= least - WEAKER).map((r) => columnOf(r, look.above));
    const going = this.tracks.filter((t) => !t.over);
    const pairs: { t: Track; c: Column; cost: number }[] = [];
    for (const t of going)
      for (const c of found) {
        const p = placeAt(t, c.time, this.settings), d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d <= reach * (1 + 0.5 * t.missed)) pairs.push({ t, c, cost: d - PULL * c.speed });
      }
    pairs.sort((a, b) => a.cost - b.cost);
    const used = new Set<Track | Column>();
    for (const { t, c } of pairs) {
      if (used.has(t) || used.has(c)) continue;
      used.add(t).add(c);
      t.columns.push(c);
      t.missed = 0;
    }
    for (const t of going) if (!used.has(t) && ++t.missed >= misses) t.over = true;
    // A new one has to be strong enough and go up to another tilt.
    for (const c of found)
      if (!used.has(c) && c.speed >= least && c.levels.length > 1) {
        const t = { id: this.next++, columns: [c], missed: 0, over: false };
        this.tracks.push(t);
        used.add(t);
      }
    return this.tracks.filter((t) => used.has(t));
  }
}
