/**
 * The warnings of the place that was open last, kept on the device. Phones put an app away within minutes, and one that
 * is opened again where there's no signal knew nothing of the tornado warning it had shown a moment ago.
 *
 * Only a warning is ever shown from it, never that there were none: that says nothing of now.
 */
import type { AlertsResponse } from "./api/types";
import { endOf } from "./alerting/told";
import { clockIsSure, clockOffset, setClock } from "./feeds/true-time";

const KEY = "stormcentral:warnings";

export interface KeptWarnings {
  /** The place's key in the page's own store (hooks/queries: qk.localAlerts). */
  key: string;
  /** Until when it was known to be right, by this device's clock. */
  at: number;
  /** What this device's clock was off by then (feeds/true-time). */
  clock: number;
  data: AlertsResponse;
}

/** Keeps the place's list, in place of the last one: a warning that was cancelled goes with it. `old`: once it's shown the page tells its age (lib/warnings-age), before anybody has failed to answer. */
export function keepWarnings(key: readonly unknown[], at: number, data: AlertsResponse): void {
  try {
    window.localStorage[KEY] = JSON.stringify({ key: `${key}`, at, clock: clockOffset(), data: { ...data, old: 1 } } satisfies KeptWarnings);
  } catch {
    /* Site data is blocked, or there's no room: then a page opened without a signal knows of none. */
  }
}

/**
 * What was kept for a place while something in it is still in effect, or null. (What isn't any more the page leaves out itself.)
 *
 * Without a signal nobody tells the page the time, and until somebody has, no warning ever ends on it (`isPast`): a kept
 * one would say "Take cover now" for hours. So the clock goes by what was known of it when that was kept. Our server's
 * next answer puts it right.
 */
export function readKeptWarnings(key: readonly unknown[], now: number): KeptWarnings | null {
  try {
    const kept = JSON.parse(window.localStorage[KEY]) as KeptWarnings;
    // One from the future: the device's clock was put back since, so nobody knows how old it is.
    if (kept.key !== `${key}` || kept.at > now || !kept.data.alerts.some((a) => endOf(a, now) > now + kept.clock)) return null;
    if (!clockIsSure()) setClock(kept.clock, true);
    return kept;
  } catch {
    return null; // Not there, not whole, or from a version that wrote it another way.
  }
}
