/**
 * Our own US forecast (forecast-server/): where it is, when it may be used, and asking for it. Off unless a build has
 * NEXT_PUBLIC_OWN_FORECAST_FOR, which gives it to everybody in the 48 states: "stand-in" for when Open-Meteo refuses or
 * doesn't answer, before the National Weather Service, and "all" as the first choice too. The app's own server hands it
 * on (/api/own-forecast), unless NEXT_PUBLIC_OWN_FORECAST names another address. Either also puts it in the list of
 * forecast sources on a device that has opened the app once with ?own-forecast=on (=off takes it out).
 *
 * As a choice it has Open-Meteo to fall back on: outside the 48 states, when the run is too old, and when no answer
 * comes within `OWN_WAIT_MS`. Used by the page, the Android background runner and the stream's chat, so nothing here may need
 * a browser.
 */
import type { Forecast } from "./api/forecast-shape";
import { in48 } from "./us-outline";

/** A build setting, spelled out in full where it's read, because the build puts the value in its place. Android's background runner has no `process`. */
const setting = (read: () => string | undefined) => {
  try {
    return read() ?? "";
  } catch {
    return "";
  }
};
const FOR = setting(() => process.env.NEXT_PUBLIC_OWN_FORECAST_FOR);
/** Where a forecast is asked for, without the place. */
export const OWN_URL = setting(() => process.env.NEXT_PUBLIC_OWN_FORECAST).replace(/\/*$/, "/forecast").replace(/^\/forecast$/, FOR ? "/api/own-forecast" : "");
export const OWN_FOR_ALL = FOR === "all";
export const OWN_STANDS_IN = FOR === "all" || FOR === "stand-in";

/** Its answer takes milliseconds; a connection that needs longer than this has Open-Meteo asked as well. */
export const OWN_WAIT_MS = 1_200;
/** From this age of its run on, Open-Meteo is nearer (forecast-server/proof), and it isn't a choice any more. */
export const OWN_OLDEST_MS = 7 * 3_600_000;
/** Until this one it is still nearer than the National Weather Service's, for which it stands in. */
export const STAND_IN_OLDEST_MS = 14 * 3_600_000;

/** Whether a forecast from `source` may be ours at this place. One on the border may be, until the outline is here: the server says no to what isn't in the US. */
export const ownServes = (source: string | null, lat: number, lon: number, url = OWN_URL, forAll = OWN_FOR_ALL) =>
  url !== "" && (source === "own" || (forAll && (source ?? "auto") === "auto")) && in48(lat, lon) !== false;

/** Whether it comes before the National Weather Service's when Open-Meteo has nothing. */
export const ownStandsIn = (lat: number, lon: number, stands = OWN_STANDS_IN) => stands && in48(lat, lon) !== false;

export const ownUrl = (lat: number, lon: number, url = OWN_URL) => `${url}?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;

/** `now`: the right time (`trueNow`), wherever that's known. The server's answer, or an error when it isn't a forecast from a recent run that covers the next day. */
export function readOwn(raw: unknown, now: number, oldest = OWN_OLDEST_MS): Forecast {
  const f = raw as Partial<Forecast> | null;
  if (f?.source !== "own" || !f.run || !Array.isArray(f.hourly?.time) || !Array.isArray(f.daily?.time)) throw new Error("Not a forecast of ours");
  // Its days are what every page starts with. And a run that hasn't begun yet is a mistake, ours or a clock's.
  if (!f.daily.time.length) throw new Error("Our forecast has no days");
  if (f.run > now) throw new Error("Our forecast is from the future");
  if (now - f.run > oldest) throw new Error("Our forecast is too old");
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
