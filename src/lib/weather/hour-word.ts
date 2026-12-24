import type { Forecast } from "../api/open-meteo";
import { describeCode } from "./wmo";

/**
 * One word for how hard it rains or snows in an hour, where the forecast knows it often enough. Measured at 177 airports
 * on 154 days: "light" was right in 80 of 100 wet hours with these limits (snow 88), on days not used to choose them.
 * "Moderate" would have been right in 42 of 100, "heavy" in 26, and "light" in 56 from 68 °F on, where a shower passes by
 * or pours: no word there. Nor for rain below
 * freezing, which may be ice. Only for the National Blend's own hourly amounts (lib/us-mix); nothing else was measured.
 * Ice is named where the icon has it.
 */
export function hourWord(f: Forecast, i: number): "light" | "ice" | null {
  const h = f.hourly;
  const { scene, intensity } = describeCode(h.code[i]);
  if ((h.precipProb[i] ?? 0) < 20) return null;
  if (scene === "freezing") return "ice";
  const mm = h.precip[i];
  const cm = h.snowfall[i] ?? 0;
  const c = h.temp[i] ?? 99;
  // From 0.75 on the icon itself says heavy, or a thunderstorm.
  if (!f.mixed || mm == null || intensity >= 0.75 || cm >= 1) return null;
  // A little snow in the rain doesn't make the rain light.
  return scene === "snow" || (mm < 2 && c < 20 && (c > 0 || cm > 0)) ? "light" : null;
}

/** The hour whose rain is falling now: an hour's chance and amount are for the one that ends at its time, from Google for the one that begins. */
export const fallsIn = (f: Forecast, i: number, now: number) => (f.source !== "google" && f.hourly.time[i]! * 1000 <= now && i + 1 < f.hourly.time.length ? i + 1 : i);
