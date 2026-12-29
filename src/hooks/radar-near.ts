import type { QueryClient } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { Forecast } from "@/lib/api/forecast-shape";
import type { ScansResponse } from "@/lib/api/types";
import type { NoaaTimesResponse } from "@/lib/feeds/radar";
import { reportsNear, type AirportNow } from "@/lib/aviation/now";
import { graveHour, standsAlone, type Reported } from "@/lib/aviation/word";
import { warnedByCanada } from "@/lib/canada";
import { isIce, isSnow, isStorm, someChance } from "@/lib/day-chance";
import { noaaTimesPath } from "@/lib/early";
import { trueNow } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import { areaAt, farFromRadar } from "@/lib/radar/areas";
import { iemSiteId } from "@/lib/radar/frames";
import { noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";
import { nowcastSupported, runReading } from "@/lib/radar/nowcast-client";
import { OFFLINE_OLD_MIN, OLD_MIN } from "@/lib/radar/nowcast-view";
import type { Reading } from "@/lib/radar/reading";
import { fallsHere, SILENT_MIN } from "@/lib/radar/reading-words";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";
import { nearestSites } from "@/lib/radar/site-utils";
import { measuredNow } from "@/lib/weather/day-view";
import { amountNow, fallsNow } from "@/lib/weather/now-word";
import { WET_MM } from "@/lib/weather/rain-outlook";
import { isSky } from "@/lib/weather/sky";
import { describeCode } from "@/lib/weather/wmo";
import { airportsNow } from "./use-airports-now";

/** The list of pictures reaches back this far, as Radar's own reading asks for it. */
const BACK_MIN = 40;
/** Where the middle of the lowest beam is at most so high over the place, in km, rain without an echo is rare. */
const LOW_KM = 2;

/** How far the middle of the lowest beam (half a degree) has climbed above its radar `km` away, over an earth that is a third larger for the air's bending it. */
const climb = (km: number) => km * Math.sin((0.5 * Math.PI) / 180) + km ** 2 / (2 * (4 / 3) * 6371);
/** The radar whose lowest beam passes lowest over a place, and how high (km), by its height and the place's (m). */
export function lowestBeam(place: LatLon, elevM: number): { icao: string; km: number } | null {
  const over = nearestSites(place, 5).map(({ icao, distanceKm }) => ({ icao, km: climb(distanceKm) + ((SITES_WITH_HEIGHT.find(([id]) => id === icao)?.[5] ?? 0) - elevM) / 1000 }));
  return over.sort((a, b) => a.km - b.km)[0] ?? null;
}

/** Whether the picture can change the page's word, for who has no map on it: something falls by the forecast or at an airport nearby, or may within the hour. */
function worthAsking(f: Forecast, airports: readonly AirportNow[] | undefined, place: LatLon, now: number): boolean {
  if (fallsNow(f, now) || reportsNear(airports, { ...place, elevM: f.elevation }, now).falling.length) return true;
  const soon = (s: number, long: number) => s * 1000 > now - 3_600_000 && s * 1000 - long < now + 3_600_000;
  return !!f.minutely15?.time.some((s, i) => soon(s, 900_000) && (f.minutely15!.precip[i] ?? 0) >= WET_MM) || f.hourly.time.some((s, i) => soon(s, 3_600_000) && (f.hourly.precipProb[i] ?? 0) >= someChance(f));
}

/** The radar's word for a place, for `useNowWord`: put onto the forecast after the airports' (hooks/word-near). */
export interface RadarNear {
  onto: (named: Forecast, f: Forecast, now: number) => Forecast;
}
const NOTHING: RadarNear = { onto: (named) => named };

/**
 * What the radar shows over a place, for Daily's word for now: the picture and the rules of Radar's sentence
 * (lib/radar/reading-words), so the two pages say one thing. In the lower 48 only, where it was counted. `map`: the page
 * has a radar map, which loads its pictures anyway.
 */
export async function radarNear(qc: QueryClient, place: LatLon, f: Forecast, map: boolean): Promise<RadarNear> {
  if (areaAt(place) !== "conus" || warnedByCanada(place, f.timezone) || !nowcastSupported()) return NOTHING;
  const airports = await qc.fetchQuery(airportsNow(place)).then((r) => r.airports, () => undefined);
  if (!map && !worthAsking(f, airports, place, trueNow())) return NOTHING;
  const layer = noaaLayerFor(null, "N0Q", "conus")!;
  const [list, usable] = await Promise.all([
    qc.fetchQuery({ queryKey: ["noaa-times", layer.workspace, layer.layer, BACK_MIN], queryFn: ({ signal }) => getJson<NoaaTimesResponse>(noaaTimesPath(layer, BACK_MIN), { signal }), staleTime: 30_000 }),
    noaaTilesUsable(),
  ]);
  const newest = usable ? noaaFrames(layer, list.times, 10, BACK_MIN * 60_000).at(-1) : undefined;
  if (!newest?.tileUrl) throw new Error("No picture");
  const reading = await runReading({ ...place, newer: { template: newest.tileUrl, tileSize: newest.tileSize ?? 256, minzoom: newest.minzoom ?? 0, maxzoom: newest.maxzoom } });
  if (!reading) throw new Error("No picture");
  // Only for rain that it would talk away is it asked whether the radar is on.
  const beam = reading.clear && fallsNow(f, trueNow()) ? lowestBeam(place, f.elevation) : null;
  const sees = beam && beam.km <= LOW_KM ? await sends(qc, beam.icao) : false;
  return { onto: (named, own, now) => withRadar(named, own, now, { reading, at: newest.time, sees, airports, place }) };
}

/** Whether a radar has sent a picture lately: without it, its rain is missing from the map. */
const sends = (qc: QueryClient, icao: string) => {
  const site = iemSiteId(icao);
  return qc
    .fetchQuery({ queryKey: ["scans", site, "N0B", 60, null], queryFn: ({ signal }) => getJson<ScansResponse>(`/api/radar/scans?site=${site}&product=N0B&minutes=60`, { signal }), staleTime: 30_000 })
    .then((r) => trueNow() - Date.parse(r.scans.at(-1) ?? "") <= SILENT_MIN * 60_000, () => false);
};

/**
 * `named`: the forecast with its word and the airports', `f` without. Where nothing falls by the forecast, what the radar
 * has over the place; where only rain does and a radar that would see it has nothing, "Rain possible now": then it was
 * dry at 87 of 100 (84 to 90; with snow at 38, so that is never talked away, nor are thunder and freezing rain).
 */
export function withRadar(named: Forecast, f: Forecast, now: number, { reading, at, sees, airports, place }: { reading: Reading; at: number; sees: boolean; airports: readonly AirportNow[] | undefined; place: LatLon }): Forecast {
  const until = at + (typeof navigator !== "undefined" && navigator.onLine === false ? OFFLINE_OLD_MIN : OLD_MIN) * 60_000;
  const { code, falls, reported } = named.current;
  const { temp } = f.current;
  // Environment Canada's forecast has a station's word.
  if (now > until || f.source === "eccc" || reported?.grave || isStorm(code) || isIce(code ?? 0) || !measuredNow(f.current.time, now)) return named;
  const near = reportsNear(airports, { ...place, elevM: f.elevation }, now);
  const said = (what: number, o: Pick<Reported, "say"> & Partial<Reported>): Reported => ({ what: describeCode(what).label, at, until, named: until, town: null, km: 0, ...o });
  if (falls) {
    const rain = code != null && describeCode(code).scene === "rain";
    if (!reading.clear || !sees || !rain || temp == null || temp <= 2 || near.falling.length) return named;
    return { ...named, current: { ...named.current, code: 3, falls: false, reported: said(code, { instead: code, say: ({ t }) => t("Rain possible now. Radar shows none here.") }) } };
  }
  const mm = amountNow(f, now);
  if (mm == null || mm >= WET_MM || reported?.instead != null) return named;
  const hour = f.hourly.time.findIndex((s) => s * 1000 > now);
  const ofHour = f.hourly.code[hour] ?? null;
  const here = fallsHere(reading, { snowy: isSnow(ofHour ?? 0), temp, code: f.current.code, elevM: f.elevation, airports: near, far: farFromRadar(place) });
  if (!here) return named;
  const words: Pick<Reported, "say" | "alone" | "likely"> = {
    say: ({ t }) => here.text(t),
    ...standsAlone((now) => (now > until ? null : (graveHour(ofHour) ?? { what: describeCode(here.code).label, code: here.code, sure: here.sure === "here" ? "" : "Probably" }))),
  };
  const icon = (to: number) => ({ ...named.hourly, code: named.hourly.code.map((c, i) => (i === hour && isSky(c) ? to : c)) });
  // Thunder or freezing rain that the forecast has for this very hour stays in the sentence, the icon and the word: this one only stands before it.
  if (graveHour(ofHour)) return { ...named, current: { ...named.current, reported: said(here.code, { near: true, ...words }) } };
  if (here.sure === "probably") return { ...named, hourly: icon(3), current: { ...named.current, code: Math.max(2, code ?? 2), reported: said(here.code, { near: true, ...words }) } };
  // By the forecast it's dry from now on: when it ends nobody knows (`instead`).
  return { ...named, hourly: icon(here.code), current: { ...named.current, code: here.code, falls: true, reported: said(here.code, { near: true, instead: here.code, say: words.say }) } };
}
