import { HttpError } from "./api/http-error";
import { cached } from "./feeds/cache";
import { crowded, upstreamJson } from "./feeds/upstream";

/** What the National Weather Service says about a place: the square of its forecast grid, its office and its zone. */
export interface NwsPoint {
  forecastGridData?: string;
  timeZone?: string;
  /** Three-letter id of the office that forecasts for it. */
  cwa?: string;
}

/**
 * Asked once for each place and kept for a week: squares and offices hardly ever change. The forecaster's notes and
 * the forecast that stands in for Open-Meteo both start here, so whoever comes second needn't wait for it. Two
 * decimals (about 1 km) are enough: a square is 2.5 km wide.
 */
export function nwsPoint(lat: number, lon: number): Promise<NwsPoint> {
  // The service redirects "35.20": coordinates go without trailing zeros.
  const at = `${Number(lat.toFixed(2))},${Number(lon.toFixed(2))}`;
  return cached(
    `nws-point:${at}`,
    7 * 86_400_000,
    async () => {
      const p = (await upstreamJson<{ properties?: NwsPoint }>(`https://api.weather.gov/points/${at}`)).properties;
      return { forecastGridData: p?.forecastGridData, timeZone: p?.timeZone, cwa: p?.cwa };
    },
    { persist: true },
  );
}

/** After the service refused such a question, none is asked for this long: each would make the refusing last longer. */
const REFUSED_MS = 60_000;
let refusedUntil = 0;
/** One that failed otherwise isn't asked again for the same place either. When each was asked last. */
const asked = new Map<string, number>();
const DAY = 86_400_000;
/** With this many in line, places' own lists come before their zones. */
const LINE_FOR_ZONES = 20;

/**
 * The zones a place is in, as its alerts name them: forecast zone, county and fire weather zone. Not shared with
 * `nwsPoint`, whose two decimals can be the county next door.
 */
export function nwsZones(lat: number, lon: number): Promise<string[]> {
  const at = `${Number(lat.toFixed(3))},${Number(lon.toFixed(3))}`;
  return cached(
    `nws-zones:${at}`,
    DAY,
    async () => {
      if (crowded("api.weather.gov").waiting >= LINE_FOR_ZONES || Date.now() < Math.max(refusedUntil, (asked.get(at) ?? 0) + REFUSED_MS)) throw new Error("too many questions at the moment");
      asked.delete(at);
      asked.set(at, Date.now());
      if (asked.size > 5_000) asked.delete(asked.keys().next().value!);
      const p = (await upstreamJson<{ properties?: { type?: string; forecastZone?: string; county?: string; fireWeatherZone?: string } }>(`https://api.weather.gov/points/${at}`).catch((err: unknown) => {
        if (err instanceof HttpError && (err.status === 429 || err.status === 403)) refusedUntil = Date.now() + REFUSED_MS;
        throw err;
      })).properties;
      // With one missing, a list put together by them could lack an alert.
      const zones = [p?.forecastZone, p?.county, p?.fireWeatherZone].filter((z) => !!z) as string[];
      if (zones.length < (p?.type === "marine" ? 1 : 3)) throw new Error("zones not known");
      return zones;
    },
    // Older ones only while the service doesn't answer.
    { staleMs: 6 * DAY, patienceMs: 300 },
  );
}
