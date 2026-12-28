/** The little of our own radar map (joined.ts) that the page needs before the map is on. Its first load brings this along. */

/**
 * For its first weeks the map is made and scored on the server (mosaic/score.ts), but nobody gets to see it: its switch
 * isn't there, and a setting saved before counts for nothing.
 */
export const OWN_MAP_HIDDEN = true;

/** The layer above NOAA's radar pictures: whoever adds more of those puts them under it. */
export const JOINED_LAYER = "joined-radar";
/** While it is on the map (living/plain-under), the radar draws on an empty picture and not on the map. */
export const UNDER_ALL = "living-under-radar";

/** How old a scan is at `now`, in whole minutes. Null when it comes out as from the future: then the clock is wrong. */
export const ageOf = (time: number, now: number): number | null => (now - time < -30_000 ? null : Math.max(0, Math.round((now - time) / 60_000)));

/** How old the scans are at `now`: the newest's age and the oldest's, or null when there's no telling. */
export function agesOf(times: readonly number[], now: number): { from: number; to: number } | null {
  const from = times.length ? ageOf(Math.max(...times), now) : null;
  return from === null ? null : { from, to: ageOf(Math.min(...times), now)! };
}

/** Echo that was moved by less than this is as good as where the radar saw it: half a mile. */
export const MOVED_KM = 0.8;

/** From this age on a scan may well be wrong about small storms: a third of them grew, shrank or died by then. */
export const OLDER_MS = 6 * 60_000;
