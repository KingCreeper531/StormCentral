/** How severe the Storm Prediction Center thinks a forecast's thunderstorms could be: which of its three days has their hour, and from which level on it's said. */
import type { OutlookFeature, OutlookResponse } from "./api/types";
import { SPC_CATEGORICAL } from "./feeds/parse";
import { geometryContains, type LatLon } from "./geo";

const DAY = 86_400_000;

/**
 * Which day's outlook has this time (ms): 1, 2 or 3, or null before and after those. Counted from when the first day's
 * ends (they run from 12 to 12 UTC): about 6 hours before that the Storm Prediction Center already gives out the next one
 * as day 1, and nothing is left for the hours until then.
 */
export function outlookDay(at: number, firstEnds: number): 1 | 2 | 3 | null {
  const day = Math.floor((at - firstEnds) / DAY) + 2;
  return day === 1 || day === 2 || day === 3 ? day : null;
}

/** Highest categorical risk containing the point. */
export function categoryAt(features: readonly OutlookFeature[], p: LatLon): OutlookFeature | null {
  let best: OutlookFeature | null = null;
  for (const f of features) if ((!best || f.properties.rank > best.properties.rank) && geometryContains(f.geometry, p)) best = f;
  return best;
}

/**
 * The level (1 to 5) and its name, where storms at this time are worth a word: today and tonight from Slight on, on later
 * days from Enhanced, so it doesn't wear out. Null too for an outlook that doesn't reach that time.
 */
export function riskAt(outlook: (OutlookResponse & { expires?: string | null }) | undefined, place: LatLon, at: number, today: boolean): { level: number; name: string } | null {
  const end = Date.parse(outlook?.expires ?? "");
  if (!outlook || !(at < end && at >= end - DAY)) return null;
  const risk = categoryAt(outlook.features, place)?.properties;
  return risk && risk.rank >= SPC_CATEGORICAL[today ? "SLGT" : "ENH"].rank ? { level: risk.rank - 1, name: risk.name } : null;
}
