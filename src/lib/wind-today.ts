/**
 * Strong wind without a storm: what can be expected of a day on which the forecast has gusts of 50 mph or more. Counted
 * at 849 airports of the lower 48 on 240 days (research/wind/RESULT.md): of gusts of 50 to 59 mph in the forecast, 40 came
 * on 85 and 89 of 100 days (the days to find and the days to check), but 50 on only 39 and 47.
 */
import type { Forecast } from "./api/open-meteo";
import type { About } from "./cold";
import { convertWind, type WindUnit } from "./weather/units";
import { todayIndex } from "./weather/day-view";

/** Gusts (mph, whole) in the forecast from which on something is said, and from which on it's more. */
export const STRONG_MPH = 50;
const STRONGER_MPH = 60;
/** What is said then, in round figures close to the 40 and 50 mph that were counted. */
const OVER: Record<WindUnit, readonly [number, number]> = { mph: [40, 50], kmh: [65, 80], kn: [35, 40], ms: [18, 22] };
/** Thunderstorms have gusts of their own, and weren't counted. */
const STORM_CODE = 95;
/** A saved forecast older than this isn't put into words (as in lib/cold). */
const OLDEST = 24 * 3_600_000;
/** From 6 PM on it's "tonight", to 6 AM, as in the page's other sentences: so long before and after midnight (s). */
const NIGHT = 6 * 3600;
/**
 * So long before midnight (s), counted with the afternoon's forecast: from noon on there were too few gusts of 60 mph for
 * more than "over 40", and from 2 PM to 6 PM those of 50 brought 40 on 71 of 100 days and fewer, so nothing is said.
 */
const NOON = 12 * 3600;
const TWO_PM = 10 * 3600;

/** Wind, storm and hurricane alerts, a watch too, and any that names gusts of 40 mph or more in its words, as a Winter Storm Warning may. */
export const WIND_ALERT: About = {
  event: /^(?!.*wind chill).*\b(wind|blizzard|thunderstorm|tornado|hurricane|tropical|typhoon|dust storm|snow squall|gale)\b/i,
  text: /\b(?:gust|wind)[^.]{0,80}?\b(?:[4-9]\d|1\d\d)\s*mph/i,
};

export interface WindToday {
  /** From now to the end of the last hour with such gusts (ms). */
  from: number;
  to: number;
  /** What the gusts can be expected to be over, in the unit asked for. */
  over: number;
  /** 60 mph or more in the forecast, whatever is said of it. */
  stronger: boolean;
  /** Said from 6 PM on, of the hours to 6 AM. */
  tonight: boolean;
}

/** The strong wind still to come today, or tonight; null without any, in the late afternoon, beside thunderstorms, and for forecasts that weren't counted (`mixed`: ours for the lower 48). */
export function windToday(f: Forecast, now: number, unit: WindUnit): WindToday | null {
  if (!f.mixed || !(now - f.fetchedAt <= OLDEST)) return null;
  const { time, gust10, code } = f.hourly;
  const midnight = f.daily.time[todayIndex(f, now) + 1];
  if (midnight == null) return null;
  const left = midnight - now / 1000;
  const tonight = left <= NIGHT;
  if (left <= TWO_PM && !tonight) return null;
  const end = tonight ? midnight + NIGHT : midnight;
  // Each gust is the strongest of the hour before its time.
  const rest = time.flatMap((x, i) => (x * 1000 > now && x <= end ? [i] : []));
  if (rest.some((i) => (code[i] ?? 0) >= STORM_CODE)) return null;
  const mph = (i: number) => (gust10[i] == null ? 0 : Math.round(convertWind(gust10[i]!, "mph")));
  const strong = rest.filter((i) => mph(i) >= STRONG_MPH);
  if (!strong.length) return null;
  const stronger = strong.some((i) => mph(i) >= STRONGER_MPH);
  return { from: now, to: time[strong.at(-1)!]! * 1000, over: OVER[unit][stronger && left > NOON ? 1 : 0], stronger, tonight };
}
