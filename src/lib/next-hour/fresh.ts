/** The little that the page needs of the chance for the next hour (next-hour.ts) before anybody has switched it on. */

export interface NextHourMap {
  /** The newest scan it was made from (ms). It's about the hour after that. */
  time: number;
  cells: Uint8Array;
}

/** A third of its hour is over by then, and storms have changed. */
export const MAX_AGE_MS = 20 * 60_000;
/** A scan can't be from the future; a clock may be a little off. */
const AHEAD_MS = 3 * 60_000;

/** Whether one made from this scan may still be shown. */
export const isFresh = (time: number, now: number) => now - time <= MAX_AGE_MS && time - now <= AHEAD_MS;
