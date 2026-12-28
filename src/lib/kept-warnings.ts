/**
 * The warnings of the place that was open last, kept on the device. Phones put an app away within minutes, and one that
 * is opened again where there's no signal knew nothing of the tornado warning it had shown a moment ago.
 *
 * Only a warning is ever shown from it, never that there were none: that says nothing of now.
 */
import { alsoFor } from "./alerts";
import { endOf, endsAt } from "./alerting/told";
import type { AlertsResponse, WeatherAlert } from "./api/types";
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

/** The place whose list this page has kept last, and which warnings were in it. */
export let keptKey = "";
export let keptAlerts: readonly WeatherAlert[] = [];

/** Keeps the place's list, in place of the last one: a warning that was cancelled goes with it. `old`: once it's shown the page tells its age (lib/warnings-age), before anybody has failed to answer. */
export function keepWarnings(key: readonly unknown[], at: number, data: AlertsResponse): void {
  keptKey = `${key}`;
  keptAlerts = data.alerts;
  // On a full device the saved forecast makes room (app/providers): it comes again by itself, and no warning may be lost for it.
  for (const room of ["", "stormcentral:queries"])
    try {
      delete window.localStorage[room];
      // Nothing in it: taking the older list away, with a warning that may be over, needs no room.
      if (!data.alerts.length) return void delete window.localStorage[KEY];
      window.localStorage[KEY] = JSON.stringify({ key: keptKey, at, clock: clockOffset(), data: { ...data, old: 1 } } satisfies KeptWarnings);
      return;
    } catch {
      /* Site data is blocked, or there's still no room: then a page opened without a signal knows of none. */
    }
}

/**
 * What was kept for a place while something in it is still in effect, or null. (What isn't any more the page leaves out itself.)
 *
 * Without a signal nobody tells the page the time, and until somebody has, no warning ever ends on it (`isPast`): a kept
 * one would say "Take cover now" for hours. So the clock goes by what was known of it when that was kept. Our server's
 * next answer puts it right.
 *
 * Somebody on the road is some way on by then: there the warnings count whose outline holds the new spot (`place`), not
 * those for a whole county, which can't be told without a connection. `elsewhere` says that nobody was asked about it.
 *
 * One "until further notice" goes six hours after its message has run out, or after it was last listed: nobody was there to say that it's over.
 */
export function readKeptWarnings(key: readonly unknown[], place: { lat: number; lon: number }, now: number): KeptWarnings | null {
  try {
    const kept = JSON.parse(window.localStorage[KEY]) as KeptWarnings;
    // One from the future: the device's clock was put back since, so nobody knows how old it is.
    if (kept.at > now) return null;
    const lasts = (a: WeatherAlert) => endOf(a, kept.at) > now + kept.clock;
    kept.data.alerts = kept.data.alerts.filter((a) => Number.isFinite(endsAt(a)) || lasts(a));
    if (kept.key !== `${key}`) {
      const [, , lat, lon] = kept.key.split(",").map(Number);
      kept.data.alerts = kept.data.alerts.filter((a) => alsoFor(a, { lat: lat!, lon: lon! }, place));
      kept.data.partial = kept.data.elsewhere = true;
    }
    if (!kept.data.alerts.some(lasts)) return null;
    if (!clockIsSure()) setClock(kept.clock, true);
    return kept;
  } catch {
    return null; // Not there, not whole, or from a version that wrote it another way.
  }
}
