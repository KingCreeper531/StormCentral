/**
 * How far a high or low eight and nine days ahead is usually off, by region and season: "High 41°, most likely between
 * 33° and 51°." Eight of ten lay inside.
 *
 * Made from the National Blend's forecasts of 2021 to 2025 at 104 airports of the 48 states, and tried once on days it
 * had never seen, May 14 to November 30, 2026: inside were 79 to 81 of 100 highs and 75 to 80 of 100 lows, the fewest
 * for lows on the plains. One width for the whole country held 72 (plains) to 88 (coast) of the highs. Winter and spring rest
 * on the Blend's older versions. The research: branch question-days-ahead, research/range-width.
 *
 * Only around our own mix (`mixed`), which is mostly the Blend there. Alaska, Hawaii, Puerto Rico and other sources
 * have none: nobody measured theirs.
 */
import type { Forecast } from "../api/open-meteo";
import { todayIndex } from "./day-view";

/**
 * Off until it's measured around the app's own number too: that one is the Blend's moved by a few degrees
 * (lib/us-mix `STEPS`), and its eighth and ninth day were never compared with what came.
 */
export const DAY_RANGE_SHOWN = false;

/** The first day that gets one: nearer ones weren't measured by region. */
const FIRST = 8;
type Region = "coast" | "east" | "mountains" | "plains" | "west";
/** °F below and above the forecast, 8, 9 and 10 days ahead, for winter (December to February), spring, summer and fall. */
const WIDTHS: Record<Region, Record<"high" | "low", readonly (readonly number[])[]>> = {
  coast: {
    high: [[-7, 7, -7, 8, -7, 9], [-7, 5, -8, 5, -8, 6], [-5, 4, -6, 4, -6, 4], [-6, 5, -7, 5, -7, 6]],
    low: [[-7, 7, -8, 8, -9, 8], [-6, 5, -6, 6, -6, 7], [-4, 3, -4, 3, -4, 4], [-6, 5, -7, 5, -7, 6]],
  },
  east: {
    high: [[-8, 10, -9, 10, -9, 12], [-10, 7, -10, 9, -12, 9], [-7, 4, -7, 5, -7, 5], [-7, 7, -8, 8, -8, 9]],
    low: [[-9, 8, -9, 9, -10, 10], [-8, 5, -9, 6, -9, 8], [-4, 4, -5, 4, -5, 5], [-7, 6, -8, 6, -9, 7]],
  },
  mountains: {
    high: [[-8, 9, -8, 10, -10, 11], [-10, 8, -11, 9, -12, 10], [-7, 5, -7, 6, -8, 6], [-7, 9, -7, 10, -8, 11]],
    low: [[-8, 10, -8, 11, -9, 12], [-7, 6, -7, 7, -8, 7], [-5, 5, -5, 6, -5, 6], [-6, 7, -6, 8, -7, 8]],
  },
  plains: {
    high: [[-11, 12, -13, 13, -13, 15], [-11, 9, -12, 10, -13, 11], [-7, 7, -8, 7, -9, 7], [-8, 10, -9, 11, -9, 12]],
    low: [[-10, 8, -11, 9, -12, 10], [-8, 6, -9, 7, -9, 9], [-4, 6, -5, 6, -6, 6], [-7, 7, -8, 7, -9, 8]],
  },
  west: {
    high: [[-5, 6, -6, 6, -6, 7], [-7, 6, -8, 7, -9, 8], [-6, 5, -7, 5, -7, 6], [-6, 6, -6, 7, -7, 8]],
    low: [[-4, 6, -5, 5, -5, 6], [-3, 5, -4, 5, -4, 6], [-3, 5, -4, 5, -4, 6], [-4, 5, -5, 5, -6, 5]],
  },
};

