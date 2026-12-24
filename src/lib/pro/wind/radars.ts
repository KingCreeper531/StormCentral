/**
 * Which two radars can measure the wind inside a storm together.
 *
 * A radar only sees the wind along its beam. Two beams that cross at the
 * storm give the wind across the ground, and how it comes together or spreads
 * out with height gives the air going up and down. Beams that run nearly
 * along each other (from the same side, or from opposite ones) measure the
 * same thing twice. Far from a radar the gates get wide and the lowest beam is
 * high above the ground, so the rising air can't be worked out any more, and
 * past that nothing can.
 */
import { bearingDeg, haversineKm, type LatLon } from "@/lib/geo";
import { RADAR_SITES } from "@/lib/radar/site-utils";

/** The beams have to cross at this many degrees at least, and this many short of 180. */
export const MIN_CROSSING_DEG = 30;
/** The farther radar has to be this near for rising and sinking air. */
export const FULL_KM = 120;
/** And this near for the wind across the ground. */
export const COARSE_KM = 150;
/** A radar without a volume within so many minutes of the echo on screen has stopped sending: a storm changes too much in more. */
export const SILENT_MIN = 10;
/** The two volumes may start this many minutes apart: a made-up storm with 8 between them, and a motion that's a bit off, came out as a clear picture of a storm that isn't there. */
export const APART_MIN = 6;

/**
 * The scan patterns for snow and clear air, with slow pulses. Winds over some
 * 12 m/s fold there, and with so many folds one after another a whole area can
 * come out wrong: 114° at 10 m/s where it was 186° at 29.
 */
const SLOW_PATTERNS: readonly (number | null)[] = [31, 34];
export const isSlowPattern = (vcp: number | null) => SLOW_PATTERNS.includes(vcp);

export interface WindRadar extends LatLon {
  icao: string;
  /** From the storm. */
  km: number;
}

export interface WindPair {
  /** The nearer radar first. */
  radars: [WindRadar, WindRadar];
  /** Between the two beams at the storm, 0 to 180. */
  crossingDeg: number;
  /** Too far for rising and sinking air: only the wind across the ground and its rotation. */
  coarse: boolean;
}

/** Why there's no wind from two radars here. */
export type NoWind =
  /** Fewer than two radars within COARSE_KM: the two nearest. */
  | { why: "far"; radars: [WindRadar, WindRadar] }
  /** Two are near enough, but look along the same line. */
  | { why: "opposite" | "same-side"; radars: [WindRadar, WindRadar] }
  /** One of them has nothing from around that time: the nearest it has is from `last`, epoch ms (null: nothing at all lately). */
  | { why: "silent"; radars: [WindRadar, WindRadar]; icao: string; last: number | null }
  /** This one scans slowly, for snow and clear air. */
  | { why: "slow"; radars: [WindRadar, WindRadar]; icao: string }
  /** Not enough echo there that both radars see. */
  | { why: "little-echo"; radars: [WindRadar, WindRadar] }
  /** The storm's motion isn't known: the two radars look at different minutes, so it's needed to put them together. */
  | { why: "no-motion"; radars: [WindRadar, WindRadar] };

/** Degrees between the directions from `p` to two places, 0 to 180. */
export const crossingDeg = (p: LatLon, a: LatLon, b: LatLon) => Math.abs(((bearingDeg(p, a) - bearingDeg(p, b) + 540) % 360) - 180);

/** How big the mistakes get: beams that cross flatly and a far radar both make them grow. */
const mistakes = (pair: WindPair) => pair.radars[1].km / Math.sin((pair.crossingDeg * Math.PI) / 180);

const nearTo = (p: LatLon, sites: readonly (LatLon & { icao: string })[]): WindRadar[] =>
  sites.map((s) => ({ icao: s.icao, lat: s.lat, lon: s.lon, km: haversineKm(p, s) })).sort((a, b) => a.km - b.km);

/** The pairs of radars that can measure a storm at `p`, the best first; or why there's none. */
export function windPairs(p: LatLon, sites: readonly (LatLon & { icao: string })[] = RADAR_SITES): WindPair[] | NoWind {
  const near = nearTo(p, sites);
  const within = near.filter((s) => s.km <= COARSE_KM);
  if (within.length < 2) return { why: "far", radars: [near[0]!, near[1]!] };
  const all = within.flatMap((a, i) => within.slice(i + 1).map((b): WindPair => ({ radars: [a, b], crossingDeg: crossingDeg(p, a, b), coarse: b.km > FULL_KM })));
  const good = all.filter((x) => x.crossingDeg >= MIN_CROSSING_DEG && x.crossingDeg <= 180 - MIN_CROSSING_DEG);
  if (!good.length) return { why: all[0]!.crossingDeg > 90 ? "opposite" : "same-side", radars: all[0]!.radars };
  return good.sort((a, b) => Number(a.coarse) - Number(b.coarse) || mistakes(a) - mistakes(b));
}

/**
 * The best pair whose radars both have a volume near enough in time, to the
 * echo and to each other; or why there's none. `at` is when the echo on screen was scanned, and `nearest`
 * when a radar's volume nearest to that was, or null when it has none lately
 * (epoch ms). A radar that's `slow` then can't be one of the two.
 */
export function choosePair(pairs: readonly WindPair[], at: number, nearest: (icao: string) => number | null, slow: (icao: string) => boolean = () => false): WindPair | NoWind {
  const minutes = (r: WindRadar) => Math.abs((nearest(r.icao) ?? Infinity) - at) / 60_000;
  const together = ([a, b]: WindPair["radars"]) => Math.abs(nearest(a.icao)! - nearest(b.icao)!) <= APART_MIN * 60_000;
  const ready = pairs.filter((p) => p.radars.every((r) => minutes(r) <= SILENT_MIN) && together(p.radars));
  const fast = ready.find((p) => !p.radars.some((r) => slow(r.icao)));
  if (fast) return fast;
  if (ready.length) return { why: "slow", radars: ready[0]!.radars, icao: ready[0]!.radars.find((r) => slow(r.icao))!.icao };
  const { radars } = pairs[0]!;
  const silent = minutes(radars[0]) > minutes(radars[1]) ? radars[0] : radars[1];
  return { why: "silent", radars, icao: silent.icao, last: nearest(silent.icao) };
}

export const isPair = (x: WindPair | NoWind): x is WindPair => !("why" in x);
