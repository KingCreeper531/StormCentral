/** What only a search, a layer or a panel asks Open-Meteo for. The forecast and the air are in ./open-meteo, which come with ../forecast-load. */
import { trueNow } from "../feeds/true-time";
import type { BBox, LatLon } from "../geo";
import { latFromMercatorY, mercatorY } from "../geo";
import { getJson, qs } from "./http";
import type { GridVariable, Place, RecentPrecip, ValueGrid } from "./open-meteo";
import { AIR_URL, FORECAST_URL, remap, type RawBlock } from "./open-meteo-basics";
import { ours } from "./place-names";

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

/** What picking a new place talks to besides our own server: its forecast. Not with URL, which Android's background runner lacks. */
export const PLACE_HOSTS = [FORECAST_URL].map((u) => u.split("/", 3).join("/"));

export function recentPrecipUrl(lat: number, lon: number) {
  return `${FORECAST_URL}?${qs({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    past_days: 31,
    forecast_days: 3,
    hourly: "precipitation",
    daily: ["precipitation_sum", "snowfall_sum"],
  })}`;
}

export function parseRecentPrecip(input: unknown, fetchedAt = trueNow()): RecentPrecip {
  const raw = input as { timezone: string; hourly?: RawBlock; daily?: RawBlock };
  const hTime = (raw.hourly?.time as number[]) ?? [];
  const dTime = (raw.daily?.time as number[]) ?? [];
  const h = remap(raw.hourly, { precipitation: "precip" } as const, hTime.length);
  const d = remap(raw.daily, { precipitation_sum: "precip", snowfall_sum: "snow" } as const, dTime.length);
  return { timezone: raw.timezone, fetchedAt, hourly: { time: hTime, precip: h.precip }, daily: { time: dTime, precip: d.precip, snow: d.snow } };
}

export async function fetchRecentPrecip(lat: number, lon: number, signal?: AbortSignal): Promise<RecentPrecip> {
  return parseRecentPrecip(await getJson(recentPrecipUrl(lat, lon), { signal }));
}

/**
 * Samples a model field on a grid evenly spaced in *Web-Mercator* space, so
 * the resulting image drapes onto the map without vertical distortion.
 * One multi-location request covers the whole grid.
 */
export async function fetchAirGrid(
  bbox: BBox,
  variable: GridVariable,
  cols = 12,
  rows = 9,
  signal?: AbortSignal,
): Promise<ValueGrid> {
  // Zoomed far out, the view runs past ±180° longitude and the Mercator limit:
  // the API rejects those points, and an overlay placed there breaks map rendering.
  bbox = {
    west: Math.max(-180, Math.min(180, bbox.west)),
    east: Math.max(-180, Math.min(180, bbox.east)),
    north: Math.max(-84, Math.min(84, bbox.north)),
    south: Math.max(-84, Math.min(84, bbox.south)),
  };
  if (bbox.east <= bbox.west || bbox.north <= bbox.south) bbox = { west: -180, east: 180, north: 84, south: -84 };
  const yN = mercatorY(bbox.north);
  const yS = mercatorY(bbox.south);
  const lats: number[] = [];
  const lons: number[] = [];
  for (let r = 0; r < rows; r++) {
    const lat = latFromMercatorY(yN + ((yS - yN) * (r + 0.5)) / rows);
    for (let c = 0; c < cols; c++) {
      lats.push(+lat.toFixed(3));
      lons.push(+(bbox.west + ((bbox.east - bbox.west) * (c + 0.5)) / cols).toFixed(3));
    }
  }
  const raw = await getJson<{ current?: Record<string, number | null> }[] | { current?: Record<string, number | null> }>(
    `${AIR_URL}?${qs({ latitude: lats, longitude: lons, current: variable, timezone: "GMT" })}`,
    { signal, timeoutMs: 20_000 },
  );
  const list = Array.isArray(raw) ? raw : [raw];
  const values = new Float32Array(cols * rows).fill(Number.NaN);
  list.forEach((r, i) => {
    const v = r.current?.[variable];
    if (typeof v === "number") values[i] = v;
  });
  return { bbox, cols, rows, values, variable };
}

/**
 * Places by name: from our own list (lib/place-search), those near `near` first. When that doesn't answer or knows
 * nothing by the name (a postcode abroad), Open-Meteo's search is asked, which only gets the words. It knows fewer
 * ("Moore OK" only with a comma), so while ours hasn't answered, nothing found there isn't "no such place": it fails.
 */
export async function searchPlaces(query: string, signal?: AbortSignal, near?: LatLon): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  let own: Place[] | null = null;
  let why: unknown;
  try {
    own = await (await ours()).ownPlaces(q, near, signal);
    if (own.length) return own;
  } catch (err) {
    signal?.throwIfAborted();
    why = err;
  }
  let theirs: Place[];
  try {
    theirs = await searchOpenMeteo(q, signal);
  } catch (err) {
    // Our own answer stands: there is no such place.
    if (own && !signal?.aborted) return own;
    throw err;
  }
  if (!theirs.length && !own) throw why;
  return theirs;
}

async function searchOpenMeteo(q: string, signal?: AbortSignal): Promise<Place[]> {
  const raw = await getJson<{
    results?: {
      id: number;
      name: string;
      admin1?: string;
      country?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
    }[];
  }>(`${GEOCODE_URL}?${qs({ name: q, count: 8, language: "en", format: "json" })}`, { signal });
  return (raw.results ?? []).map((r) => ({
    id: String(r.id),
    name: r.name,
    region: r.admin1 ?? "",
    country: r.country ?? "",
    countryCode: r.country_code ?? "",
    lat: r.latitude,
    lon: r.longitude,
  }));
}

/** The next 3 hours of 15-minute precipitation and the air temperature, for rain-soon alerts (small and quick). */
export async function fetchNowcast(lat: number, lon: number, signal?: AbortSignal): Promise<{ times: number[]; precip: (number | null)[]; tempC: number | null }> {
  const r = await getJson<{ minutely_15?: { time?: number[]; precipitation?: (number | null)[] }; current?: { temperature_2m?: number } }>(
    `${FORECAST_URL}?${qs({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), minutely_15: "precipitation", forecast_minutely_15: 13, past_minutely_15: 1, current: "temperature_2m", timeformat: "unixtime", timezone: "auto" })}`,
    { signal, timeoutMs: 10_000 },
  );
  return { times: r.minutely_15?.time ?? [], precip: r.minutely_15?.precipitation ?? [], tempC: typeof r.current?.temperature_2m === "number" ? r.current.temperature_2m : null };
}
