/**
 * The last places somebody chose in the search, newest first, so that a look at another town isn't the end of one's own.
 * On this device only. Where the phone itself says it is stays out: "Use my current location" leads back there.
 */
import { isSameSpot, type Spot } from "@/lib/same-spot";

export interface RecentPlace extends Spot {
  name: string;
}

const KEY = "stormcentral:recent-places";
/** What's shown is never the place on screen, so one more is kept. */
export const SHOWN = 3;

const isPlace = (p: unknown): p is RecentPlace => {
  const { name, lat, lon, country } = (p ?? {}) as Record<string, unknown>;
  return typeof name === "string" && !!name && Number.isFinite(lat) && Number.isFinite(lon) && (country === undefined || typeof country === "string");
};

export function recentPlaces(): RecentPlace[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter(isPlace) : [];
  } catch {
    return [];
  }
}

/** The place looked at until now, then the one chosen: what somebody had before this was here counts too. */
export function rememberPlaces(before: RecentPlace & { source: string }, chosen?: RecentPlace) {
  const theirs = [...(chosen ? [chosen] : []), ...(before.source === "search" ? [before] : []), ...recentPlaces()];
  const once = theirs.filter((p, i) => theirs.findIndex((q) => isSameSpot(p, q)) === i);
  keep(once.slice(0, SHOWN + 1));
}

function keep(places: RecentPlace[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(places.map(({ name, lat, lon, country }) => ({ name, lat, lon, country }))));
  } catch {
    /* No room: the search works without. */
  }
}

/** Takes one out of the list, or without one all of them, those too that aren't shown just now. Saved places and one's own town are kept elsewhere. */
export function forgetPlaces(one?: Spot): RecentPlace[] {
  keep(one ? recentPlaces().filter((p) => !isSameSpot(p, one)) : []);
  return recentPlaces();
}
