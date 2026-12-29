/**
 * Where the forecast comes from, chosen at the top of the Daily page and used
 * everywhere: Open-Meteo's best blend for the location (the default), one
 * national or AI model through Open-Meteo, or Google with the person's own key.
 *
 * What is said about each was counted: 30 days from September to December 2026 at 120 airports in the US and 122 stations
 * elsewhere (branch forecast-proof-data, forecast-list/).
 */

import type { ForecastSourceId } from "./forecast-source-ids";

export const FORECAST_SOURCES = [
  { id: "auto", label: "Best match", short: "Open-Meteo", model: null, note: "The best models for this place, put together.", noteUs: "The best models put together, and corrected by how far off they have been. Closer than any single one." },
  { id: "own", label: "Storm Central (new)", short: "Storm Central", model: null, note: "Our own, made from NOAA's own files.", region: "US" },
  { id: "ecmwf", label: "European model", short: "ECMWF", model: "ecmwf_ifs", note: "Good for highs everywhere, and for the days further ahead.", maker: "ECMWF" },
  { id: "icon", label: "German model", short: "ICON", model: "icon_seamless", note: "Often the closest for highs today and tomorrow. Seven days.", maker: "Deutscher Wetterdienst" },
  { id: "nbm", label: "National Weather Service blend", short: "NWS Blend", model: "ncep_nbm_conus", note: "Good for the night's lows and for wind.", region: "US" },
  { id: "gem", label: "Canadian model", short: "GEM", model: "gem_seamless", note: "Good for highs and rain in Canada, for the next three days.", maker: "Environment and Climate Change Canada" },
  { id: "gfs", label: "American model", short: "GFS", model: "gfs_seamless", note: "Good for highs. Its lows are often far off later in the week." },
  { id: "meteofrance", label: "French model", short: "Météo-France", model: "meteofrance_seamless", note: "Made for France and its neighbors. Four days.", maker: "Météo-France" },
  { id: "ukmo", label: "British model", short: "Met Office", model: "ukmo_seamless", note: "Made for the UK and Ireland. Seven days.", maker: "Met Office (CC BY-SA 4.0)" },
  { id: "ecmwf_ai", label: "European AI model", short: "ECMWF AI", model: "ecmwf_aifs025_single", note: "Good for lows, less so for rain. No gusts.", maker: "ECMWF" },
  { id: "google", label: "Google", short: "Google", model: null, note: "Google's Weather API, with your own API key." },
] as const satisfies readonly { id: ForecastSourceId; [more: string]: unknown }[];

export interface ForecastSource {
  id: ForecastSourceId;
  label: string;
  short: string;
  /** Open-Meteo `models=` value; null for the default blend and for Google. */
  model: string | null;
  note: string;
  /** In the 48 states, where it is something else. */
  noteUs?: string;
  /** Whose model it is: their licences ask for the name. */
  maker?: string;
  /** Covers only part of the world. */
  region?: string;
}

export const forecastSource = (id: ForecastSourceId): ForecastSource => FORECAST_SOURCES.find((s) => s.id === id) as ForecastSource;

const within = (lat: number, lon: number, south: number, north: number, west: number, east: number) => lat >= south && lat <= north && lon >= west && lon <= east;

/** Where the National Blend has numbers beyond the 48 states: the south of Canada. */
const blendReaches = (lat: number, lon: number) => within(lat, lon, 41.6, 53, -125, -60);

/** Whether a source has anything at a place at all; the others say so when they're asked. */
export const mayServe = (s: { id: ForecastSourceId; region?: string }, lat: number, lon: number, in48: boolean | null): boolean => !s.region || in48 !== false || (s.id === "nbm" && blendReaches(lat, lon));

/** The sources worth showing first for a place, in the list's order. Roughly by boxes: the others are one tap away. `in48`: null while the outline isn't sure. */
export function sourcesFor(lat: number, lon: number, in48: boolean | null): ForecastSourceId[] {
  if (in48 !== false) return ["auto", "own", "ecmwf", "icon", "nbm", "gfs"];
  // Alaska with its southeast, Hawaii, Puerto Rico, Guam and the other islands: the Blend's map ends before them.
  if (within(lat, lon, 51, 72, -180, -141) || within(lat, lon, 18, 23, -161, -154) || within(lat, lon, 54.7, 59.6, -141, -130.1) || within(lat, lon, 17, 19, -68, -64) || within(lat, lon, 13, 21, 144, 147) || within(lat, lon, -15, -11, -172, -168)) return ["auto", "ecmwf", "icon", "gfs"];
  if (within(lat, lon, 41.6, 84, -141, -52)) return ["auto", "ecmwf", "icon", "gem", "gfs"];
  if (within(lat, lon, 49.8, 61, -11, 1.8)) return ["auto", "ecmwf", "icon", "ukmo"];
  if (within(lat, lon, 41, 51.8, -5.5, 10)) return ["auto", "ecmwf", "icon", "meteofrance"];
  return ["auto", "ecmwf", "icon"];
}
