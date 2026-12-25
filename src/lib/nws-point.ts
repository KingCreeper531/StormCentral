import { cached } from "./feeds/cache";
import { upstreamJson } from "./feeds/upstream";
import { aleutian } from "./place-zone";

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
    `nws-point:2:${at}`,
    7 * 86_400_000,
    async () => {
      const p = (await upstreamJson<{ properties?: NwsPoint }>(`https://api.weather.gov/points/${at}`)).properties;
      return { forecastGridData: p?.forecastGridData, timeZone: aleutian(p?.timeZone, { lat, lon }), cwa: p?.cwa };
    },
    { persist: true },
  );
}
