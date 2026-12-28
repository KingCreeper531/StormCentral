/**
 * What airports beside the way report right now, for the part somebody reaches soon: the forecast misses more than a
 * third of icy stretches, and freezing rain that falls at this moment is no forecast. Only what's bad for driving, and
 * only what is reported: that no airport has any says nothing (most roads have none beside them).
 */
import { AHEAD_MS, type AirportNow, atItsHeight, fallingIn, HEARD_KM, isIce, isThunder } from "../aviation/now";
import { haversineKm } from "../geo";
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
/** The way is looked at this often: its own points can be 9 km apart on a freeway, and an airport between two would be missed. */
const EVERY_KM = 2;
const ORDER: readonly ReportedKind[] = ["ice", "thunder", "snow"];

function* pointsOf(way: readonly DrivePoint[]): Generator<DrivePoint> {
  let next = -Infinity;
  for (const [i, b] of way.entries()) {
    const a = way[i - 1] ?? b;
    for (let km = Math.max(next, a[3]); km < b[3]; km = next) {
      const part = (km - a[3]) / (b[3] - a[3]);
      yield [0, 1, 2, 3].map((k) => a[k]! + (b[k]! - a[k]!) * part) as unknown as DrivePoint;
      next = km + EVERY_KM;
    }
  }
  if (way.length) yield way.at(-1)!;
}

/** All that's bad for driving in a report ("-RA SN" has snow, though rain stands first). */
function badIn(falls: string): ReportedKind[] {
  const groups = falls.split(" ").flatMap((token) => fallingIn(token) ?? []);
  const ice = groups.some(isIce);
  return [
    ...(ice ? (["ice"] as const) : []),
    ...(groups.some(isThunder) ? (["thunder"] as const) : []),
    // Light snow falls half the winter somewhere, and only 1 report in 20 of it means bad snow on the road.
    ...(!ice && groups.some((g) => g.phenomena.includes("SN") && g.intensity !== "light") ? (["snow"] as const) : []),
  ];
}

export function reportedAlong(way: readonly DrivePoint[], zoneAt: (km: number) => string, leave: number, now: number, airports: readonly AirportNow[]): Reported[] {
  const bad = airports.flatMap((airport) => {
    const kinds = airport.at - now > AHEAD_MS ? [] : badIn(airport.falls);
    return kinds.length ? [{ airport, kinds }] : [];
  });
  if (!bad.length) return [];
  const found = new Map<string, Reported>();
  for (const [lat, lon, seconds, km] of pointsOf(way)) {
    const there = leave + seconds * 1000;
    if (there > now + LONGEST_MS) break;
    const high = FURTHEST_KM / 111;
    const wide = high / Math.cos((lat * Math.PI) / 180);
    const near = (a: AirportNow) => Math.abs(a.lat - lat) < high && Math.abs(a.lon - lon) < wide;
    const some = bad.filter((b) => near(b.airport));
    if (!some.length) continue;
    // Nobody tells us how high the road is here. The airport nearest to it stands for that: by the lowest one around, as in
    // Radar, the snow on Vail Pass would be gone for a dry valley beyond.
    const beside = airports.filter((a) => a.elevM != null && near(a)).map((a) => ({ a, km: haversineKm({ lat, lon }, a) }));
    const ground = beside.reduce<(typeof beside)[number] | null>((least, x) => (least && least.km <= x.km ? least : x), null)?.a.elevM;
    // To `atItsHeight` 0 is a height nobody knows: at the sea it's a metre.
    const level = new Set(atItsHeight(some.map((b) => b.airport), ground === 0 ? 1 : ground));
    for (const { airport, kinds } of some) {
      const away = haversineKm({ lat, lon }, airport);
      for (const kind of kinds) {
        if (away > GOOD[kind].km || there - airport.at > GOOD[kind].ms || (kind !== "thunder" && !level.has(airport))) continue;
        const key = `${kind}|${airport.id}`;
        const had = found.get(key);
        if (had && had.away <= away) continue;
        found.set(key, { kind, town: airport.town ?? (airport.station || null), at: airport.at, zone: zoneAt(km), km, away });
      }
    }
  }
  return [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.km - b.km);
}
