import type { AdvisoryHazard, FlightCategory } from ".";

/** Flight-category colours, as on aviationweather.gov and ForeFlight. */
export const CATEGORY_COLORS: Record<FlightCategory, string> = {
  VFR: "#22c55e",
  MVFR: "#3b82f6",
  IFR: "#ef4444",
  LIFR: "#d946ef",
};
/** An airport whose latest report doesn't give a category (sensor out). */
export const UNKNOWN_CATEGORY_COLOR = "#9aa0a6";

/**
 * Advisory colours, close to aviationweather.gov's: convective red, turbulence
 * orange, icing blue, IFR purple, mountain obscuration pink, ash grey, wind brown.
 * SIGMETs draw solid, AIRMETs dashed.
 */
export const HAZARD_COLORS: Record<AdvisoryHazard, string> = {
  convective: "#ff453a",
  turbulence: "#f59e0b",
  icing: "#38bdf8",
  ifr: "#a78bfa",
  mountain: "#f472b6",
  ash: "#d1d5db",
  wind: "#c08a4a",
  llws: "#fb923c",
  other: "#e5e7eb",
};
