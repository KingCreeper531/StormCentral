/**
 * Getting a position you can trust from the browser or the Android app.
 *
 * Android gives web views the phone's last known fix first, and that fix can
 * be hours old and far away (where location was last used), while a
 * low-accuracy request only uses cell towers and Wi-Fi, which barely update
 * in the country or on a lake. So: ask for GPS, skip fixes that are stale or
 * vague, and wait a little for a current one.
 */


/** A fix older than this is where the phone was, not where it is. */
export const FRESH_MS = 2 * 60_000;
/** Coarser than this is an IP- or tower-level guess, not a position. */
export const VAGUE_M = 10_000;
/** Following you, move at least this far before the location (and its forecast) updates. */
export const MIN_MOVE_KM = 2;

export interface FixQuality {
  /** How old the fix is, in ms (never negative). */
  ageMs: number;
  /** Reported accuracy radius in metres (Infinity when missing). */
  accuracyM: number;
}

export function fixQuality(pos: GeolocationPosition, now: number): FixQuality {
  const acc = pos.coords.accuracy;
  return { ageMs: Math.max(0, now - pos.timestamp), accuracyM: Number.isFinite(acc) && acc > 0 ? acc : Infinity };
}

/** Whether a fix describes where the device is now, closely enough to name the town. */
export function isUsableFix(pos: GeolocationPosition, now: number, maxAgeMs = FRESH_MS, maxAccuracyM = VAGUE_M): boolean {
  const q = fixQuality(pos, now);
  return q.ageMs <= maxAgeMs && q.accuracyM <= maxAccuracyM;
}

export interface FreshPositionOptions {
  /** Give up waiting for a good fix after this long (default 20 s). */
  timeoutMs?: number;
  /** Stop early once a fresh fix is at least this tight (default 100 m). */
  goodAccuracyM?: number;
  /**
   * The town is enough, and soon: takes the best fix a moment after the first usable one, and gives up soon after the
   * device says it can't tell. The time only runs once the person has allowed it, however long they read the question.
   */
  quick?: boolean;
  /** "Position unavailable" is the last word: nothing follows it here (the Linux app). */
  final?: boolean;
  now?: () => number;
}

/** `quick`: the device has this long for its first fix, and this much longer for a better one. */
export const QUICK_FIX_MS = 8_000;
