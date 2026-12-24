/** What the rows of hours and days say, and the words behind a tap on them too. */
import type { Forecast } from "../api/open-meteo";
import { describeCode } from "./wmo";

/**
 * Where the rain of the hour that begins at `i` is: its chance and amount, its icon and its strongest gust. "4 PM" is from
 * 4 to 5, here as in the sentences above it. Every forecast has them at the hour's end; Google's and the Weather Service's
 * are put there as they are read. Temperature, steady wind, clouds and sight are readings at the time itself.
 */
export const fallsIn = (f: Forecast, i: number) => Math.min(i + 1, f.hourly.time.length - 1);

/** A forecast's sky by name, without "light" or "heavy": it knows that too rarely (hour-word.ts). */
export const skyName = (code: number | null | undefined) => describeCode(code).label.replace(/^(?:Light|Heavy|Violent) (.)/, (_, first: string) => first.toUpperCase());
