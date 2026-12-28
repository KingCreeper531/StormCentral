/**
 * What airports beside the way report right now, for the part somebody reaches soon: the forecast misses more than a
 * third of icy stretches, and freezing rain that falls at this moment is no forecast. Only what's bad for driving, and
 * only what is reported: that no airport has any says nothing (most roads have none beside them).
 */
import { type AirportNow, HEARD_KM, isIce, isThunder, isWetThere, reportsNear } from "../aviation/now";
import type { DrivePoint } from "./alerts-along";

export type ReportedKind = "ice" | "thunder" | "snow";
export interface Reported {
  kind: ReportedKind;
  /** The airport's town, or where its station stands; null when it isn't known. */
  town: string | null;
  /** When it was reported, epoch ms. */
  at: number;
  zone: string;
  /** Where on the way the airport is nearest (km from the start), and how far beside it. */
  km: number;
  away: number;
}

/**
 * How far from the airport, and how long after its report, at least one in three is right about the road. Counted on 80
 * days of ten winters (scripts/drive-airports/README.md); thunder's are where it's heard and the hour it may take to pass.
 */
const GOOD: Record<ReportedKind, { km: number; ms: number }> = {
  ice: { km: 40, ms: 90 * 60_000 },
  thunder: { km: HEARD_KM, ms: 60 * 60_000 },
  snow: { km: 10, ms: 40 * 60_000 },
};
const LONGEST_MS = Math.max(...Object.values(GOOD).map((g) => g.ms));
const FURTHEST_KM = Math.max(...Object.values(GOOD).map((g) => g.km));
/** The way is looked at this often. */
const EVERY_KM = 3;
const ORDER: readonly ReportedKind[] = ["ice", "thunder", "snow"];

export function reportedAlong(way: readonly DrivePoint[], zoneAt: (km: number) => string, leave: number, now: number, airports: readonly AirportNow[]): Reported[] {
  const found = new Map<string, Reported>();
  let last = -Infinity;
  for (const [lat, lon, seconds, km] of way) {
    const there = leave + seconds * 1000;
    if (there > now + LONGEST_MS) break;
    if (km - last < EVERY_KM && km !== way.at(-1)![3]) continue;
    last = km;
    const high = FURTHEST_KM / 111;
    const wide = high / Math.cos((lat * Math.PI) / 180);
    const box = airports.filter((a) => Math.abs(a.lat - lat) < high && Math.abs(a.lon - lon) < wide);
    const { falling, ice } = reportsNear(box, { lat, lon }, now);
    for (const r of new Set([...(ice ? [ice] : []), ...falling])) {
      const falls = r.falls!;
      const kinds: ReportedKind[] = [
        ...(isIce(falls) ? (["ice"] as const) : []),
        ...(isThunder(falls) ? (["thunder"] as const) : []),
        // Light snow falls half the winter somewhere, and only 1 report in 20 of it means bad snow on the road.
        ...(!isIce(falls) && isWetThere(falls) && falls.phenomena.includes("SN") && falls.intensity !== "light" ? (["snow"] as const) : []),
      ];
      for (const kind of kinds) {
        if (r.km > GOOD[kind].km || there - r.airport.at > GOOD[kind].ms) continue;
        const key = `${kind}|${r.airport.id}`;
        const had = found.get(key);
        if (had && had.away <= r.km) continue;
        found.set(key, { kind, town: r.airport.town ?? (r.airport.station || null), at: r.airport.at, zone: zoneAt(km), km, away: r.km });
      }
    }
  }
  return [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.km - b.km);
}
