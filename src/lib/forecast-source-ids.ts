/** The forecast sources by their ids alone, for the saved settings: their names and what is said about them come with what shows or asks them (forecast-sources.ts). */
export const FORECAST_SOURCE_IDS = ["auto", "own", "google", "ecmwf", "ecmwf_ai", "gfs", "nbm", "icon", "gem", "ukmo", "meteofrance"] as const;

export type ForecastSourceId = (typeof FORECAST_SOURCE_IDS)[number];

export const DEFAULT_FORECAST_SOURCE: ForecastSourceId = "auto";

export const isForecastSourceId = (v: unknown): v is ForecastSourceId => (FORECAST_SOURCE_IDS as readonly unknown[]).includes(v);

/** Sources that were in the list once, by the name they had there. Whoever had picked one gets the best match, and Daily says so once (daily/source-gone). */
const GONE: Record<string, string> = { noaa_ai: "NOAA AI", jma: "JMA" };

/** The name of a saved source that is no longer there, or null. */
export const goneSource = (saved: unknown): string | null => (typeof saved === "string" && Object.hasOwn(GONE, saved) ? GONE[saved]! : null);

/**
 * The Open-Meteo model to ask for where a phone still has an older one stored for its widget and background check, until
 * the app is opened again. "" for the best match. The same is in StoredForecast.java.
 */
export function modelToday(stored: string): string {
  if (stored === "ncep_aigfs025" || stored === "jma_seamless") return "";
  return stored === "ecmwf_ifs025" ? "ecmwf_ifs" : stored;
}

/** Whether a forecast has temperatures for the next day (regional models return nulls outside their area). */
export function hasForecastData(hourly: { time: number[]; temp: (number | null)[] }, nowMs: number): boolean {
  let count = 0;
  for (let i = 0; i < hourly.time.length; i++) {
    const t = hourly.time[i]! * 1000;
    if (t >= nowMs && t < nowMs + 24 * 3_600_000 && hourly.temp[i] != null) count++;
  }
  return count >= 12;
}
