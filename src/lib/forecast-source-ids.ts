/** The forecast sources by their ids alone, for the saved settings: their names and what is said about them come with what shows or asks them (forecast-sources.ts). */
export const FORECAST_SOURCE_IDS = ["auto", "own", "google", "ecmwf", "ecmwf_ai", "noaa_ai", "gfs", "nbm", "icon", "gem", "ukmo", "meteofrance", "jma"] as const;

export type ForecastSourceId = (typeof FORECAST_SOURCE_IDS)[number];

export const DEFAULT_FORECAST_SOURCE: ForecastSourceId = "auto";

export const isForecastSourceId = (v: unknown): v is ForecastSourceId => (FORECAST_SOURCE_IDS as readonly unknown[]).includes(v);

/** Whether a forecast has temperatures for the next day (regional models return nulls outside their area). */
export function hasForecastData(hourly: { time: number[]; temp: (number | null)[] }, nowMs: number): boolean {
  let count = 0;
  for (let i = 0; i < hourly.time.length; i++) {
    const t = hourly.time[i]! * 1000;
    if (t >= nowMs && t < nowMs + 24 * 3_600_000 && hourly.temp[i] != null) count++;
  }
  return count >= 12;
}
