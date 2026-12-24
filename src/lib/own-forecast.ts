/**
 * Our own US forecast (forecast-server/): where it is, when it may be used, and asking for it. Off unless a build names
 * its address, and then only for whoever turns it on: open the app once with ?own-forecast=on (or =off), and it is in
 * the list of forecast sources. `OWN_FOR_ALL` makes it everybody's in the 48 states.
 *
 * Whoever asks has Open-Meteo to fall back on: outside the 48 states, when the run is too old, and when no answer comes
 * within `OWN_WAIT_MS`. Used by the page, the Android background runner and the stream's chat, so nothing here may need
 * a browser.
 */
import type { Forecast } from "./api/forecast-shape";
import { in48States } from "./us-outline";

/** A build setting, spelled out in full where it's read, because the build puts the value in its place. Android's background runner has no `process`. */
const setting = (read: () => string | undefined) => {
  try {
    return read() ?? "";
  } catch {
    return "";
  }
};
export const OWN_URL = setting(() => process.env.NEXT_PUBLIC_OWN_FORECAST).replace(/\/+$/, "");
export const OWN_FOR_ALL = OWN_URL !== "" && setting(() => process.env.NEXT_PUBLIC_OWN_FORECAST_FOR_ALL) === "1";

/** Its answer takes milliseconds; a connection that needs longer than this has Open-Meteo asked as well. */
export const OWN_WAIT_MS = 1_200;
/** The server stops at 14 hours; this is for an answer that was kept somewhere on the way. */
const OLDEST_MS = 15 * 3_600_000;

/** Whether a forecast from `source` may be ours at this place. */
export const ownServes = (source: string | null, lat: number, lon: number, url = OWN_URL, forAll = OWN_FOR_ALL) =>
  url !== "" && (source === "own" || (forAll && (source ?? "auto") === "auto")) && in48States(lat, lon);

export const ownUrl = (lat: number, lon: number, url = OWN_URL) => `${url}/forecast?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;

/** The server's answer, or an error when it isn't a forecast from a recent run that covers the next day. */
export function readOwn(raw: unknown, now: number): Forecast {
  const f = raw as Partial<Forecast> | null;
  if (f?.source !== "own" || !f.run || !Array.isArray(f.hourly?.time) || !Array.isArray(f.daily?.time)) throw new Error("Not a forecast of ours");
  if (now - f.run > OLDEST_MS) throw new Error("Our forecast is too old");
  const { time, temp } = f.hourly;
  const s = now / 1000;
  if (time.filter((t, i) => t >= s && t < s + 86_400 && temp[i] != null).length < 24) throw new Error("Our forecast has gaps");
  return f as Forecast;
}

const KEY = "own-forecast";
/** Whether this device sees it in the list of sources. */
export function ownOffered(): boolean {
  if (!OWN_URL || typeof window === "undefined") return false;
  try {
    const asked = new URLSearchParams(window.location.search).get(KEY);
    if (asked === "on") localStorage.setItem(KEY, "1");
    if (asked === "off") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
