/** The little of our own radar map (joined.ts) that the page needs before the map is on. Its first load brings this along. */

/** The layer above NOAA's radar pictures: whoever adds more of those puts them under it. */
export const JOINED_LAYER = "joined-radar";

/** How old a scan is at `now`, in whole minutes. Null when it comes out as from the future: then the clock is wrong. */
export const ageOf = (time: number, now: number): number | null => (now - time < -30_000 ? null : Math.max(0, Math.round((now - time) / 60_000)));

/** How old the scans are at `now`: the newest's age and the oldest's, or null when there's no telling. */
export function agesOf(times: readonly number[], now: number): { from: number; to: number } | null {
  const from = times.length ? ageOf(Math.max(...times), now) : null;
  return from === null ? null : { from, to: ageOf(Math.min(...times), now)! };
}
