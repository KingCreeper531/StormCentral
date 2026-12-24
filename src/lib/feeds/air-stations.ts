import { HttpError } from "../api/http";
import { haversineKm, type LatLon } from "../geo";
import { IS_STATIC_BUNDLE } from "../platform";
import { NEAR_KM, POLLUTANTS, type AirStation, type AirStationsResponse } from "../science/measured-air";
import { newestOf, parseAirStations, type Station } from "./air-stations-parse";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamIfNew } from "./upstream";

/**
 * The air quality index the EPA works out for each station that measures the air, in the US, Canada and Mexico and at
 * some US embassies: AirNow's hourly files (public, 1 MB each; docs/HourlyAQObsFactSheet.pdf in the same place). An
 * hour's file comes about 40 minutes after the hour is over, and all of the last days' are written anew once an hour, as
 * more stations report. So the last three are kept, each asked for again only if it has changed.
 */
const FILES = "https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow";
const HOUR = 3_600_000;
const HOURS = 3;
/** So long after its hour a file may be there. Asked for sooner it never is. */
const SOONEST_MS = 25 * 60_000;

function fileOf(from: number): string {
  const [day, hour] = [new Date(from).toISOString().slice(0, 10).replaceAll("-", ""), new Date(from).toISOString().slice(11, 13)];
  return `${FILES}/${day.slice(0, 4)}/${day}/HourlyAQObs_${day}${hour}.dat`;
}

const kept = new Map<number, { etag: string | null; stations: Station[] }>();

async function load(): Promise<Station[]> {
  const now = trueNow();
  const last = Math.floor(now / HOUR) * HOUR - HOUR;
  const wanted = Array.from({ length: HOURS }, (_, k) => last - k * HOUR).filter((from) => now - (from + HOUR) >= SOONEST_MS);
  for (const from of kept.keys()) if (from <= last - HOURS * HOUR || from > last) kept.delete(from);
  const failed: unknown[] = [];
  // One after the other: each is a megabyte while it's read.
  for (const from of wanted) {
    try {
      const got = await upstreamIfNew(fileOf(from), kept.get(from)?.etag, { timeoutMs: 20_000 });
      if (got) kept.set(from, { etag: got.etag, stations: parseAirStations(got.text) });
    } catch (err) {
      // The newest hour's isn't there yet: that's no failure.
      if (!(err instanceof HttpError && (err.status === 404 || err.status === 403))) failed.push(err);
    }
  }
  if (!kept.size) throw failed[0] ?? new HttpError("AirNow has no file for the last hours", 502);
  return newestOf([...kept].sort(([a], [b]) => a - b).map(([, h]) => h.stations));
}

const MOST = 8;
/** The stations around a place: of every pollutant the nearest that has it, then the next nearest with fine particles, then the rest. */
export function stationsNear(all: readonly Station[], at: LatLon): AirStation[] {
  const near = all.flatMap((s) => {
    // Cheap first: a degree of latitude is 111 km.
    if (Math.abs(s.lat - at.lat) > 0.37) return [];
    const km = haversineKm(at, s);
    return km <= NEAR_KM ? [{ ...s, km: Math.round(km * 10) / 10 }] : [];
  });
  near.sort((a, b) => a.km - b.km);
  const first = new Set(POLLUTANTS.flatMap((p) => near.filter((s) => s.values[p]).slice(0, p === "pm25" ? 4 : 1)));
  for (const s of near) if (first.size < MOST) first.add(s);
  return [...first].sort((a, b) => a.km - b.km);
}

/** `lat` & `lon`: the stations within 25 miles with their newest official index for each pollutant (EPA AirNow, preliminary). */
export const airStationsFeed: Feed<AirStationsResponse> = {
  path: "/api/air-stations",
  maxAge: 300,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    // Megabytes for a phone's own connection: there the page keeps to the model.
    if (IS_STATIC_BUNDLE) return { stations: null };
    // Each index says which hour it's for, and the page leaves out the old ones (science/measured-air.ts).
    return { stations: stationsNear(await cached("air-stations", 10 * 60_000, load, { staleMs: 2 * HOUR }), p) };
  },
};
