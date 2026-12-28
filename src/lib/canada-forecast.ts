/**
 * Environment Canada's forecast for the nearest of its cities: what the app shows in Canada when Open-Meteo doesn't
 * answer. The browser asks for it directly (the service allows it), so it costs our server nothing. Loaded only then.
 */
import { getJson, HttpError } from "./api/http";
import type { Forecast } from "./api/forecast-shape";
import { CANADA_CITIES } from "./canada-cities-data";
import { withDayChances } from "./day-chance";
import { parseCity, type CityPage } from "./canada-city";
import { warnedByCanada } from "./canada";
import { trueNow } from "./feeds/true-time";
import { haversineKm, type LatLon } from "./geo";

/** A city's weather farther away than this isn't the place's. */
export const CITY_KM = 50;

export interface City extends LatLon {
  id: string;
  timezone: string;
  km: number;
}

/** The nearest city it has a forecast for, within `CITY_KM`. */
export function nearestCity(at: LatLon): City | null {
  let best: City | null = null;
  for (const [timezone, cities] of Object.entries(CANADA_CITIES))
    for (const city of cities.split(",")) {
      const [id, lat, lon] = city.split(" ") as [string, string, string];
      const there = { lat: Number(lat), lon: Number(lon) };
      const km = haversineKm(at, there);
      if (km <= (best?.km ?? CITY_KM)) best = { id, ...there, timezone, km };
    }
  return best;
}

export async function fetchCanadaForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Forecast> {
  const city = warnedByCanada({ lat, lon }, null) ? nearestCity({ lat, lon }) : null;
  if (!city) throw new HttpError("No Canadian forecast near this location", 404);
  const page = await getJson<CityPage>(`https://api.weather.gc.ca/collections/citypageweather-realtime/items/${city.id}?f=json`, { signal, timeoutMs: 15_000 });
  const f = parseCity(page, { lat, lon, timezone: city.timezone, km: city.km }, trueNow());
  if (!f) throw new HttpError("The Canadian forecast is out of date", 502);
  return withDayChances(f);
}
