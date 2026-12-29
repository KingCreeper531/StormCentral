/**
 * One word for what falls now. The sky's word is a weather code, the sentence beside it the 15-minute amounts, and an
 * airport nearby may say a third thing: of 56 pages where one of them had something falling, two stood against each
 * other on 46. So all of them are asked here, once: the most dangerous word leads (thunder, then ice), then the
 * nearest airport's, then the forecast's own. And where the forecast is dry, an airport nearby that has rain or snow is
 * told of as what it is, a report from there.
 */
import type { Forecast } from "../api/forecast-shape";
import { isIce, isStorm } from "../day-chance";
import { intensityOf, precipKind, SLOT_MS, WET_MM } from "./rain-outlook";
import { measuredNow } from "./day-view";
import { skyCode } from "./sky";

const isWet = (code: number | null | undefined): code is number => code != null && code >= 51;

/** Whether the 15 minutes we're in have rain or snow (mm); null without the figure. */
export function amountNow(f: Forecast, now: number): number | null {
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

/** What an airport's report comes to at the place: its word, the same without "heavy", and thunder too far off to be heard. */
export interface Heard {
  heard?: number;
  less?: number;
  /** Something falls there, but what it is doesn't fit the place. */
  falling?: boolean;
  thunder?: Forecast["current"]["thunder"];
}

/** The forecast with the word for now that everything on the page agrees on; `current.falls` says that it falls. `airport`: once one has answered (`withAirport`). */
export function withNowWord(f: Forecast, now: number, { heard, less, falling, thunder }: Heard = {}): Forecast {
  const { code, temp, cloud, time } = f.current;
  const mm = amountNow(f, now);
  if (!measuredNow(time, now)) return f;
  const put = (word: number, falls = true) => ({ ...f, current: { ...f.current, code: word, falls, ...(thunder && !isStorm(word) && { thunder }) } });
  const wet = isWet(code) || (mm ?? 0) >= WET_MM;
  if (!wet) return f;
  const kind = precipKind(temp);
  // Nothing at all in these 15 minutes, and no airport that says otherwise. Under 0.1 mm it can well snow: gauges had less than that in 93 of 100 hours with light snow.
  if (mm === 0 && heard == null && !falling) return isStorm(code) || isIce(code!) ? f : put(cloud == null ? 3 : skyCode(cloud), false);
  const force = intensityOf(mm ?? 0);
  const step = { light: 0, moderate: 1, heavy: 2 }[force];
  const byAmount = (kind === "snow" ? [71, 73, 75] : [61, 63, 65])[step]!;
  // More than a drizzle by its amounts isn't one.
  const own = !isWet(code) || (code <= 55 && step > 0) ? byAmount : code;
  const word = heard == null ? own : mm != null && force === "light" ? less! : heard;
  return put(worse(worse(word, code), hourCode(f, now))!);
}
