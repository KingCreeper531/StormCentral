/**
 * What can be said of a country's warnings, in one place: the map's note, a place's page and the page of countries all go
 * by it. "None" is a claim like any other, and needs a list that is new, whole and could all be drawn.
 */
import type { WorldSource } from "./sources";
import type { CountryRead } from "./types";

export type CountryTells =
  /** We don't have warnings for this country. */
  | { is: "without" }
  /** The server has just started and hasn't had its first answer yet, nor a refusal. */
  | { is: "looking" }
  /** We should, and never got them since the server started. */
  | { is: "silent" }
  /** Its last list is this old: what's in it is shown with that time, and that nothing is in it says nothing. `looking`: it's from before the server started, and the first answer since is still on its way. */
  | { is: "old"; asOf: number; looking?: true }
  /** It answers, but its last message is so long ago that nobody can tell whether anyone still warns there. */
  | { is: "quiet"; asOf: number; newestAt: number | null }
  /** New, but not all of it: some couldn't be read, or have no shape that says where. */
  | { is: "partial"; asOf: number; unread: boolean; undrawn: boolean; /** Those without a shape are all for the sea (./types `atSea`). */ sea?: true }
  /** New and whole: only now an empty place may be called empty. */
  | { is: "whole"; asOf: number };

/** `late` and `quiet`: the source's (./sources). Undefined `read`: no source for the country. `looking`: its first answer is still on its way. `kept`: the list is from before the server started, and never new, whatever its age. */
export function tellsOf(read: CountryRead | undefined, { lateMs, quietDays }: Pick<WorldSource, "lateMs" | "quietDays">, now: number, looking = false, kept = false): CountryTells {
  if (!read) return { is: "without" };
  if (!read.readAt) return { is: looking ? "looking" : "silent" };
  // A list that was old already when we got it is as old as it says. A time still to come is a wrong clock, not a newer list.
  const asOf = Math.min(read.readAt, read.madeAt ?? Infinity);
  if (kept || now - asOf > lateMs) return { is: "old", asOf, ...(kept && looking && { looking: true as const }) };
  // With something in it that couldn't be read, not even its time, it's neither empty nor quiet: "partial".
  const noWord = read.newestAt == null && read.unread > 0;
  if (quietDays != null && !noWord && !(now - (read.newestAt ?? -Infinity) < quietDays * 86_400_000)) return { is: "quiet", asOf, newestAt: read.newestAt };
  return read.unread || read.undrawn ? { is: "partial", asOf, unread: read.unread > 0, undrawn: read.undrawn > 0 } : { is: "whole", asOf };
}

/** Whether a place no warning holds may be told so. `countries`: all that are within reach of it, with their neighbours. */
export const mayCallEmpty = (countries: readonly CountryTells[]): boolean => countries.length > 0 && countries.every((c) => c.is === "whole");

const DAY_MS = 86_400_000;
/** Whether an answer of its own is on its way, and it's worth to ask our server again in a moment. */
export const onItsWay = (tells: { is: string; looking?: true }): boolean => tells.is === "looking" || !!tells.looking;

/** Whether a country counts among those we have: not one that never answered, or not for a day. */
export const counts = (c: CountryTells, now: number): boolean => c.is !== "without" && c.is !== "silent" && !(c.is === "old" && now - c.asOf > DAY_MS);
