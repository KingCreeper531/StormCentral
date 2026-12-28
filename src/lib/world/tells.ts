/**
 * What can be said of a country's warnings, in one place: the map's note, a place's page and the page of countries all go
 * by it. "None" is a claim like any other, and needs a list that is new, whole and could all be drawn.
 */
import type { CountryRead } from "./types";

export type CountryTells =
  /** We don't have warnings for this country. */
  | { is: "without" }
  /** We should, and never got them since the server started. */
  | { is: "silent" }
  /** Its last list is this old: what's in it is shown with that time, and that nothing is in it says nothing. */
  | { is: "old"; asOf: number }
  /** New, but some of it can't be shown or placed. */
  | { is: "partial"; asOf: number }
  /** New and whole: only now an empty place may be called empty. */
  | { is: "whole"; asOf: number };

/** `lateMs`: from when on that source's list counts as old (./sources). Undefined `read`: no source for the country. */
export function tellsOf(read: CountryRead | undefined, lateMs: number, now: number): CountryTells {
  if (!read) return { is: "without" };
  if (!read.readAt) return { is: "silent" };
  // A list that was old already when we got it is as old as it says. A time still to come is a wrong clock, not a newer list.
  const asOf = Math.min(read.readAt, read.madeAt ?? Infinity);
  if (now - asOf > lateMs) return { is: "old", asOf };
  return { is: read.unread || read.undrawn ? "partial" : "whole", asOf };
}

/** Whether a place no warning holds may be told so. `countries`: all that are within reach of it, with their neighbours. */
export const mayCallEmpty = (countries: readonly CountryTells[]): boolean => countries.length > 0 && countries.every((c) => c.is === "whole");
