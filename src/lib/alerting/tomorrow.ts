import type { Forecast } from "../api/forecast-shape";
import { ICE_SAID, isIce, isStorm, someChance } from "../day-chance";
import { isHeavySnow } from "../day-code";
import { translate, type Lang } from "../i18n/core";
import { zoneInUS } from "../us-clocks";
import { clockInZone } from "../us-hours";
import { dayKeyAt } from "./format";

/** What a briefing sent from noon on says of the next day, up to this hour of the place's clock. */
const [NOON, MORNING] = [12, 9];
const LIKELY = 50;
/** So many hours without it, and it comes again. */
const PAUSE = 2;
/** A notification has little room: with a second danger only as long as this. */
const ROOM: Record<string, number> = { en: 62, es: 81 };

/** The gravest first. A name with the milder one's hour stands for both. */
const DANGERS: readonly [what: string, is: (code: number) => boolean, milder?: string][] = [
  ["heavy freezing rain", (c) => c === 57 || c === 67, "freezing rain"],
  ["thunderstorms with hail", (c) => c > 95, "thunderstorms"],
  ["freezing rain", isIce],
  ["heavy snow", isHeavySnow],
  ["thunderstorms", isStorm],
  ["freezing fog", (c) => c === 48],
];
const snows = (c: number) => (c >= 68 && c <= 77) || c === 85 || c === 86;
/** 68 and 69 are both; what freezes and thunder come as rain. */
const rains = (c: number) => c < 70 || !snows(c);
const isWet = (c: number) => c >= 51;