/** The sea's edge, roughly, without the Great Lakes: longitude, latitude, … */
// prettier-ignore
const COAST: readonly (readonly number[])[] = [
  [-124.73, 48.17, -124.65, 48.39, -123.98, 48.16, -123.13, 48.18, -122.87, 48, -122.76, 48.14, -122.61, 47.89, -123.15, 47.36, -122.91, 47.39, -123.12, 47.39, -122.61, 47.94, -122.5, 47.7, -122.71, 47.13, -122.82, 47.36, -122.77, 47.12, -122.33, 47.35, -122.43, 47.66, -122.23, 47.97, -122.4, 48.23, -122.38, 48.06, -122.51, 48.13, -122.41, 48.33, -122.68, 48.44],
  [-66.98, 44.81, -67.59, 44.45, -67.77, 44.55, -68.18, 44.38, -68.19, 44.24, -68.48, 44.43, -68.6, 44.01, -68.78, 44.49, -69, 44.43, -69.08, 43.97, -70.17, 43.68, -70.55, 43.32, -70.82, 42.85, -70.6, 42.66, -71.01, 42.28, -70.72, 42.21, -70.41, 41.74, -70.03, 41.79, -70.24, 42.07, -70.03, 42.02, -69.99, 41.54, -70, 41.67, -70.35, 41.64, -70.95, 41.41, -70.66, 41.54, -70.72, 41.74, -71.19, 41.46, -71.24, 41.62, -71.34, 41.45, -71.2, 41.68, -71.39, 41.78, -71.48, 41.37, -72.91, 41.29, -73.64, 41, -73.78, 40.79, -72.28, 41.16, -72.1, 40.99, -71.86, 41.07, -73.21, 40.63, -73.94, 40.54, -74.06, 40.68, -74.27, 40.49, -73.98, 40.45, -74.1, 39.76, -74.86, 38.94, -74.89, 39.16, -75.54, 39.46, -75.53, 39.69, -75.59, 39.46, -75.1, 38.8, -75.05, 38.41, -75.94, 37.09, -76.02, 37.32, -75.66, 37.96, -75.89, 37.92, -75.86, 38.36, -76.06, 38.23, -76.26, 38.33, -76.28, 38.61, -76.03, 38.57, -76.35, 38.69, -76.2, 38.93, -76.38, 38.85, -75.97, 39.56, -76.44, 39.2, -76.58, 39.26, -76.39, 39.01, -76.56, 38.77, -76.32, 38.04, -77.02, 38.45, -77.25, 38.38, -77.11, 38.63, -77.25, 38.64, -77.27, 38.33, -77.04, 38.4, -76.96, 38.21, -76.24, 37.89, -76.36, 37.61, -76.91, 37.97, -76.3, 37.56, -76.27, 37.31, -76.41, 37.4, -76.49, 37.25, -76.3, 37, -76.95, 37.23, -76.69, 37.2, -76.48, 36.9, -75.99, 36.92, -75.53, 35.79, -75.99, 36.53, -75.8, 36.07, -76.18, 36.3, -76.06, 36.16, -76.46, 36.18, -76.3, 36.1, -76.58, 36.01, -76.69, 36.28, -76.7, 35.96, -76.06, 35.99, -76.04, 35.67, -75.81, 35.96, -75.73, 35.63, -76.14, 35.33, -76.49, 35.37, -76.46, 35.55, -76.6, 35.46, -77.02, 35.52, -76.47, 35.26, -76.8, 34.96, -76.98, 35, -76.29, 35.01, -76.53, 34.68, -76.67, 34.71, -76.52, 34.65, -76.04, 35.06, -76.54, 34.59, -77.14, 34.63, -77.74, 34.27, -77.96, 33.85, -78.39, 33.9, -78.81, 33.74, -79.36, 33.01, -80.47, 32.5, -80.46, 32.33, -80.75, 32.31, -81.49, 30.98, -81.26, 29.81, -80.57, 28.59, -80.57, 28.1, -80.03, 26.8, -80.13, 25.77, -80.37, 25.29, -80.18, 25.49, -80.66, 24.9, -80.44, 25.19, -81.14, 25.16, -81.29, 25.69, -81.69, 25.85, -81.87, 26.38, -82.11, 26.48, -82.07, 26.96, -82.27, 26.72, -82.74, 27.54, -82.41, 27.9, -82.55, 27.85, -82.69, 28.03, -82.73, 27.61, -82.85, 27.86, -82.69, 28.91, -83.64, 29.89, -84.27, 30.1, -84.34, 29.9, -85.12, 29.72, -85.01, 29.62, -84.69, 29.76, -85.05, 29.59, -85.35, 29.66, -85.43, 29.95, -86.3, 30.36, -88, 30.23, -87.76, 30.29, -88.01, 30.68, -88.14, 30.32, -89.31, 30.38, -89.86, 30, -89.66, 29.86, -89.48, 30.08, -89.37, 29.91, -89.22, 29.97, -89.43, 29.66, -89.68, 29.62, -89, 29.18, -89.42, 28.93, -89.28, 29.18, -89.84, 29.32, -90.22, 29.09, -90.43, 29.35, -90.58, 29.31, -90.87, 29.06, -91.83, 29.83, -92.2, 29.75, -92.02, 29.62, -92.25, 29.54, -93.47, 29.77, -94.73, 29.37, -94.49, 29.52, -94.77, 29.55, -94.76, 29.78, -95.01, 29.66, -94.89, 29.31, -95.17, 29.11, -94.73, 29.33, -96.34, 28.42, -97.09, 27.79, -97.38, 27.06, -97.16, 26.08, -97.37, 26.56, -97.36, 27.35, -97.08, 27.91, -96.42, 28.4, -96.77, 28.41, -96.93, 28.12, -97.15, 28.13, -97.02, 28.04, -97.19, 27.83, -97.49, 27.88, -97.25, 27.7, -97.54, 27.34],
  [-117.12, 32.53, -117.5, 33.33, -118.09, 33.73, -118.41, 33.74, -118.54, 34.04, -119.13, 34.1, -119.56, 34.41, -120.62, 34.55, -120.63, 35.12, -121.88, 36.29, -121.86, 36.93, -122.4, 37.2, -122.52, 37.78, -122.05, 37.46, -122.43, 37.96, -122.3, 38.11, -122.49, 38.11, -122.53, 37.82, -123.01, 38, -122.99, 38.23, -123.74, 38.95, -123.85, 39.83, -124.41, 40.44, -124.06, 41.44, -124.55, 42.84, -124.15, 43.91, -124, 46.24, -123.55, 46.27, -124.08, 46.27, -124.07, 46.63, -123.95, 46.38, -123.83, 46.72, -124.09, 46.75, -124.14, 46.91, -123.86, 46.95, -124.12, 47.04, -124.18, 46.93, -124.73, 48.17],
];
const COAST_KM = 60;

