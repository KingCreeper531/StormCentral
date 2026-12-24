import type { Forecast } from "./api/forecast-shape";
import type { Translator } from "./i18n/core";
import { issuedIn } from "./weather/view";

/** From this age of its data on, our own forecast says how old it is. */
const SAY_FROM_MS = 6 * 3_600_000;

/** When the data of our own forecast is from ("9:00 PM", "Wed 9:00 PM", at the place), once that's a while ago; else null. */
export const dataFrom = (f: Pick<Forecast, "source" | "run" | "timezone">, now: number, t: Pick<Translator, "lang" | "locale">) =>
  f.source === "own" && f.run && now - f.run >= SAY_FROM_MS ? issuedIn(f.timezone, f.run, now, t) : null;
