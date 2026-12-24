import type { Forecast } from "../api/open-meteo";

/**
 * Where the chance and the amount of the hour that begins at `i` are: "4 PM" is from 4 to 5. The forecasts have them at
 * the hour's end, only Google's at its beginning.
 */
export const fallsIn = (f: Forecast, i: number) => (f.source === "google" ? i : Math.min(i + 1, f.hourly.time.length - 1));
/** And its icon and its strongest gust: the Weather Service has these where the hour begins, too. */
export const skyIn = (f: Forecast, i: number) => (f.source === "nws" ? i : fallsIn(f, i));
