/** What the rows of hours and days say, and the words behind a tap on them too. */
import type { Forecast } from "../api/open-meteo";
import { describeCode } from "./wmo";

/**
 * Where the chance and the amount of the hour that begins at `i` are: "4 PM" is from 4 to 5, here as in the sentences
 * above it. The forecasts have them at the hour's end, only Google's at its beginning.
 */
export const fallsIn = (f: Forecast, i: number) => (f.source !== "google" && i + 1 < f.hourly.time.length ? i + 1 : i);
/** And its icon, which goes with its chance; the Weather Service's is where the hour begins. */
export const skyIn = (f: Forecast, i: number) => (f.source === "nws" ? i : fallsIn(f, i));

/** A forecast's sky by name, without "light" or "heavy": it knows that too rarely (hour-word.ts). */
export const skyName = (code: number | null | undefined) => describeCode(code).label.replace(/^(?:Light|Heavy|Violent) (.)/, (_, first: string) => first.toUpperCase());
