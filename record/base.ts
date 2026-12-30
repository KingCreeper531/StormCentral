/**
 * Which model Open-Meteo's best match is made from in the US. Our mix was fitted with NOAA's HRRR, whose newest run is
 * about two hours old there. Its documentation already names the RRFS, which it has only every six hours and six to nine
 * hours late, and nobody tells us when it changes: so the daily run looks.
 */
import { FORECAST_URL } from "../src/lib/api/open-meteo-basics";
import { qs } from "../src/lib/api/qs";
import type { Airport } from "../src/lib/forecast-record";
import { answers } from "./ours";

/** Airports looked at, spread over the list. One Open-Meteo call each. */
export const LOOKED_AT = 12;
/** The hours every run of the HRRR reaches. */
const HOURS = 18;
/** In this share of the hours best match has the HRRR's temperature to the tenth when it's made from it: 100 of 100 on December 29, 2026. Another model has it by chance in up to 11. */
export const SAME = 0.5;

export const some = <T>(stations: readonly T[]): T[] => stations.filter((_, i) => i % Math.ceil(stations.length / LOOKED_AT) === 0);

export const lookUrl = (places: readonly Pick<Airport, "lat" | "lon">[]) =>
  `${FORECAST_URL}?${qs({ latitude: places.map((p) => p.lat.toFixed(4)), longitude: places.map((p) => p.lon.toFixed(4)), models: ["best_match", "ncep_hrrr_conus"], hourly: ["temperature_2m"], forecast_hours: HOURS, timeformat: "unixtime" })}`;

/** The share of the hours in which both have the same temperature; null when there's too little to tell. */
export function sameAsHrrr(raw: unknown, count: number): number | null {
  let hours = 0;
  let same = 0;
  for (const { hourly } of answers(raw, count)) {
    const [best, hrrr] = [hourly?.temperature_2m_best_match, hourly?.temperature_2m_ncep_hrrr_conus] as (unknown[] | undefined)[];
    best?.forEach((v, i) => {
      if (typeof v !== "number") return;
      hours++;
      // Without the HRRR beside it, it isn't made from it: that's what its end would look like.
      if (typeof hrrr?.[i] === "number" && Math.abs((hrrr[i] as number) - v) < 0.05) same++;
    });
  }
  return hours < (count * HOURS) / 2 ? null : Math.round((100 * same) / hours) / 100;
}
