/**
 * Clock times inside sentences: "3 PM", "noon", "7:45 to 8:15 PM", "15:00",
 * and in Spanish with their article ("las 3 p. m."). Built on `clockIn`, so
 * they follow the 12/24-hour and time zone settings, and name the zone when
 * the place's clock isn't the device's ("3 PM CDT").
 */
import type { PlaceZone } from "../clock";
import type { Translator } from "../i18n/core";
import { clockIn } from "./view";

type Lang = Pick<Translator, "lang" | "locale">;

interface Clock {
  /** "7:45", or "7" on the hour on a 12-hour clock. */
  time: string;
  /** " PM", " p. m." or "" on a 24-hour clock; its spaces never break, so a line can't end between "10" and "PM". */
  half: string;
  /** " CDT", or "" when the place's clock reads like the device's. */
  zone: string;
}

// \s also matches the narrow no-break space newer engines put before "PM".
const CLOCK = /^(\d{1,2}):(\d{2})(\s?(?:AM|PM|[ap]\.\s?m\.))?(\s.+)?$/;

function parts(zone: PlaceZone, at: number, t: Lang): Clock | null {
  const m = CLOCK.exec(clockIn(zone, at, t.locale));
  if (!m) return null;
  const half = (m[3] ?? "").replace(/\s/g, "\u00a0");
  const onTheHour = half !== "" && m[2] === "00";
  return { time: onTheHour ? m[1]! : `${m[1]}:${m[2]}`, half, zone: m[4] ?? "" };
}

/** "noon" and "midnight", in English on a 12-hour clock ("12 PM" is easy to misread). */
function word(c: Clock, t: Lang): string | null {
  if (t.lang !== "en" || c.time !== "12" || !c.half) return null;
  return /p/i.test(c.half) ? "noon" : "midnight";
}

const whole = (c: Clock, t: Lang) => (word(c, t) ?? c.time + c.half) + c.zone;

/** A time on its own: "3 PM", "7:45 PM", "noon", "15:00", "3 PM CDT". */
export function hourIn(zone: PlaceZone, at: number, t: Lang): string {
  const c = parts(zone, at, t);
  return c ? whole(c, t) : clockIn(zone, at, t.locale);
}

/** Spanish clock times take an article: "la 1 p. m.", "las 5:45 p. m.". English is left as it is. */
export const withArticle = (clock: string, t: Lang) => (t.lang === "es" ? `${/^0?1(?!\d)/.test(clock) ? "la" : "las"} ${clock}` : clock);

/** A time after a word such as "by", "until" or "about": like `hourIn`, with its article in Spanish. */
export const atHour = (zone: PlaceZone, at: number, t: Lang) => withArticle(hourIn(zone, at, t), t);

/** A compass word as the side something is on, after a distance: "7 mi west". Spanish says "al oeste" there: "hacia el oeste" would be where it's going. */
export const atSide = (word: string, t: Lang) => (t.lang === "es" ? word.replace(/^el /, "al ") : word);

/** A sentence that ends in a Spanish time has one dot, not two ("Emitido a las 7:21 p.m."). */
export const oneStop = (sentence: string) => sentence.replace(/(\b[ap]\.\s?m\.)\./g, "$1");

/**
 * "7:45 to 8:15 PM", "11 AM to 2 PM", "noon to 3 PM", "19:45 to 20:15"; with
 * `from`, "from 1 to 6 PM". Spanish reads "de 7:45 a 8:15 p. m." either way.
 */
export function hourSpan(zone: PlaceZone, start: number, end: number, t: Translator, { from = false } = {}): string {
  const a = parts(zone, start, t);
  const b = parts(zone, end, t);
  let first = hourIn(zone, start, t);
  if (a && b) {
    const sameHalf = a.half === b.half && !word(a, t) && !word(b, t);
    first = (sameHalf ? a.time : (word(a, t) ?? a.time + a.half)) + (a.zone === b.zone ? "" : a.zone);
  }
  const vars = { start: first, end: hourIn(zone, end, t) };
  return from ? t("from {start} to {end}", vars) : t("{start} to {end}", vars);
}
