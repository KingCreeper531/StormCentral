/**
 * A warned storm's path, the way storm-tracking apps draw it: where it is now,
 * a centre line an hour ahead with clock times every 15 minutes, a cone that
 * widens with the uncertainty, and the towns inside the cone with the time its
 * middle is level with each. Everything comes from the warning's own motion line
 * (science/storm-motion), moved on from its issue time to now.
 *
 * Counted on 316 warnings at 77 random moments of 2021 and 2022, against NOAA's radar mosaic (strong rain, 45 dBZ,
 * within 5 km of a town): branch tornado-together, tools/arrival/RESULT-PATH.md. The times are right for the storm's
 * middle, but of 100 towns that it reached it was there already at 19 when the time was told, and 5 minutes or more
 * before it at 32. No fixed number of minutes earlier was early enough on both halves of the count. So a time is never
 * told as when the storm gets there: the words are in lib/path-words.
 */
import type { StormMotion } from "./api/types";
import { bearingDeg, destination, haversineKm, type LatLon } from "./geo";
import { alongLine } from "./science/storm-motion";
import { MIN_PATH_KT, PATH_MINUTES } from "./storm-path-rules";

/** Marks along the centre line. */
export const PATH_MARK_MINUTES = [15, 30, 45, 60];
/**
 * The cone: this wide either side at the storm, plus this share of the distance travelled (about ±11°). With 1.5 km it
 * named 23 of 100 towns in the warned area that the storm reached, with 8 km, and as far behind, 59, and no more that it
 * never reached. Even 10 km and twice the spread left out 3 of 10, so no list of towns may stand for the warned area.
 */
const START_HALF_KM = 8;
const SPREAD = 0.2;
/** The warning's spot is one point in a storm that is often 20 km across: this far behind it, it's there still. */
export const BEHIND_KM = 8;

const RAD = Math.PI / 180;
const kmPerMin = (m: StormMotion) => (m.speedKt * 1.852) / 60;
export const coneHalfKm = (alongKm: number) => START_HALF_KM + Math.max(0, alongKm) * SPREAD;

/** Where each of the warning's reference points (or `from`) is now: moved on from its time, at most an hour. */
export function stormNow(m: StormMotion, now: number, from: LatLon[] = m.positions.map(([lon, lat]) => ({ lat, lon }))): LatLon[] {
  const elapsed = Math.min(60, Math.max(0, (now - Date.parse(m.time)) / 60_000) || 0);
  return from.map((p) => destination(p, m.headingDeg, kmPerMin(m) * elapsed));
}

export interface StormPath {
  /** Centre line from now to the end, [lon, lat]. */
  line: [number, number][];
  /** The cone around it and behind the storm, a closed ring. */
  cone: [number, number][];
  /** The storm now (minutes 0) and every 15 minutes along the line, with the time it gets there. */
  marks: { minutes: number; at: number; lat: number; lon: number }[];
}

/**
 * One path per reference point (a line of storms has several), or none when
 * the storm is barely moving. `until` (epoch ms) ends the path early, at the
 * warning's expiry for example.
 */
export function stormPaths(m: StormMotion, now: number, until = Infinity): StormPath[] {
  if (m.speedKt < MIN_PATH_KT) return [];
  const minutes = Math.min(PATH_MINUTES, Math.max(0, (until - now) / 60_000));
  if (minutes < 5) return [];
  const v = kmPerMin(m);
  const left = (m.headingDeg + 270) % 360;
  const right = (m.headingDeg + 90) % 360;
  // Enough steps that the cone's sides and the line follow the curve of the earth.
  const steps = Array.from({ length: 13 }, (_, i) => (minutes * i) / 12);
  return stormNow(m, now).map((start) => {
    const at = (min: number) => destination(start, m.headingDeg, v * min);
    const centre = steps.map(at);
    const behind = destination(start, (m.headingDeg + 180) % 360, BEHIND_KM);
    const side = (deg: number) => [destination(behind, deg, coneHalfKm(0)), ...centre.map((p, i) => destination(p, deg, coneHalfKm(v * steps[i]!)))];
    const ring = [...side(left), ...side(right).reverse()].map((p): [number, number] => [p.lon, p.lat]);
    ring.push(ring[0]!);
    const marks = [0, ...PATH_MARK_MINUTES.filter((x) => x <= minutes + 0.5)].map((min) => ({ minutes: min, at: now + min * 60_000, ...at(min) }));
    return { line: centre.map((p) => [p.lon, p.lat]), cone: ring, marks };
  });
}

export interface PathPlace extends LatLon {
  name: string;
  /** Bigger first when callouts compete for room: 0 city, 1 town, 2 village. */
  size: number;
}

/** Map tiles round a town's spot each in their own way, and one may have it twice: the same name this near is the same town. */
const SAME_TOWN_KM = 2;

/** Whether two lists name the same towns (in any order: map tiles arrive in no fixed one). */
export function samePlaces(a: readonly PathPlace[], b: readonly PathPlace[]): boolean {
  if (a.length !== b.length) return false;
  const key = (p: PathPlace) => `${p.name}|${p.size}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`;
  const have = new Set(a.map(key));
  return b.every((p) => have.has(key(p)));
}

export interface PathTown extends PathPlace {
  /** Minutes until the storm's middle is level with it (from now). Its strong rain is often there before. */
  minutes: number;
  /** That moment, epoch ms. */
  at: number;
  /** The storm is over it or right beside it: it has no time any more. */
  here: boolean;
}

/**
 * Towns inside the cone, or right behind the storm, within the path's hour, soonest first. Between a
 * line's reference points the line itself counts, and a town reached from
 * more than one place along it counts once, at the first.
 */
export function townsInPath(m: StormMotion, places: readonly PathPlace[], now: number, until = Infinity): PathTown[] {
  if (m.speedKt < MIN_PATH_KT) return [];
  const minutes = Math.min(PATH_MINUTES, Math.max(0, (until - now) / 60_000));
  const v = kmPerMin(m);
  const starts = stormNow(m, now, alongLine(m.positions));
  const best = new Map<string, PathTown>();
  for (const p of places) {
    for (const s of starts) {
      const d = haversineKm(s, p);
      if (d > v * minutes + 20) continue;
      const off = ((bearingDeg(s, p) - m.headingDeg + 540) % 360) - 180;
      const along = d * Math.cos(off * RAD);
      const cross = Math.abs(d * Math.sin(off * RAD));
      if (along < -BEHIND_KM || cross > coneHalfKm(along)) continue;
      const min = Math.max(0, along) / v;
      if (min > minutes) continue;
      const here = along < 0 || d <= START_HALF_KM;
      const key = `${p.name}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`;
      const prev = best.get(key);
      if (!prev || Number(here) > Number(prev.here) || (here === prev.here && min < prev.minutes)) best.set(key, { ...p, minutes: min, at: now + min * 60_000, here });
    }
  }
  const out: PathTown[] = [];
  for (const town of [...best.values()].sort((a, b) => Number(b.here) - Number(a.here) || a.minutes - b.minutes || a.size - b.size))
    if (!out.some((o) => o.name === town.name && haversineKm(o, town) < SAME_TOWN_KM)) out.push(town);
  return out.sort((a, b) => a.minutes - b.minutes || a.size - b.size);
}