function toSea(lat: number, lon: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const line of COAST)
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [dx, dy] = [(line[i + 2]! - line[i]!) * k, line[i + 3]! - line[i + 1]!];
      const [px, py] = [(lon - line[i]!) * k, lat - line[i + 1]!];
      const along = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(px - along * dx, py - along * dy));
    }
  return best * 111.2;
}

/** By place and height (m) alone, as it was measured. */
export function regionOf(lat: number, lon: number, metres: number): Region {
  if (toSea(lat, lon) <= COAST_KM) return "coast";
  if (lon < -103.5) return metres >= 800 ? "mountains" : "west";
  return lon <= -92.5 ? "plains" : "east";
}

export interface DayRange {
  /** °C, from and to. */
  high: readonly [number, number];
  low: readonly [number, number];
}

/** Where the high and low of day `i` will most likely be; null for days nearer than the eighth and forecasts nobody measured. */
export function dayRange(f: Forecast, i: number, now: number): DayRange | null {
  const { time, tMax, tMin } = f.daily;
  const [start, high, low] = [time[i], tMax[i], tMin[i]];
  if (!f.mixed || start == null || high == null || low == null || !Number.isFinite(f.elevation) || i - todayIndex(f, now) < FIRST) return null;
  // Measured from the evening on, 7¼ days before the eighth begins. By the next morning that forecast is nearly a day old, and so is one
  // saved for offline: the nearer evening counts.
  const step = Math.max(0, Math.round((start - f.fetchedAt / 1000) / 86_400 - 0.25) - 7);
  const month = new Date((start + f.utcOffsetSeconds) * 1000).getUTCMonth();
  const all = WIDTHS[regionOf(f.lat, f.lon, f.elevation)];
  const around = (c: number, of: "high" | "low") => {
    const w = all[of][Math.floor(((month + 1) % 12) / 3)]!;
    const k = Math.min(2, step) * 2;
    return [c + w[k]! / 1.8, c + w[k + 1]! / 1.8] as const;
  };
  return { high: around(high, "high"), low: around(low, "low") };
}
