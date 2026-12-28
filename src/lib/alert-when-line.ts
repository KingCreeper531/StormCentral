import type { WeatherAlert } from "./api/types";
import { startsAt, whenText } from "./alert-when";

/** Those that have begun first, then the soonest to: to choose between alerts that weigh the same. */
export const begunFirst = (now: number) => (a: Pick<WeatherAlert, "onset">, b: Pick<WeatherAlert, "onset">) => (startsAt(a, now) ?? 0) - (startsAt(b, now) ?? 0);

/** The same, to stand on its own: "Until 8:00 PM". */
export const whenLine = (...of: Parameters<typeof whenText>) => (whenText(...of) ?? "").replace(/^./, (c) => c.toUpperCase());