/** The place's offset from UTC (seconds): in the US by where it lies, elsewhere by its zone, and without Intl (Android's background script) by the forecast's own: null for a day its clocks change on. */
function offsetAt(f: Forecast, date: string): ((at: number) => number) | null {
  const zone = f.us ? zoneInUS(f) : undefined;
  if (zone) return (at) => clockInZone(zone, at * 1000).off;
  try {
    const there = new Intl.DateTimeFormat("en-US", { timeZone: f.timezone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    return (at) => {
      const p = Object.fromEntries(there.formatToParts(at * 1000).map((x) => [x.type, Number(x.value)]));
      return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute) / 1000 - Math.floor(at / 60) * 60;
    };
  } catch {
    const { time } = f.daily;
    const k = time.findIndex((x) => dayKeyAt((x + 43_200) * 1000, f.utcOffsetSeconds) === date);
    return time[k + 1] != null && time[k + 1]! - time[k]! !== 86_400 ? null : () => f.utcOffsetSeconds;
  }
}

/** One sentence, its hours still as "{4}": the 12 or 24 hours are the phone's. `dry`: rain or snow, told only where today has none. */
export interface Tomorrow {
  text: string;
  dry?: true;
}

/**
 * What begins between midnight and 9 AM of this day ("2026-12-31"), for a briefing sent the afternoon or evening before, whose
 * own words end at midnight: "Tomorrow: freezing rain from 4 AM." Each danger by its first likely hour, or else as possible.
 * Not what falls already before midnight and goes on; after a pause it comes again. Rain and snow only where they're likely
 * and there's no danger.
 */
export function tomorrowSays(f: Forecast, date: string, lang: Lang): Tomorrow | null {
  const { time, code, precipProb } = f.hourly;
  const off = offsetAt(f, date);
  if (!off) return null;
  // An hour's weather stands at its end.
  const hours = time.slice(0, -1).map((at, i) => {
    const there = at + off(at);
    return { i, date: dayKeyAt(there * 1000, 0), hour: Math.floor((((there % 86_400) + 86_400) % 86_400) / 3600), code: code[i + 1] ?? 0, p: precipProb[i + 1] ?? 100 };
  });
  const midnight = hours.findIndex((h) => h.date === date);
  if (midnight < 0) return null;
  type Hour = (typeof hours)[number];
  const ahead = (h: Hour) => h.date === date && h.hour < MORNING;
  const isSure = (h: Hour) => h.p >= LIKELY || h.code === 48;

  /** The first likely hour of it, or else the first that's possible, of the spells that begin then. */
  const begins = (is: (code: number) => boolean) => {
    const all = hours.filter((h) => is(h.code) && (h.p >= ICE_SAID || h.code === 48));
    const last = all.findLast((h) => h.i < midnight && isSure(h));
    // The spell that falls in the hour before midnight already.
    let on = hours[midnight - 1] && last?.i === midnight - 1 ? last.i : -PAUSE - 1;
    const going = on >= 0;
    const list = all.filter((h) => ahead(h) && !(h.i - on <= PAUSE && (on = h.i) >= 0));
    // Possible since the evening: today's own words have that.
    const since = all.some((h) => h.i < midnight && h.i >= midnight - PAUSE);
    const h = list.find(isSure) ?? (since ? undefined : list.find((x) => x.p >= someChance(f)));
    return h && { hour: h.hour, sure: isSure(h), again: isSure(h) && (going || (!!last && last.hour >= 18 && last.i >= midnight - 6)), code: h.code, i: h.i };
  };
  type Told = { what: string; hour: number; sure: boolean; again: boolean; worse?: { what: string; hour: number } };
  const say = ({ what, worse, ...x }: Told): string => {
    // As today's own words have it: "freezing rain from 1 AM, heavy from 5 AM".
    if (worse) return translate(lang, worse.what === "heavy freezing rain" ? "{first}, heavy from {time}" : "{first}, with hail from {time}", { first: say({ what, ...x }), time: `{${worse.hour}}` });
    const words = x.again ? "{what} again from {time}" : x.sure ? "{what} from {time}" : what.startsWith("thunderstorms") ? `${what} possible from {time}` : "{what} possible from {time}";
    return translate(lang, words, { what: translate(lang, what), time: `{${x.hour}}` });
  };
  const whole = (list: string[]) => translate(lang, "Tomorrow: {what}.", { what: list.join(", ") });

  let found = DANGERS.flatMap(([what, is, milder]): (Told & { milder?: string; i: number })[] => {
    const x = begins(is);
    return x ? [{ what, milder, ...x }] : [];
  });
  // Of one hour the graver name, unless only the milder one is likely; and likely later than the milder one, both in one.
  for (const x of found) {
    const y = found.find((o) => o.what === x.milder);
    if (y && y.i === x.i) found = found.filter((o) => o !== (y.sure && !x.sure ? x : y));
    else if (y?.sure && x.sure && y.i < x.i) found = found.map((o) => (o === x ? { ...y, worse: x } : o)).filter((o) => o !== y);
  }
  // Likely ones first, the gravest of them before the others.
  const [first, second] = [...found.filter((x) => x.sure), ...found.filter((x) => !x.sure)];
  if (first) {
    // The hours as they're longest.
    const fits = (text: string) => text.replace(/\{\d+\}/g, lang === "es" ? "las 12 a. m." : "12 AM").length <= ROOM[lang]!;
    const both = second && whole([first, second].sort((a, b) => a.i - b.i).map(say));
    const one = whole([say(first)]);
    return { text: both && fits(both) ? both : fits(one) ? one : whole([say({ ...first, again: false })]) };
  }
  const wet = begins(isWet);
  if (!wet?.sure || wet.again) return null;
  // Only its hours before 9 AM: thunder at 10 made "rain or snow" of a July rain.
  const rest = hours.slice(wet.i);
  const end = rest.findIndex((h) => !ahead(h) || !isWet(h.code));
  const spell = end < 0 ? rest : rest.slice(0, end);
  const what = !spell.some((h) => snows(h.code)) ? "rain" : spell.some((h) => rains(h.code)) ? "rain or snow" : "snow";
  return { text: whole([say({ ...wet, what })]), dry: true };
}

/** The same behind a briefing at this time: from noon on, by today's day of the place. */
export function tomorrowFor(f: Forecast, now: number, lang: Lang): Tomorrow | null {
  const local = now + f.utcOffsetSeconds * 1000;
  return new Date(local).getUTCHours() < NOON ? null : tomorrowSays(f, dayKeyAt(local + 86_400_000, 0), lang);
}
/** With the hours written out by `clock`. */
export const withHours = (text: string, clock: (hour: number) => string) => text.replace(/\{(\d+)\}/g, (_, hour: string) => clock(Number(hour)));
