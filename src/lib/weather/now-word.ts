/**
 * One word for what falls now. The sky's word is a weather code, the sentence beside it the 15-minute amounts, and an
 * airport nearby may say a third thing: of 56 pages where one of them had something falling, two stood against each
 * other on 46. So all of them are asked here, once: the most dangerous word leads (thunder, then ice), then the
 * nearest airport's, then the forecast's own. And where the forecast is dry, an airport nearby that has rain or snow is
 * told of as what it is, a report from there.
 */
import type { Forecast } from "../api/forecast-shape";
import type { NowWord, Reported } from "../aviation/word";
import { isIce, isSnow, isStorm } from "../day-chance";
import { intensityOf, precipKind, SLOT_MS, WET_MM } from "./rain-outlook";
import { measuredNow } from "./day-view";

const isWet = (code: number | null | undefined): code is number => code != null && code >= 51;
const OLDEST_MS = 3_600_000;
/** What an airport reports is told with its age, until its next hourly report is here (as `OLDEST_AGED_MS` in lib/aviation/now). */
export const REPORT_MS = 75 * 60_000;
/** Everything heavy, and the word without "heavy". */
const LESS: Record<number, number> = { 55: 53, 57: 56, 65: 63, 67: 66, 75: 73, 82: 81, 86: 85 };

/** Whether the 15 minutes we're in have rain or snow (mm); null without the figure. */
function amountNow(f: Forecast, now: number): number | null {
  const m = f.minutely15;
  const i = m ? m.time.findIndex((s) => s * 1000 > now && s * 1000 - SLOT_MS <= now) : -1;
  return i < 0 ? null : (m!.precip[i] ?? null);
}

/** The code of the hour we're in: an hour's stands at its end. */
const hourCode = (f: Forecast, now: number) => f.hourly.code[f.hourly.time.findIndex((s) => s * 1000 > now && s * 1000 - 3_600_000 <= now)] ?? null;

/** Thunder and freezing rain never give way to a milder word. */
export const worse = (a: number | null, b: number | null): number | null => [a, b].find(isStorm) ?? [a, b].find((x) => x != null && isIce(x)) ?? a;

/** Whether something falls now by the forecast, its word or its amounts. */
export const fallsNow = (f: Forecast, now: number): boolean => (amountNow(f, now) ?? 0) >= WET_MM || (isWet(f.current.code) && measuredNow(f.current.time, now));

/** Under fewer clouds (%) in the forecast no airport is asked: it would have rain or snow in too few cases. */
const CLOUDS = 20;
/** Whether an airport is worth asking: something falls by the forecast, or its sky has the clouds for it. */
export const mayFall = (f: Forecast, now: number): boolean => fallsNow(f, now) || (f.current.cloud ?? 100) >= CLOUDS;

/** The forecast with the word for now that everything on the page agrees on; `current.falls` says that it falls. `reported`: by an airport nearby, for a dry forecast. */
export function withNowWord(f: Forecast, now: number, airport: NowWord | null | undefined, reported?: Reported | null): Forecast {
  const named = wordFor(f, now, airport);
  // The word of Environment Canada's own forecast is that station's: it's said whose.
  if (!reported || now - reported.at > REPORT_MS || (named.current.falls && f.source !== "eccc") || (named === f && fallsNow(f, now))) return named;
  return { ...named, current: { ...named.current, reported } };
}

function wordFor(f: Forecast, now: number, airport: NowWord | null | undefined): Forecast {
  const { code, temp, cloud, time } = f.current;
  const mm = amountNow(f, now);
  if (!measuredNow(time, now)) return f;
  const fresh = airport && now - airport.at <= OLDEST_MS ? airport : null;
  const put = (word: number, falls = true) => ({ ...f, current: { ...f.current, code: word, falls, ...(fresh?.thunder && falls && !isStorm(word) && { thunder: fresh.thunder }) } });
  const wet = isWet(code) || (mm ?? 0) >= WET_MM;
  if (!wet) return f;
  const kind = precipKind(temp);
  // An airport's snow, up to 40 km off or up a mountain, isn't the place's where it's warm, nor its rain where it freezes.
  const heard = fresh?.code != null && (isStorm(fresh.code) || (isSnow(fresh.code) || isIce(fresh.code) ? kind !== "rain" : kind !== "snow")) ? fresh.code : null;
  // Nothing at all in these 15 minutes, and no airport that says otherwise. Under 0.1 mm it can well snow: gauges had less than that in 93 of 100 hours with light snow.
  if (mm === 0 && heard == null) return isStorm(code) || isIce(code!) ? f : put(cloud == null ? 3 : cloud < 20 ? 0 : cloud < 50 ? 1 : cloud < 80 ? 2 : 3, false);
  const force = intensityOf(mm ?? 0);
  const step = { light: 0, moderate: 1, heavy: 2 }[force];
  const byAmount = (kind === "snow" ? [71, 73, 75] : [61, 63, 65])[step]!;
  // More than a drizzle by its amounts isn't one.
  const own = !isWet(code) || (code <= 55 && step > 0) ? byAmount : code;
  const word = heard == null ? own : mm != null && force === "light" ? (LESS[heard] ?? heard) : heard;
  return put(worse(worse(word, code), hourCode(f, now))!);
}
