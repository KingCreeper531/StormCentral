/** What the rows of hours and days say, and the words behind a tap on them too. */
import type { Forecast } from "../api/open-meteo";
import { describeCode } from "./wmo";

/** The hour whose rain is falling now: an hour's chance and amount are for the one that ends at its time, from Google for the one that begins. */
export const fallsIn = (f: Forecast, i: number, now: number) => (f.source !== "google" && f.hourly.time[i]! * 1000 <= now && i + 1 < f.hourly.time.length ? i + 1 : i);

/** A forecast's sky by name, without "light" or "heavy": it knows that too rarely (hour-word.ts). */
export const skyName = (code: number | null | undefined) => describeCode(code).label.replace(/^(?:Light|Heavy|Violent) (.)/, (_, first: string) => first.toUpperCase());
