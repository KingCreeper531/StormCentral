import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { Forecast } from "@/lib/api/forecast-shape";
import { dryNear, nearer, nowWord, reportedNear, stationNear, stationWord, withReported } from "@/lib/aviation/word";
import { warnedByCanada } from "@/lib/canada";
import { fetchStation } from "@/lib/canada-station";
import type { LatLon } from "@/lib/geo";
import { airportsNow } from "./use-airports-now";

export { stationNear };

/** What falls at the nearest Canadian station (lib/canada-station), for Daily and Radar. */
export const canadaStation = (place: LatLon) =>
  queryOptions({ queryKey: ["aviation", "canada", place.lat, place.lon], queryFn: ({ signal }) => fetchStation(place, signal), retry: false, staleTime: 9 * 60_000 });

/** What is reported near a place now: the word where the forecast has something falling, and what to tell of where it hasn't. In Canada its stations' as well. */
export async function wordNear(qc: QueryClient, place: LatLon, zone: string | undefined, temp: number | null) {
  const [airports, station] = await Promise.all([
    qc.fetchQuery(airportsNow(place)).then((r) => r.airports, () => undefined),
    zone && warnedByCanada(place, zone) ? qc.fetchQuery(canadaStation(place)).catch(() => undefined) : undefined,
  ]);
  if (!airports && station === undefined) throw new Error("Nobody answered");
  const now = Date.now();
  const dry = dryNear(airports, place, now);
  const reported = nearer(reportedNear(airports, place, now, temp), stationNear(station, now, temp));
  return { word: nowWord(airports, place, now, temp) ?? stationWord(station), onto: (named: Forecast, f: Forecast, at: number) => withReported(named, f, at, reported, dry) };
}
