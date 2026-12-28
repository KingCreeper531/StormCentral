import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { Forecast } from "@/lib/api/forecast-shape";
import { DRY_KM, dryNear, nearer, nowWord, reportedNear, stationNear, stationWord, skyNear, withAirport, withReported, withSkyNear } from "@/lib/aviation/word";
import { warnedByCanada } from "@/lib/canada";
import { fetchStation } from "@/lib/canada-station";
import type { LatLon } from "@/lib/geo";
import { airportsNow } from "./use-airports-now";

export { stationNear };

/** What falls at the nearest Canadian station (lib/canada-station), for Daily and Radar. */
export const canadaStation = (place: LatLon) =>
  queryOptions({ queryKey: ["aviation", "canada", place.lat, place.lon], queryFn: ({ signal }) => fetchStation(place, signal), retry: false, staleTime: 9 * 60_000 });

/** What is reported near a place now: the word where the forecast has something falling, and what to tell of where it hasn't. In Canada its stations' as well. */
export async function wordNear(qc: QueryClient, place: LatLon, { timezone, elevation, current: { temp } }: Forecast) {
  const [airports, station] = await Promise.all([
    qc.fetchQuery(airportsNow(place)).then((r) => r.airports, () => undefined),
    timezone && warnedByCanada(place, timezone) ? qc.fetchQuery(canadaStation(place)).catch(() => undefined) : undefined,
  ]);
  if (!airports && station === undefined) throw new Error("Nobody answered");
  const now = Date.now();
  const here = { ...place, elevM: elevation };
  const heard = stationNear(station, now, temp);
  const reported = nearer(reportedNear(airports, here, now, temp), heard, now);
  // A dry airport across the border says nothing against a station as near that reports something.
  const dry = heard && heard.km <= DRY_KM ? null : dryNear(airports, here, now);
  const word = nowWord(airports, here, now, temp) ?? stationWord(station);
  const sky = skyNear(airports, here, now);
  return { onto: (f: Forecast, at: number) => withSkyNear(withReported(withAirport(f, at, word), f, at, reported, dry), at, sky) };
}
