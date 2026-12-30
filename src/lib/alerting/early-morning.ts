import type { Forecast } from "../api/open-meteo";
import { isIce, isStorm } from "../day-chance";
import { fallsIn } from "../weather/hour-row";

/** A briefing sent from this hour on (the place's clock) looks past midnight, up to that one. */
const [EVENING, MORNING] = [17, 9];
/** As likely as not, %: the page's own line for naming an hour (lib/weather/sentences). */
const LIKELY = 50;
type Early = "Freezing rain" | "Heavy snow" | "Thunderstorms" | "Rain or snow" | "Snow" | "Rain";
const GRAVE: Early[] = ["Freezing rain", "Heavy snow", "Thunderstorms"];
const kindOf = (code: number): Early | null =>
  isIce(code) ? "Freezing rain" : code === 75 || code === 86 ? "Heavy snow" : isStorm(code) ? "Thunderstorms" : code === 68 || code === 69 ? "Rain or snow" : (code >= 71 && code <= 77) || code === 85 ? "Snow" : code >= 51 ? "Rain" : null;

/**
 * What begins between midnight and 9 AM, for an evening's briefing: the gravest of ice, heavy snow and thunder, or else the
 * first that falls. Not what goes on since before midnight. "No rain or snow expected" went out hours before freezing rain.
 * Android has the same (StoredForecast.early), held to it by early-morning.json.
 */
export function earlyMorning(f: Pick<Forecast, "hourly" | "utcOffsetSeconds">, now: number): { what: Early; at: number } | null {
  const own = now / 1000 + f.utcOffsetSeconds;
  if (Math.floor((own % 86_400) / 3600) < EVENING) return null;
  const midnight = Math.ceil(own / 86_400) * 86_400 - f.utcOffsetSeconds;
  const { time, precipProb } = f.hourly;
  const likely = time.flatMap((at, i) => {
    const k = fallsIn(f as Forecast, i);
    const what = kindOf(f.hourly.code[k] ?? 0);
    return what && at >= midnight - 3600 && at < midnight + MORNING * 3600 && (precipProb[k] ?? 100) >= LIKELY ? [{ what, at }] : [];
  });
  const before = likely.find((x) => x.at < midnight);
  const after = likely.filter((x) => x.at >= midnight);
  const grave = GRAVE.filter((what) => before?.what !== what).flatMap((what) => after.find((x) => x.what === what) ?? [])[0];
  const first = grave ?? (before ? undefined : after[0]);
  return first ? { what: first.what, at: first.at * 1000 } : null;
}
