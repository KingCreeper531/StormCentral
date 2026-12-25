/**
 * One word for what falls now. The sky's word is a weather code, the sentence beside it the 15-minute amounts, and an
 * airport nearby may say a third thing: of 56 pages where one of them had something falling, two stood against each
 * other on 46. So the amounts say whether something falls, and the nearest airport, else the code, what it is.
 */
import type { Forecast } from "../api/forecast-shape";
import type { NowWord } from "../aviation/word";
import { isStorm } from "../day-chance";
import { precipKind, SLOT_MS, WET_MM, intensityOf } from "./rain-outlook";
import { measuredNow } from "./view";

const isWet = (code: number | null) => code != null && code >= 51;
const isSnow = (code: number) => (code >= 71 && code <= 77) || code === 85 || code === 86;
const iced = (code: number) => [56, 57, 66, 67].includes(code);
const OLDEST_MS = 3_600_000;

/** Whether the 15 minutes we're in have rain or snow (mm); null without the figure. */
function amountNow(f: Forecast, now: number): number | null {
  const m = f.minutely15;
  const i = m ? m.time.findIndex((s) => s * 1000 > now && s * 1000 - SLOT_MS <= now) : -1;
  return i < 0 ? null : (m!.precip[i] ?? null);
}

/** Whether something falls now by the forecast: only then an airport is asked for its word. */
export const fallsNow = (f: Forecast, now: number): boolean => (amountNow(f, now) ?? 0) >= WET_MM;

/** The forecast with the word for now that everything on the page can agree on. */
export function withNowWord(f: Forecast, now: number, airport: NowWord | null | undefined): Forecast {
  const { code, temp, cloud, time } = f.current;
  const mm = amountNow(f, now);
  if (mm == null || !measuredNow(time, now) || isStorm(code)) return f;
  const put = (word: number) => (word === code ? f : { ...f, current: { ...f.current, code: word } });
  if (mm < WET_MM) return isWet(code) && !iced(code!) ? put(cloud == null ? 3 : cloud < 20 ? 0 : cloud < 50 ? 1 : cloud < 80 ? 2 : 3) : f;
  const kind = precipKind(temp);
  // An airport's snow, up to 40 km off or up a mountain, isn't the place's where it's warm, nor its rain where it freezes.
  if (airport && now - airport.at <= OLDEST_MS && (isSnow(airport.code) || iced(airport.code) ? kind !== "rain" : kind !== "snow") && !iced(code ?? 0)) return put(airport.code);
  if (isWet(code)) return f;
  const step = { light: 0, moderate: 1, heavy: 2 }[intensityOf(mm)];
  return put((kind === "snow" ? [71, 73, 75] : [61, 63, 65])[step]!);
}
