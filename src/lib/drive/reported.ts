/**
 * What airports beside the way report right now, for the part somebody reaches within the hour: the forecast misses more
 * than a third of icy stretches, and freezing rain that falls at this moment is no forecast. Only what's bad for driving,
 * and only what is reported: that no airport has any says nothing (most roads have none beside them).
 */
import { type AirportNow, HEARD_KM, isIce, isThunder, isWetThere, reportsNear } from "../aviation/now";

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

/** A report is good for so long: whoever gets there later has only the forecast. */
const WITHIN_MS = 60 * 60_000;
/** Two places on the way ten minutes apart are up to 20 km from each other: an airport between them is found by one. */
const BESIDE_KM = 25;
const ORDER: readonly ReportedKind[] = ["ice", "thunder", "snow"];

export function reportedAlong(places: readonly { lat: number; lon: number; seconds: number; km: number; zone: string }[], leave: number, now: number, airports: readonly AirportNow[]): Reported[] {
  const found = new Map<string, Reported>();
  for (const p of places) {
    if (leave + p.seconds * 1000 > now + WITHIN_MS) break;
    const box = airports.filter((a) => Math.abs(a.lat - p.lat) < 0.4 && Math.abs(a.lon - p.lon) < 0.7);
    const { falling, ice } = reportsNear(box, p, now);
    for (const r of new Set([...(ice ? [ice] : []), ...falling])) {
      const falls = r.falls!;
      const kinds: ReportedKind[] = [
        ...(isIce(falls) && r.km <= BESIDE_KM ? (["ice"] as const) : []),
        ...(isThunder(falls) && r.km <= HEARD_KM ? (["thunder"] as const) : []),
        // Light snow falls half the winter somewhere; a road under it is what the forecast's "some snow" is for.
        ...(!isIce(falls) && isWetThere(falls) && falls.phenomena.includes("SN") && falls.intensity !== "light" && r.km <= BESIDE_KM ? (["snow"] as const) : []),
      ];
      for (const kind of kinds) {
        const key = `${kind}|${r.airport.id}`;
        const had = found.get(key);
        if (had && had.away <= r.km) continue;
        found.set(key, { kind, town: r.airport.town ?? (r.airport.station || null), at: r.airport.at, zone: p.zone, km: p.km, away: r.km });
      }
    }
  }
  return [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.km - b.km);
}
