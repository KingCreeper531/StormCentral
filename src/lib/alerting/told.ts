/**
 * Which warnings are news: each is told about once per place, and again only when it gets more dangerous. For
 * notifications (engine.ts), for what a screen reader says (opening-tracks.ts), and for the server that wakes phones
 * (server/push/news.ts). Android has the same rules in WarningRules.java, and warning-checks.json holds them all to the
 * same answers: change them together.
 *
 * The NWS sends every update of a warning as a new message, which often doesn't name the earlier ones. What stays the
 * same is the event's number, so a warning is remembered by that, and by the message's id.
 */
import { isPast } from "../feeds/true-time";
import type { WeatherAlert } from "../api/types";

/** Kept this long past the last end known: the message that extends a warning can be missed or late. */
export const KEEP_MS = 48 * 3_600_000;

/** Cancelled, run out or replaced by another warning, or not a real one ("/T.…"). */
const OVER = /^\/(?:[TE]|[A-Z]\.(?:CAN|EXP|UPG))\./;
/** What it does ("NEW", "EXT"…) and the event: office, kind and number. 0000 numbers nothing, and an experimental one ("/X.…") can't be relied on. */
const EVENT = /^\/O\.([A-Z]{3})\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.(?!0000)\d{4})\./;

/** The event line of a message (VTEC, "/O.EXT.KTAE.FF.W.0062.…/"): of several, the first still going. */
export const eventLine = (lines: readonly string[] | undefined) => lines?.find((l) => !OVER.test(l)) ?? lines?.[0];

export type Rang = [level: number, at: number];

/** What was told about: when it ends and how dangerous it was, by event or message id and place ("2026.KTAE.FF.W.0062@home"). */
export interface Told {
  ends: Record<string, number>;
  levels: Record<string, number>;
  /** Flood warnings that were shown with a sound (quiet-floods.ts): how bad it was then, 0 to 2, and when that was. */
  rang?: Record<string, Rang>;
}

/** A warning to tell about, and what to note once it's been told. */
export interface News {
  a: WeatherAlert;
  /** The event, or the message where it has no number. Without the place. */
  event: string;
  place: string;
  ends: number;
  level: number;
}

/**
 * How bad a river flood is, 0 to 2 (major, or a record). Only its WHAT line says that ("Moderate flooding is occurring and
 * major flooding is forecast."): what follows names floods of higher water too, that aren't coming.
 */
export function floodLevel(a: Pick<WeatherAlert, "event" | "description">): 0 | 1 | 2 {
  const what = a.event === "Flood Warning" ? /\* WHAT\.\.\.(.*?)(?= \* |$)/.exec(a.description.toUpperCase().replace(/\s+/g, " "))?.[1] ?? "" : "";
  return /\b(?:MAJOR|RECORD)(?: TO [A-Z]+)? FLOODING/.test(what) ? 2 : /\bMODERATE(?: TO [A-Z]+)? FLOODING/.test(what) ? 1 : 0;
}

/**
 * An emergency by its words only (`onlyNamed`): told as one, but just below a declared one. When that comes, it's news
 * again, with its sound, so no wording that nobody has thought of can silence it.
 */
export const NAMED_ONLY = 2.75;

/**
 * 0 none, 1 tornado observed or a considerable thunderstorm or moderate flooding, 2 PDS or destructive or considerable or
 * major flooding, 3 tornado or flash flood emergency (NAMED_ONLY by its words only). A thunderstorm that may bring a tornado is a half more: that's told
 * about too when it's added later, whatever its wind and hail. Canada's: 1 orange, 2 red.
 */
export function dangerLevel(a: WeatherAlert): number {
  // Canada says it by color. Only for its notifications: `said`.
  if (a.said) return a.severity === "Extreme" ? 2 : a.severity === "Severe" ? 1 : 0;
  const has = (tag: string) => a.tags.includes(tag);
  const emergencies = ["TORNADO EMERGENCY", "FLASH FLOOD EMERGENCY"].filter(has);
  if (emergencies.length) return emergencies.every((tag) => a.onlyNamed?.includes(tag)) ? NAMED_ONLY : 3;
  // A thunderstorm has "destructive" above "considerable", still to be told about.
  const thunderstorm = /thunderstorm/i.test(a.event);
  const level = has("PDS") || has("DESTRUCTIVE") || (has("CONSIDERABLE") && !thunderstorm) ? 2 : has("CONSIDERABLE") || has("OBSERVED") ? 1 : floodLevel(a);
  return level + (has("TORNADO POSSIBLE") ? 0.5 : 0);
}

