/** What only the notification checks need of what was told (./told). */
import { isPast } from "../feeds/true-time";
import type { WeatherAlert } from "../api/types";
import { endsAt, KEEP_MS, type Told, dangerLevel, isOver, namesOf, above, LISTED_TO_THE_END, type Runs, type Spots, type Missing } from "./told";

/**
 * What there is to say now about the events told about at a place, for notifications that are still showing: the event's
 * message among all that are listed there (`alerts`), or null when it's over or has left the place. One that isn't listed
 * and may still go on is left out (`runs`, by `listNow`, the time where the list comes from: on a slow clock, a late
 * bulletin would look taken back). `gone`: it isn't over, only missing from this list (goneForGood).
 */
export function sinceTold(told: Told, alerts: readonly WeatherAlert[], place: string, now: number, runs: Runs = {}, listNow = now): { event: string; level: number; a: WeatherAlert | null; gone: boolean }[] {
  const listed = alerts.map((a) => ({ a, names: namesOf(a, told, place) }));
  const here = `@${place}`;
  return Object.keys(told.ends)
    .filter((k) => k.endsWith(here))
    .flatMap((k) => {
      const event = k.slice(0, -here.length);
      const its = listed.filter((l) => l.names.includes(event)).map((l) => l.a);
      const on = its.filter((a) => !isOver(a, now));
      if (!its.length && !isPast(told.ends[k]!, now) && !LISTED_TO_THE_END.test(event) && isPast(runs[k] ?? 0, listNow)) return [];
      return [{ event, level: told.levels[k] ?? 0, a: on.length ? on.reduce((a, b) => (above(b, a, dangerLevel) > 0 ? b : a)) : null, gone: !its.length && !isPast(told.ends[k]!, now) }];
    });
}
export const spotTold = (spots: Spots, event: string, place: string, here: string) => spots[`${event}@${place}`] ?? here;
const GAP_MS = 60_000;

/**
 * Whether a warning has really left the place, now that the whole list of `listAt` lacks it. One that's cancelled for a
 * part and goes on for the rest comes in two messages, and between them no list has it: it takes a second list, a minute newer.
 */
export function goneForGood(missing: Missing, event: string, place: string, listAt: number): boolean {
  const key = `${event}@${place}`;
  const since = missing[key];
  if (since != null && since >= 0) return listAt - since >= GAP_MS;
  if (since != null && !(listAt > -since)) return false;
  if (Number.isFinite(listAt)) missing[key] = listAt;
  return false;
}

/** Drops what ended long enough ago. */
export function forget(told: Told, now: number, ...others: Record<string, unknown>[]) {
  for (const [k, ends] of Object.entries(told.ends)) if (ends + KEEP_MS < now) delete told.ends[k];
  for (const noted of [told.levels, ...others]) for (const k of Object.keys(noted)) if (!(k in told.ends)) delete noted[k];
}

/** For a message whose warning has an end: it's listed to that end. */
const TO_THE_END = 8.64e15;

/**
 * Notes that from a place's whole list. The weather service's list goes by the warning's end, and by when the message runs
 * out only where there is none: on December 25 and 26, 2026, 213 of 213 with an end stayed on it after they had run out,
 * some for hours, and ten river floods until further notice were off it for up to an hour and a half before the next bulletin.
 */
export function noteRuns(runs: Runs, told: Told, alerts: readonly WeatherAlert[], place: string, now: number) {
  for (const a of alerts) {
    const until = Date.parse(a.expires);
    if (isOver(a, now) || !Number.isFinite(until)) continue;
    const key = `${namesOf(a, told, place)[0]}@${place}`;
    if (told.ends[key] != null) runs[key] = Number.isFinite(endsAt(a)) ? TO_THE_END : until;
  }
}

/** Notes that the list of `listAt` has the warning. One of the NWS's servers can be minutes behind the others: a list from before that isn't missing it. */
export function stillListed(missing: Missing, event: string, place: string, listAt: number) {
  const key = `${event}@${place}`;
  if (!Number.isFinite(listAt)) delete missing[key];
  else if (!(Math.abs(missing[key] ?? 0) > listAt)) missing[key] = -listAt;
}
