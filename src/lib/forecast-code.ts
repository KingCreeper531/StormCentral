import type { Forecast } from "./api/forecast-shape";
import { held } from "./until-there";

type Code = typeof import("./forecast-load");
let here: Code | undefined;
let coming: Promise<unknown> | undefined;
const load = held(() => import("./forecast-load"));

/** Daily has that code in its own file: it says so when it's in, and the page's first script says that it's on its way. */
export const haveForecastCode = (code: Code) => void (here = code);
export const awaitForecastCode = (daily: Promise<unknown>) => void (coming = daily);

/**
 * What gets the forecast (forecast-load.ts, some 7 KB with what it needs) isn't in the first script of the other pages:
 * News and Settings only show a temperature with it, and the radar opens without. On Daily it's in the page's own code:
 * as a file beside that, what both need would come over the line twice, as the bundler puts it in each.
 * A file that didn't come fails the question for the forecast, as a dropped connection does, so it's tried again in the
 * same way, and a forecast that was kept stays up.
 */
export async function forecastCode(): Promise<Code> {
  if (!here) await coming;
  return here ?? load();
}

/** After this long without an answer from Open-Meteo the National Weather Service is asked as well. */
export const OTHER_MS = 2_500;
/** A National Blend this old still goes into a forecast when the next one doesn't come, on the page as in the background: the numbers don't change for that. */
export const BLEND_KEEP_MS = 3 * 3_600_000;

/** Whether this came because Open-Meteo has nothing. It says so itself, and that matters more than any other notice. */
export const standsIn = (f: Pick<Forecast, "source">): boolean => f.source === "nws" || f.source === "own" || f.source === "eccc";

/** A short hash, so a changed key refetches without the key itself sitting in the query cache. */
export function keyTag(key: string): string {
  if (!key) return "none";
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