/** The levels there are, as the notifications' ids have them. */
export const LEVELS = [0, 0.5, 1, 1.5, 2, 2.5, NAMED_ONLY, 3];

/** Hurricane, tropical storm and storm surge warnings never have an end: they're taken back. */
export const NEVER_ENDS = /^(?:Hurricane|Typhoon|Tropical Storm|Storm Surge) (?:Warning|Watch)$/i;
/** An event line that says "no end". Those of storms always have one, so there it's a mistake, and the message's own time counts. */
export const NO_END = /-0{6}T0000Z/;
const OPEN_ENDED = /until\s+further\s+notice/i;

/**
 * Whether it goes on until further notice. Then `expires` is only when the message runs out: the next one comes a few
 * hours later, and read as the warning's end it would sound like the all-clear. On Android `WarningRules.openEnded`.
 */
export function openEnded(a: Partial<Pick<WeatherAlert, "ends" | "headline" | "description" | "event" | "vtec" | "lean" | "source">>): boolean {
  if (a.ends) return false;
  if (OPEN_ENDED.test(a.headline ?? "") || OPEN_ENDED.test(a.description ?? "")) return true;
  if ((a.source ?? "nws") !== "nws") return false;
  // The hazard map's list has neither text nor event line. A flood there has no end only if it really has none.
  return NEVER_ENDS.test(a.event ?? "") || (NO_END.test(a.vtec ?? "") && !LISTED_TO_THE_END.test(a.vtec!)) || (!!a.lean && /^Flood (?:Warning|Advisory)$/.test(a.event ?? ""));
}

/** When it's over, in epoch ms: never by itself (Infinity) until further notice; NaN without a time that can be read. */
export const endsAt = (a: Parameters<typeof openEnded>[0] & Pick<WeatherAlert, "expires">): number => (openEnded(a) ? Infinity : Date.parse(a.ends ?? a.expires));

/** One without an end counts as going on this long after its last message has run out: bulletins can be hours late (four and a half, for a river in Hurricane Ian). */
export const HOLD_MS = 6 * 3_600_000;

/**
 * Until when it's remembered as going on: when it ends, or stops being repeated; until further notice, six hours after
 * its message runs out, or after it was last listed; without a time that can be read, six hours from now.
 */
export function endOf(a: WeatherAlert, now: number): number {
  const end = Date.parse(a.ends ?? a.expires);
  if (!Number.isFinite(end)) return now + HOLD_MS;
  return openEnded(a) ? Math.max(end, now) + HOLD_MS : end;
}

/** Whether it warns of nothing real, or no longer does. */
export const isOver = (a: WeatherAlert, now: number) => (!openEnded(a) && isPast(endOf(a, now), now)) || OVER.test(a.vtec ?? "") || /test message/i.test(a.event);

/**
 * What a message's event goes by: year and number ("2026.KTAE.FF.W.0062"), or the message's id where it has no number.
 * `endsAt`: when an event told about before ends.
 */
export function eventOf(a: WeatherAlert, endsAt: (event: string) => number | undefined): string {
  const [, action, number] = EVENT.exec(a.vtec ?? "") ?? [];
  if (!number) return a.id;
  // Numbers start over every year. In January, one still going since last year has last year's.
  const year = new Date(a.issued ?? a.sent).getUTCFullYear();
  const [event, before] = [`${year}.${number}`, `${year - 1}.${number}`];
  return action !== "NEW" && endsAt(event) == null && (endsAt(before) ?? 0) >= Date.parse(a.sent) ? before : event;
}

/** What a message is known by: its event, itself, and the messages it says it updates. */
export const namesOf = (a: WeatherAlert, told: Told, place: string) => [eventOf(a, (name) => told.ends[`${name}@${place}`]), a.id, ...(a.references ?? [])];

/** Two messages of one event can be out at once: the more dangerous counts, then the newer. */
const above = (a: WeatherAlert, b: WeatherAlert, levelOf: (a: WeatherAlert) => number) => levelOf(a) - levelOf(b) || Date.parse(a.sent) - Date.parse(b.sent);

