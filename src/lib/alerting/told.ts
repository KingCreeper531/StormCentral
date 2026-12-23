/**
 * Which warnings are news: each is told about once per place, and again only when it gets more dangerous. For
 * notifications (engine.ts) and for what a screen reader says (opening-tracks.ts). Android has the same rules in
 * WarningRules.java, and warning-checks.json holds both to the same answers: change them together.
 *
 * The NWS sends every update of a warning as a new message, which often doesn't name the earlier ones. What stays the
 * same is the event's number, so a warning is remembered by that, and by the message's id.
 */
import type { WeatherAlert } from "../api/types";

/** Kept this long past the last end known: the message that extends a warning can be missed or late. */
const KEEP_MS = 48 * 3_600_000;

/** Cancelled, run out or replaced by another warning, or not a real one ("/T.…"). */
const OVER = /^\/(?:[TE]|[A-Z]\.(?:CAN|EXP|UPG))\./;
/** What it does ("NEW", "EXT"…) and the event: office, kind and number. 0000 numbers nothing, and an experimental one ("/X.…") can't be relied on. */
const EVENT = /^\/O\.([A-Z]{3})\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.(?!0000)\d{4})\./;

/** The event line of a message (VTEC, "/O.EXT.KTAE.FF.W.0062.…/"): of several, the first still going. */
export const eventLine = (lines: readonly string[] | undefined) => lines?.find((l) => !OVER.test(l)) ?? lines?.[0];

/** What was told about: when it ends and how dangerous it was, by event or message id and place ("2026.KTAE.FF.W.0062@home"). */
export interface Told {
  ends: Record<string, number>;
  levels: Record<string, number>;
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

/** 0 none, 1 tornado observed or a considerable thunderstorm, 2 PDS or destructive or considerable, 3 tornado or flash flood emergency. */
export function dangerLevel(a: WeatherAlert): number {
  if (a.tags.includes("TORNADO EMERGENCY") || a.tags.includes("FLASH FLOOD EMERGENCY")) return 3;
  if (a.tags.includes("PDS") || a.tags.includes("DESTRUCTIVE")) return 2;
  // A thunderstorm has "destructive" above it, still to be told about.
  if (a.tags.includes("CONSIDERABLE")) return /thunderstorm/i.test(a.event) ? 1 : 2;
  return a.tags.includes("OBSERVED") ? 1 : 0;
}

/**
 * The alerts at a place that are news. For one told about before, its end and danger are brought up to date in `told`
 * whatever comes of it. The news itself is noted with `remember`, once it has been shown.
 */
export function newsFor(told: Told, alerts: readonly WeatherAlert[], place: string, now: number, levelOf = dangerLevel): News[] {
  const news = new Map<string, News>();
  for (const a of alerts) {
    const end = Date.parse(a.ends ?? a.expires);
    const ends = Number.isFinite(end) ? end : now + 6 * 3_600_000;
    if (ends <= now || OVER.test(a.vtec ?? "") || /test message/i.test(a.event)) continue;

    const isKnown = (name: string) => told.ends[`${name}@${place}`] != null;
    let event = a.id;
    const [, action, number] = EVENT.exec(a.vtec ?? "") ?? [];
    if (number) {
      // Numbers start over every year. In January, one still going since last year has last year's.
      const year = new Date(a.issued ?? a.sent).getUTCFullYear();
      const before = `${year - 1}.${number}`;
      event = `${year}.${number}`;
      if (action !== "NEW" && !isKnown(event) && (told.ends[`${before}@${place}`] ?? 0) >= Date.parse(a.sent)) event = before;
    }
    const known = [event, a.id, ...(a.references ?? [])].filter(isKnown).map((name) => `${name}@${place}`);
    const was = Math.max(-1, ...known.map((k) => told.levels[k] ?? 0));
    const item = { a, event, place, ends: Math.max(ends, ...known.map((k) => told.ends[k]!)), level: levelOf(a) };
    if (known.length) remember(told, { ...item, level: was });
    if (item.level <= was) continue;
    // Two messages of one event can be out at once: the more dangerous, then the newer.
    const other = news.get(event);
    if (!other || item.level > other.level || (item.level === other.level && Date.parse(a.sent) > Date.parse(other.a.sent))) news.set(event, item);
  }
  return [...news.values()];
}

/** Notes that this was told. Its earlier end and danger give way to these. */
export function remember(told: Told, { a, event, place, ends, level }: News) {
  for (const name of [event, a.id]) {
    told.ends[`${name}@${place}`] = ends;
    told.levels[`${name}@${place}`] = level;
  }
}

/** Drops what ended long enough ago. */
export function forget(told: Told, now: number) {
  for (const [k, ends] of Object.entries(told.ends)) if (ends + KEEP_MS < now) delete told.ends[k];
  for (const k of Object.keys(told.levels)) if (!(k in told.ends)) delete told.levels[k];
}
