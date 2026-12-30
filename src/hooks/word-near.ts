import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { Forecast } from "@/lib/api/forecast-shape";
import { heatNear, levelNear, withHeat } from "@/lib/aviation/heat";
import { FREEZES_C } from "@/lib/aviation/now";
import { DRY_KM, dryNear, goodFor, isPast, nearer, nowWord, reportedNear, stationNear, stationWord, skyNear, stationIce, withAirport, withReported, withSkyNear } from "@/lib/aviation/word";
import { warnedByCanada } from "@/lib/canada";
import { danger, isIce } from "@/lib/day-chance";
import { fetchStation } from "@/lib/canada-station";
import { withIceThere } from "@/lib/ice-there";
import { haversineKm, type LatLon } from "@/lib/geo";
import { airportsNow } from "./use-airports-now";

export { stationIce, stationNear };

/** What falls at the nearest Canadian station (lib/canada-station), for Daily and Radar. */
export const canadaStation = (place: LatLon) =>
  queryOptions({ queryKey: ["aviation", "canada", place.lat, place.lon], queryFn: ({ signal }) => fetchStation(place, signal), retry: false, staleTime: 9 * 60_000 });

/** What is reported near a place now: the word where the forecast has something falling, and what to tell of where it hasn't. In Canada its stations' as well. */
export async function wordNear(qc: QueryClient, place: LatLon, { source, timezone, elevation, current: { temp } }: Forecast) {
  const [all, station] = await Promise.all([
    qc.fetchQuery(airportsNow(place)).then((r) => r.airports, () => undefined),
    timezone && warnedByCanada(place, timezone) ? qc.fetchQuery(canadaStation(place)).catch(() => undefined) : undefined,
  ]);
  if (!all && station === undefined) throw new Error("Nobody answered");
  const now = Date.now();
  // A Canadian station tells its own country's weather: an airport further off, across the border, doesn't overrule it.
  const theirKm = station && now - station.at <= goodFor(station.code) ? station.km : Infinity;
  // Nor does its air the word of Environment Canada's own forecast, which is a station's.
  const closer = source === "eccc" ? 0 : theirKm;
  const here = { ...place, elevM: elevation };
  const airports = all?.map((a) => (haversineKm(place, a) > closer ? { ...a, tempC: undefined } : a));
  const ice = isIce(station?.code ?? 0);
  // Its freezing rain is told of whatever the heat here, with its place.
  const heard = stationNear(station, now, ice ? null : temp);
  const fits = stationNear(station, now, temp);
  const reported = nearer(reportedNear(airports, here, now, temp), heard, now);
  const [ours, theirs] = [nowWord(airports, here, now, temp), ice && !fits ? null : stationWord(station, temp)];
  // A dry airport across the border says nothing against a station as near that reports something, also snow that counts by its own air.
  const dry = station && station.km <= DRY_KM && (heard || (theirs?.snow && theirKm < Infinity)) ? null : dryNear(airports, here, now);
  // The more dangerous word first (thunder, freezing rain), then the nearer one.
  const grave = fits && theirKm < Infinity && danger(theirs?.code ?? null);
  const first = !ours || (theirs && !danger(ours.code) && (grave || (ours.km ?? 0) > theirKm)) ? theirs : ours;
  const word = !ours || !theirs || !station ? first : isPast(station, ours, now) ? ours : isPast(ours, { ...station, ...(!((station.tempC ?? -9) > FREEZES_C && temp != null && temp > FREEZES_C) && { freezes: true as const }) }, now) ? theirs : first;
  // Freezing rain that isn't the place's own, too far off or too warm for it here, is told of with its place, also beside rain.
  const far = heard && ice ? { ...heard, named: heard.until } : null;
  const beside = (f: Forecast, at: number) => (far && at <= far.until && f.current.falls && !f.current.reported && !isIce(f.current.code ?? 0) ? { ...f, current: { ...f.current, reported: far } } : f);
  const sky = skyNear(airports, here, now);
  const heat = heatNear(all, here, now);
  const level = source === "nws" ? levelNear(all, here, now) : null;
  // How long that's good, for who isn't there to ask again (the widget).
  const until = Math.min(word?.code != null ? word.at + goodFor(word.code) : Infinity, heat ? heat.airport.at + 4_500_000 : Infinity, level ? level.airport.at + 4_500_000 : Infinity);
  // The words go by the forecast's own heat, as they were counted: the airport's comes last, after the radar's word too, and is held to them all.
  return { until, onto: (f: Forecast, at: number, radar = (named: Forecast) => named) => withHeat(radar(withIceThere(withSkyNear(beside(withReported(withAirport(f, at, word), f, at, reported, dry), at), at, sky))), at, heat, level) };
}
