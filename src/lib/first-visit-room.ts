/** Where the first visit's question fits, and what goes with it (shell/place-question). Whether it is asked is in ./first-visit. */
import type { AppLocation } from "@/store/app-store";
import { isExample, type Watching, type Span, type WarningLine } from "./first-visit";

/** They want to be told of the place they selected, and there's none but the example, whose warnings aren't sent to them. */
export const watchesNowhere = (l: Pick<AppLocation, "source">, { places, settings }: Watching, exampleWatched: boolean) => isExample(l) && !exampleWatched && settings.watchCurrent && !places.length;
const meets = (a: Span, b: Span) => a.left < b.right && a.right > b.left;

/** Between the question and what it stands on or under. */
const GAP = 12;

/**
 * How the question is shown so that it covers no warning line: whole, when all of them are above it before anything is
 * scrolled (then none comes under it later either); else as a low bar, and that not while a line passes behind it.
 * `foot` is the lowest it may reach, `bottom` where it ends: above a sheet that has the line.
 */
export function roomForQuestion({ whole, bar, foot, lines }: { whole: Span & { height: number }; bar: Span & { height: number }; foot: number; lines: readonly WarningLine[] }): { as: "whole" | "bar"; shown: boolean; bottom: number } {
  const bottom = Math.min(foot, ...lines.filter((l) => l.fixed && meets(l, whole)).map((l) => l.top - GAP));
  const rest = lines.filter((l) => !l.fixed);
  if (rest.every((l) => !meets(l, whole) || l.bottom + l.scrolled <= bottom - whole.height)) return { as: "whole", shown: true, bottom };
  return { as: "bar", shown: rest.every((l) => !meets(l, bar) || l.bottom <= bottom - bar.height || l.top >= bottom), bottom };
}
