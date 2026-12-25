/** What only the notification checks need of what was told (./told). */
import { isPast } from "../feeds/true-time";
import type { WeatherAlert } from "../api/types";
import { KEEP_MS, type Told, dangerLevel, isOver, namesOf, above, type Spots, type Missing } from "./told";

/** Listed until they end (tornado, thunderstorm, flash flood..., and all of Canada's). The rest drop off the list when a message runs out, and come back with the next one, hours later at times. */
const LISTED_TO_THE_END = /^(?:\d+\.\w{4}\.(?:TO|SV|FF|SQ|MA|EW|DS)\.W\.|eccc:)/;

/**
 * What there is to say now about the events told about at a place, for notifications that are still showing: the event's
 * message among all that are listed there (`alerts`), or null when it's over or has left the place. One that isn't listed
 * and may still go on is left out. `gone`: it isn't over, only missing from this list (goneForGood).
 */
export function sinceTold(told: Told, alerts: readonly WeatherAlert[], place: string, now: number): { event: string; level: number; a: WeatherAlert | null; gone: boolean }[] {
  const listed = alerts.map((a) => ({ a, names: namesOf(a, told, place) }));
  const here = `@${place}`;
  return Object.keys(told.ends)
    .filter((k) => k.endsWith(here))
    .flatMap((k) => {
      const event = k.slice(0, -here.length);
      const its = listed.filter((l) => l.names.includes(event)).map((l) => l.a);
      const on = its.filter((a) => !isOver(a, now));
      if (!its.length && !isPast(told.ends[k]!, now) && !LISTED_TO_THE_END.test(event)) return [];
      return [{ event, level: told.levels[k] ?? 0, a: on.length ? on.reduce((a, b) => (above(b, a, dangerLevel) > 0 ? b : a)) : null, gone: !its.length && !isPast(told.ends[k]!, now) }];
    });
}
export const spotTold = (spots: Spots, event: string, place: string, here: string) => spots[`${event}@${place}`] ?? here;

/** Whether the notification is another place's by now: the spot was saved, told about under the same id, and `place` has moved on (`here`). */
export const isAnothers = (spots: Spots, event: string, place: string, here: string) => {
  const spot = spotTold(spots, event, place, here);
  return spot !== here && Object.keys(spots).some((k) => k !== `${event}@${place}` && k.startsWith(`${event}@`) && spots[k] === spot);
};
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