/**
 * The alerts at a place that are news. For one told about before, its end and danger are brought up to date in `told`
 * whatever comes of it. The news itself is noted with `remember`, once it has been shown.
 */
export function newsFor(told: Told, alerts: readonly WeatherAlert[], place: string, now: number, levelOf = dangerLevel): News[] {
  const news = new Map<string, News>();
  for (const a of alerts) {
    if (isOver(a, now)) continue;
    const names = namesOf(a, told, place);
    const event = names[0]!;
    const known = names.map((name) => `${name}@${place}`).filter((k) => told.ends[k] != null);
    const was = Math.max(-1, ...known.map((k) => told.levels[k] ?? 0));
    const item = { a, event, place, ends: Math.max(endOf(a, now), ...known.map((k) => told.ends[k]!)), level: levelOf(a) };
    if (known.length) remember(told, { ...item, level: was });
    if (item.level <= was) continue;
    const other = news.get(event);
    if (!other || above(a, other.a, levelOf) > 0) news.set(event, item);
  }
  return [...news.values()];
}

/** Listed until they end (tornado, thunderstorm, flash flood..., and all of Canada's). The rest drop off the list when a message runs out, and come back with the next one, hours later at times. */
export const LISTED_TO_THE_END = /^eccc:|\.(?:TO|SV|FF|SQ|MA|EW|DS)\.W\./;

/**
 * Until when the last message about an event stays on the list, by event and place, as `Told`. Missing before that, it was
 * cancelled, replaced or lowered; after that, the next bulletin may only be late.
 */
export type Runs = Record<string, number>;
/** For a message that lasts as long as its warning: nothing has to come after it. */
const TO_THE_END = 8.64e15;

/** Notes that from a place's whole list. */
export function noteRuns(runs: Runs, told: Told, alerts: readonly WeatherAlert[], place: string, now: number) {
  for (const a of alerts) {
    const until = Date.parse(a.expires);
    if (isOver(a, now) || !Number.isFinite(until)) continue;
    const key = `${namesOf(a, told, place)[0]}@${place}`;
    if (told.ends[key] != null) runs[key] = endsAt(a) <= until ? TO_THE_END : until;
  }
}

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

/** Notes that this was told. Its earlier end and danger give way to these. */
export function remember(told: Told, { a, event, place, ends, level }: News) {
  for (const name of [event, a.id]) {
    told.ends[`${name}@${place}`] = ends;
    told.levels[`${name}@${place}`] = level;
  }
}

/**
 * Where a place was when its warning's notification was shown, by event and place, as `Told`. The notification's id has
 * that spot in it: "My location" moves on, and by its new spot the notification couldn't be found again.
 */
export type Spots = Record<string, string>;
export const spotTold = (spots: Spots, event: string, place: string, here: string) => spots[`${event}@${place}`] ?? here;

/**
 * When a list first lacked a warning told about, by event and place, as `Told`: the list's own time, epoch ms. Below zero:
 * none has yet, and those from before that time don't count: a list of that time had the warning, or this device was told
 * of it in another way then.
 */
export type Missing = Record<string, number>;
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

/** Notes that the list of `listAt` has the warning. One of the NWS's servers can be minutes behind the others: a list from before that isn't missing it. */
export function stillListed(missing: Missing, event: string, place: string, listAt: number) {
  const key = `${event}@${place}`;
  if (!Number.isFinite(listAt)) delete missing[key];
  else if (!(Math.abs(missing[key] ?? 0) > listAt)) missing[key] = -listAt;
}

/** The first list without a warning whose notification was taken down for that, by event and the place's spot: a list from before it still has the warning, and that's no news. */
export type Down = Record<string, number>;
export const wasTakenDown = (down: Down, event: string, spot: string, listAt: number) => listAt < (down[`${event}@${spot}`] ?? 0);

/** Drops those no server can be behind by. */
export function forgetDown(down: Down, now: number) {
  for (const [k, at] of Object.entries(down)) if (at + KEEP_MS < now) delete down[k];
}

/** Drops what ended long enough ago. */
export function forget(told: Told, now: number, ...others: Record<string, unknown>[]) {
  for (const [k, ends] of Object.entries(told.ends)) if (ends + KEEP_MS < now) delete told.ends[k];
  for (const noted of [told.levels, ...others]) for (const k of Object.keys(noted)) if (!(k in told.ends)) delete noted[k];
}
