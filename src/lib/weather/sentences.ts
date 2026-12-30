/**
 * The forecast in sentences: "Dry and sunny all day. 72° by 3 PM.", "Heavy
 * rain 7:45 to 8:15 PM", "70° or warmer from 1 to 6 PM, 58° by 10 PM". Every
 * number comes from the forecast, and a sentence is only written when every
 * hour it speaks for is known. Otherwise the answer is null and the screen
 * shows the plain figures.
 *
 * Days, mornings and "tonight" are the place's own; clock times follow the
 * person's clock settings (lib/clock), like every other time in the app.
 */
import type { Forecast } from "../api/open-meteo";
import { chanceIn, ICE_SAID, isIce, isStorm as isStormCode, NO_CHANCE, SOME_CHANCE, someChance, worksOutDays } from "../day-chance";
import { isHeavySnow } from "../day-code";
import type { Translator } from "../i18n/core";
import { intensityOf, precipKind, SLOT_MS, WET_MM, type RainIntensity } from "./rain-outlook";
import { atHour, oneStop } from "./say-time";
import { CLOUDY, MOSTLY_CLOUDY } from "./sky";
import { hourSpan } from "./say-hours";
import { convertTemp, formatters, type UnitPrefs } from "./units";
import { worse } from "./now-word";
import { dayFmtIn, fmtIn } from "./view";
import { measuredNow } from "./day-view";
import { describeCode } from "./wmo";

export interface Say {
  t: Translator;
  units: UnitPrefs;
  now: number;
  /** The page shows a warning or a storm that the forecast may have missed: no sentence says that it's dry or will be. */
  noDry?: boolean;
  /** The same of the days ahead: a warning of rain or snow is listed, for whenever. */
  noAhead?: boolean;
}

const MIN = 60_000;
export const HOUR = 60 * MIN;
/** A saved forecast older than this isn't put into words. */
export const MAX_AGE_MS = 24 * HOUR;
/** Snowfall (cm in an hour) that counts as snow: as much as `WET_MM` of water. */
const SNOW_CM = 0.07;
/** From this chance on, rain is given a time. */
const LIKELY = 50;
/** A day's total (mm) from which on it's named beside its chance. */
const RAINY_DAY_MM = 0.5;

/* ---------- The place's clock ---------- */

const zoned = new Map<string, Intl.DateTimeFormat | null>();
function zoneFmt(tz: string): Intl.DateTimeFormat | null {
  if (!zoned.has(tz)) {
    let f: Intl.DateTimeFormat | null = null;
    try {
      f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    } catch {
      // An old browser that doesn't know the name: `hourNow` gives up, since clocks would show the device's time.
    }
    zoned.set(tz, f);
  }
  return zoned.get(tz)!;
}

/** The hour and the calendar day at the place, in a zone `hourNow` found usable. */
function local(f: Pick<Forecast, "timezone">, at: number): { h: number; min: number; day: string } {
  const p: Record<string, string> = {};
  for (const { type, value } of zoneFmt(f.timezone)!.formatToParts(at)) p[type] = value;
  return { h: Number(p.hour) % 24, min: Number(p.minute), day: `${p.year}-${p.month}-${p.day}` };
}

/** The place's next midnight; days on which the clocks change are 23 or 25 hours long. */
export function nextMidnight(f: Forecast, at: number): number {
  const { h, min, day } = local(f, at);
  let m = Math.floor(at / MIN) * MIN + (24 * 60 - h * 60 - min) * MIN;
  while (local(f, m).day === day) m += 15 * MIN;
  while (local(f, m - MIN).day !== day) m -= 15 * MIN;
  return m;
}

/** The place's last midnight. */
export function lastMidnight(f: Forecast, at: number): number {
  const { h, min, day } = local(f, at);
  let m = Math.floor(at / MIN) * MIN - (h * 60 + min) * MIN;
  while (local(f, m).day !== day) m += 15 * MIN;
  while (local(f, m - MIN).day === day) m -= 15 * MIN;
  return m;
}

/** `hour` o'clock on the day that starts at `midnight`. */
function clockOn(f: Forecast, midnight: number, hour: number): number {
  const at = midnight + hour * HOUR;
  return at + (hour - local(f, at).h) * HOUR;
}

/* ---------- The hours ---------- */

/** The hour we're in, or -1: the forecast must reach now, be no more than a day old, and be in a time zone the browser knows. */
export function hourNow(f: Forecast, now: number): number {
  if (!(now - f.fetchedAt <= MAX_AGE_MS) || !f.timezone || !zoneFmt(f.timezone)) return -1;
  return f.hourly.time.findIndex((t) => t * 1000 <= now && now < (t + 3600) * 1000);
}

/** Every slot from `from` to `to` (inclusive), or null when an hour is missing between them. */
export function slots(f: Forecast, from: number, to: number): number[] | null {
  const out: number[] = [];
  const time = f.hourly.time;
  for (let i = 0; i < time.length; i++) {
    const at = time[i]! * 1000;
    if (at < from) continue;
    if (at > to) break;
    if (out.length && at - time[i - 1]! * 1000 !== HOUR) return null;
    out.push(i);
  }
  if (!out.length || time[out[0]!]! * 1000 - from >= HOUR || to - time[out.at(-1)!]! * 1000 >= HOUR) return null;
  return out;
}

export const at = (f: Forecast, i: number) => f.hourly.time[i]! * 1000;
export const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** `heavy`: heavy snow, only where it's told as a danger (`dangerOf`). */
type Kind = "rain" | "snow" | "mix" | "freezing" | "storm" | "heavy";
const NOUN: Record<Kind, string> = { rain: "rain", snow: "snow", mix: "rain or snow", freezing: "freezing rain", storm: "thunderstorms", heavy: "heavy snow" };

/** One hour's rain: what falls between `from` and `to`. */
interface Hour {
  i: number;
  from: number;
  to: number;
  /** `maybe`: a chance worth naming, or figures that disagree. */
  state: "dry" | "maybe" | "wet" | "unknown";
  /** The forecast has an amount for it, whatever its chance. */
  falls: boolean;
  chance: number | null;
  /** Of a danger's first hour (`dangersIn`): the chance (%) of all its hours together. */
  own?: number;
}

const WET_SCENES = new Set(["drizzle", "rain", "freezing", "snow", "storm", "hail"]);
const sceneOf = (code: number | null | undefined) => (finite(code) ? describeCode(code).scene : null);

const isStorm = (f: Forecast, h: Hour): boolean => ["storm", "hail"].includes(sceneOf(f.hourly.code[h.i]) ?? "");

/** Each hour's rain is what falls up to its time. */
function hourOf(f: Forecast, i: number): Hour {
  const { precip, precipProb, snowfall, code } = f.hourly;
  const start = at(f, i) - HOUR;
  const mm = precip[i];
  const chance = finite(precipProb[i]) ? precipProb[i]! : null;
  const cm = snowfall[i] ?? 0;
  const falls = (finite(mm) && mm >= WET_MM) || cm >= SNOW_CM;
  let state: Hour["state"];
  if (falls) state = chance == null || chance >= LIKELY ? "wet" : "maybe";
  else if (!finite(mm)) state = "unknown";
  else state = (chance ?? 0) >= someChance(f) || cm > 0 || WET_SCENES.has(sceneOf(code[i]) ?? "") ? "maybe" : "dry";
  return { i, from: start, to: start + HOUR, state, falls, chance };
}

/** The hours that cover `from` to `to` without a gap, or null. */
function hours(f: Forecast, from: number, to: number): Hour[] | null {
  const out = f.hourly.time.map((_, i) => i).map((i) => hourOf(f, i)).filter((h) => h.to > from && h.from < to);
  if (!out.length || out[0]!.from > from || out.at(-1)!.to < to) return null;
  return out.every((h, k) => k === 0 || h.from === out[k - 1]!.to) ? out : null;
}

/** What falls in those hours, from their codes, else from the snowfall and the temperature. */
function kindOf(f: Forecast, list: readonly Pick<Hour, "i">[]): Exclude<Kind, "heavy"> {
  const kinds = new Set<Exclude<Kind, "heavy">>();
  for (const { i } of list) {
    const scene = sceneOf(f.hourly.code[i]);
    // 68: both at once.
    if (f.hourly.code[i] === 68) kinds.add("rain").add("snow");
    else if (scene === "storm" || scene === "hail") kinds.add("storm");
    else if (scene === "freezing" || scene === "snow") kinds.add(scene);
    else if (scene === "rain" || scene === "drizzle") kinds.add("rain");
    else kinds.add((f.hourly.snowfall[i] ?? 0) > 0 ? "snow" : precipKind(f.hourly.temp[i] ?? f.current.temp));
  }
  if (kinds.has("storm")) return "storm";
  if (kinds.has("freezing")) return "freezing";
  return kinds.size === 1 ? [...kinds][0]! : "mix";
}

/** Whether what may fall as of that hour could be snow, by the same rule as the sentences: a cloudy hour near freezing says no word of it itself. */
export const maySnow = (f: Forecast, i: number): boolean => ["snow", "mix"].includes(kindOf(f, [{ i }]));

/** The 15-minute slots from the one we're in, up to the first unknown one or gap; empty without them. */
function quarters(f: Forecast, now: number): { from: number; to: number; mm: number }[] {
  const m = f.minutely15;
  if (!m || !(now - f.fetchedAt <= MAX_AGE_MS)) return [];
  const out: { from: number; to: number; mm: number }[] = [];
  for (let i = 0; i < m.time.length; i++) {
    const to = m.time[i]! * 1000;
    if (to <= now) continue;
    const mm = m.precip[i];
    const from = to - SLOT_MS;
    if (!finite(mm) || (out.length ? out.at(-1)!.to !== from : from > now)) break;
    out.push({ from, to, mm });
  }
  // The page's word says that it falls (lib/weather/now-word): then so do these, as long as they have anything at all.
  if (f.current.falls) for (let k = 0; k < out.length && (k === 0 || out[k]!.mm > 0) && out[k]!.mm < WET_MM; k++) out[k]!.mm = WET_MM;
  return out;
}

/** Whether any 15 minutes between these times are wet, also past an unknown one. */
const wetQuarter = (f: Forecast, from: number, to: number): boolean =>
  !!f.minutely15?.time.some((x, i) => x * 1000 > from && x * 1000 - SLOT_MS < to && (f.minutely15!.precip[i] ?? 0) >= WET_MM);

/** The code of what falls now, as the sky's word has it, and never milder than the hour's thunder or ice; null without a fresh one that's wet. */
function wordNow(f: Forecast, now: number, here: readonly Hour[]): number | null {
  const { code, time } = f.current;
  const word = worse(code != null && code >= 51 && measuredNow(time, now) ? code : null, here[0] ? (f.hourly.code[here[0].i] ?? null) : null);
  return word != null && word >= 51 ? word : null;
}

/** Whether something falls now; null when the figures don't settle it. */
function wetNow(f: Forecast, now: number, list: readonly Hour[]): boolean | null {
  const q = quarters(f, now)[0];
  if (q) return q.mm >= WET_MM;
  const h = list.find((x) => x.from <= now && now < x.to);
  return h?.state === "wet" ? true : h?.state === "dry" ? false : null;
}

/** Whether every hour is dry, and every 15 minutes of them the forecast has. */
const allDry = (f: Forecast, now: number, list: readonly Hour[] | null, end: number): boolean =>
  !!list?.length && list.every((h) => h.state === "dry") && !wetQuarter(f, now, end) && (chanceFrom(f, now, list) ?? 0) < someChance(f);

/**
 * The chance of anything from this time to the end of these hours. Up to midnight it's the figure the day has
 * everywhere else (`withDayChances`). Many hours with a small chance each can add up to a real one.
 */
const chanceFrom = (f: Forecast, from: number, list: readonly Hour[]): number | null => chanceIn(f, list.filter((h) => h.to > from).map((h) => h.i));

/** Whether a flat "no rain" or "dry" is fair: nothing in these dry hours, nor all of them together, has a chance of `NO_CHANCE` or more. */
const flat = (f: Forecast, now: number, list: readonly Hour[]): boolean => list.every((h) => h.state === "dry" && (h.chance ?? 0) < NO_CHANCE) && (chanceFrom(f, now, list) ?? 0) < NO_CHANCE;

/** The hours to name what may fall after: those that aren't dry, else the likeliest. Not one with a small chance beside a far likelier one. */
function riskyOf(list: readonly Hour[]): Hour[] {
  const top = Math.max(...list.map((h) => h.chance ?? 0));
  const risky = list.filter((h) => h.state !== "dry" && (h.chance ?? top) >= Math.min(SOME_CHANCE, top / 2));
  return risky.length ? risky : list.filter((h) => (h.chance ?? 0) === top);
}

/* ---------- Temperatures ---------- */

const degrees = (c: number, units: UnitPrefs) => Math.round(convertTemp(c, units.temp)) + 0;

/** The thermometer now, when the reading is recent. */
function readingNow(f: Forecast, now: number): number | null {
  return Math.abs(now - f.current.time * 1000) <= HOUR && finite(f.current.temp) ? f.current.temp : null;
}

/** Hours of a day that can be missing before its high, and how far its warmest hour stays below that, °C. */
const [MORNING_H, SHORT_C] = [9, 2];

/**
 * The warmest (or coldest) of these hours; when no other hour of its day goes further, the day's own high (or low). In the
 * last three hours before it the hour is a little short of that (lib/us-mix), and the day's figure stands right below.
 * Where the hours of the day don't go back to midnight (the weather service's own grid begins this morning), the day's low
 * may be last night's, and its high one that has been: those aren't still to come.
 */
function extremeOf(f: Forecast, list: readonly number[], warm: boolean): number {
  const best = warm ? Math.max : Math.min;
  const value = best(...list.map((i) => f.hourly.temp[i]!));
  const time = f.hourly.time[list.find((i) => f.hourly.temp[i] === value)!]!;
  const { time: days, tMax, tMin } = f.daily;
  const k = days.findLastIndex((t) => t <= time);
  const figure = (warm ? tMax : tMin)[k];
  if (!finite(figure)) return value;
  const end = days[k + 1] ?? days[k]! + 86_400;
  const day = f.hourly.temp.filter((c, i) => finite(c) && f.hourly.time[i]! >= days[k]! && f.hourly.time[i]! < end) as number[];
  const gone = Math.round((end - days[k]!) / 3600) - day.length;
  // From the morning on they have the day's high, but not one far above it, which was a warm front's at midnight.
  if (gone > 0 && !(warm && gone <= MORNING_H && figure - value <= SHORT_C)) return value;
  return best(...day) === value ? best(figure, value) : value;
}

/** "72° by 3 PM": the warmest still to come, else "Down to 58° by 10 PM"; null when it hardly changes or an hour is missing. */
function peakOrLow(f: Forecast, say: Say, end: number, night: boolean): string | null {
  const { t, units, now } = say;
  const i0 = hourNow(f, now);
  // Midnight's own reading is the next day's, as in the high and low below.
  const list = i0 < 0 ? null : slots(f, at(f, i0), night ? end : end - 1);
  if (!list || list.length < 3) return null;
  const temps = list.map((i) => f.hourly.temp[i]);
  if (!temps.every(finite)) return null;
  const deg = temps.map((c) => degrees(c, units));
  const reading = readingNow(f, now);
  const here = [deg[0]!, ...(reading == null ? [] : [degrees(reading, units)])];
  const fmt = formatters(units);
  // The first hour that has it. Not where the day's figure goes further: that is the day of the hour which goes furthest,
  // and "Down to 30° by 11 PM" had the next morning's low.
  const line = (k: number, warm: boolean) => {
    const c = extremeOf(f, list, warm);
    return { temp: fmt.temp(c), time: atHour(f.timezone, at(f, list[degrees(c, units) === deg[k] ? k : temps.indexOf((warm ? Math.max : Math.min)(...temps))]!), t) };
  };
  const top = Math.max(...deg);
  // Where it hardly gets warmer, the fall below freezing is what matters, and it's the same however the thermometer wavers.
  const ice = units.temp === "F" ? 32 : 0;
  const cold = deg.findIndex((d) => d < ice);
  // Only when it stays there: a fall that comes and goes has its low instead.
  if (!night && cold > 0 && deg.slice(cold).every((d) => d < ice) && Math.min(...here) >= ice && top - Math.min(...here) < (units.temp === "F" ? 5 : 3)) {
    const from = atHour(f.timezone, at(f, list[cold]!), t);
    const least = deg.indexOf(Math.min(...deg));
    return oneStop(deg[least]! < ice - (units.temp === "F" ? 15 : 8) ? t("Below freezing from {from}, down to {temp} by {time}.", { from, ...line(least, false) }) : t("Below freezing from {time}.", { time: from }));
  }
  if (!night && top > Math.max(...here)) return oneStop(t("{temp} by {time}.", line(deg.indexOf(top), true)));
  const low = Math.min(...deg);
  if (low < Math.min(...here)) return oneStop(t("Down to {temp} by {time}.", line(deg.indexOf(low), false)));
  return null;
}

/* ---------- Quiet day ---------- */

type Sky = "sunny" | "mostly" | "partly" | "gray" | "cloudy" | null;

/** The sky over these slots in one word, or null when it changes too much, or a code is missing. */
function skyOf(f: Forecast, list: readonly number[]): Sky {
  const codes = list.map((i) => f.hourly.code[i]);
  if (codes.length < 3 || !codes.every(finite)) return null;
  const share = (is: (c: number) => boolean) => codes.filter(is).length / codes.length;
  const over = share((c) => c === CLOUDY);
  const gray = share((c) => c === MOSTLY_CLOUDY) + over;
  if (gray === 1) return over >= 0.6 ? "cloudy" : "gray";
  if (over || !codes.every((c) => c <= MOSTLY_CLOUDY)) return null;
  const clear = share((c) => c <= 1);
  // "Mostly cloudy" now, by an airport nearby, and "mostly sunny" for the rest of the day read as two skies.
  if (clear >= 0.6 && f.current.code === MOSTLY_CLOUDY) return null;
  return clear === 1 ? "sunny" : clear >= 0.6 ? "mostly" : gray >= 0.6 ? "gray" : "partly";
}

/** The part of the day a sentence speaks for: to midnight, or from the evening on to 6 AM. */
function period(f: Forecast, now: number): { night: boolean; morning: boolean; end: number } {
  const { h } = local(f, now);
  const midnight = nextMidnight(f, now);
  if (h < 4) return { night: true, morning: false, end: clockOn(f, lastMidnight(f, now), 6) };
  if (h >= 18) return { night: true, morning: false, end: clockOn(f, midnight, 6) };
  return { night: false, morning: h < 11, end: midnight };
}

/** From noon to the evening's end the heading looks on for dangers, up to this time: 9 AM. Null in the morning, which has its own day before it. */
function nineAM(f: Forecast, now: number): number | null {
  const { h } = local(f, now);
  return h < 4 ? clockOn(f, lastMidnight(f, now), 9) : h < 12 ? null : clockOn(f, nextMidnight(f, now), 9);
}

const SKY: Record<Exclude<Sky, null>, readonly [day: string, night: string]> = { sunny: ["Sunny", "Clear"], mostly: ["Mostly sunny", "Mostly clear"], partly: ["Partly sunny", "Partly cloudy"], gray: ["Mostly cloudy", "Mostly cloudy"], cloudy: ["Cloudy", "Cloudy"] };
/** All day, for the rest of it, and tonight. */
const DRY: Record<Exclude<Sky, null>, readonly [day: string, rest: string, night: string]> = {
  sunny: ["Dry and sunny all day.", "Dry and sunny for the rest of the day.", "Dry and clear tonight."],
  mostly: ["Dry and mostly sunny all day.", "Dry and mostly sunny for the rest of the day.", "Dry and mostly clear tonight."],
  partly: ["Dry and partly sunny all day.", "Dry and partly sunny for the rest of the day.", "Dry tonight."],
  gray: ["Dry and mostly cloudy all day.", "Dry and mostly cloudy for the rest of the day.", "Dry and mostly cloudy tonight."],
  cloudy: ["Dry and cloudy all day.", "Dry and cloudy for the rest of the day.", "Dry and cloudy tonight."],
};
/** "Mostly sunny, little chance of rain today.": where "dry" would be more than the forecast says. */
function littleSentence(f: Forecast, { t, now, noDry }: Say, night: boolean, morning: boolean, end: number, list: readonly Hour[]): string {
  // Thunder keeps its name at a small chance (lib/day-chance).
  if (list.some((h) => isStorm(f, h))) return t(noDry ? (night ? "Thunderstorms possible tonight." : morning ? "Thunderstorms possible today." : "Thunderstorms possible for the rest of the day.") : night ? "Thunderstorms possible, little chance of rain tonight." : morning ? "Thunderstorms possible, little chance of rain today." : "Thunderstorms possible, little chance of rain for the rest of the day.");
  if (noDry) return "";
  const all = slots(f, at(f, hourNow(f, now)), end) ?? [];
  const sky = skyOf(f, night ? all : all.filter((i) => f.hourly.isDay[i] === 1));
  const vars = { sky: sky ? t(SKY[sky][night ? 1 : 0]) : "", what: t(NOUN[kindOf(f, riskyOf(list))]) };
  if (night) return sky ? t("{sky}, little chance of {what} tonight.", vars) : t("Little chance of {what} tonight.", vars);
  if (morning) return sky ? t("{sky}, little chance of {what} today.", vars) : t("Little chance of {what} today.", vars);
  return sky ? t("{sky}, little chance of {what} for the rest of the day.", vars) : t("Little chance of {what} for the rest of the day.", vars);
}

function drySentence(f: Forecast, say: Say, night: boolean, morning: boolean, end: number): string {
  const { t, now } = say;
  const from = at(f, hourNow(f, now));
  if (night) {
    const sky = skyOf(f, slots(f, from, end) ?? []);
    return t(sky ? DRY[sky][2] : "Dry tonight.");
  }
  const light = (since: number): Sky => {
    const list = slots(f, since, end);
    return list?.every((i) => f.hourly.isDay[i] != null) ? skyOf(f, list.filter((i) => f.hourly.isDay[i] === 1)) : null;
  };
  const midnight = lastMidnight(f, now);
  if (morning && allDry(f, now, hours(f, midnight, end), end)) {
    const sky = light(midnight);
    if (sky) return t(DRY[sky][0]);
    if (!light(from)) return t("Dry all day.");
  }
  const sky = light(from);
  return t(sky ? DRY[sky][1] : "Dry for the rest of the day.");
}

function chanceSentence(p: number, what: string, night: boolean, morning: boolean, t: Translator): string {
  const vars = { p: Math.round(p), what };
  if (night) return t("{p}% chance of {what} tonight.", vars);
  return morning ? t("{p}% chance of {what} today.", vars) : t("{p}% chance of {what} for the rest of the day.", vars);
}

const isLikely = (h: Hour) => (h.chance ?? 100) >= LIKELY;
/** What falls in an hour, or in several from the first on; `heavy` for heavy snow that's likely. */
const dangerOf = (f: Forecast, ...list: Hour[]): Kind => {
  const kind = kindOf(f, list);
  return kind === "snow" && list.some((h) => isLikely(h) && isHeavySnow(f.hourly.code[h.i] ?? 0)) ? "heavy" : kind;
};

/**
 * Thunder, ice from `ICE_SAID` on and likely heavy snow, in these hours that `lead` isn't: of each the first hour that's
 * likely, or without one the first. One that has begun already only when there's no such one to come.
 */
const dangersIn = (f: Forecast, now: number, list: readonly Hour[], lead: Kind | null): Hour[] =>
  (["storm", "freezing", "heavy"] as const)
    .flatMap((k) => {
      const all = k === lead ? [] : list.filter((h) => dangerOf(f, h) === k && (k === "storm" || (h.chance ?? 100) >= ICE_SAID));
      const own = chanceIn(f, all.map((h) => h.i)) ?? 100;
      const ahead = all.filter((h) => h.from > now);
      const first = ahead.find(isLikely) ?? all.find(isLikely) ?? (own < LIKELY ? all : ahead)[0];
      return first ? { ...first, own } : [];
    })
    .sort((a, b) => a.from - b.from);

const isDangerKind = (k: Kind) => k === "storm" || k === "freezing" || k === "heavy";
const upper = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
/**
 * "4 AM", or "4 AM Tuesday" where the hour alone would be taken for today's: one long rain counts as a whole, also past
 * midnight, and at 6 AM "heavy snow from 4 AM" was read as over already. In the evening the night's own hours need no day.
 */
const hourAhead = (f: Forecast, now: number, at: number, t: Translator): string =>
  atHour(f.timezone, at, t) + (at <= Math.max(nextMidnight(f, now), period(f, now).end) ? "" : `${t.lang === "es" ? " del" : ""} ${fmtIn(f.timezone, { weekday: "long" }, t.locale).format(at)}`);

/** Only dangers are said when they're unlikely. Whole sentences, for the Spanish "posibles" and "posible". */
const possible = (kind: Kind, time: string, t: Translator) => t(kind === "storm" ? "thunderstorms possible from {time}" : kind === "heavy" ? "heavy snow possible from {time}" : "freezing rain possible from {time}", { time });

/** `time`: the hour as it's said; `more`: whether it comes again, where the sentence knows. */
function fromThen(f: Forecast, now: number, h: Hour, t: Translator, time = hourAhead(f, now, h.from, t), more?: boolean): string {
  const kind = dangerOf(f, h);
  // In the hour we're in, while the sky and the 15 minutes don't have it: no time that's past, and nothing certain.
  if (h.from <= now) return t(kind === "storm" ? "thunderstorms possible" : kind === "heavy" ? "heavy snow possible" : "freezing rain possible");
  // Behind "Freezing rain at Millbrook airport, 40 min ago." it comes again.
  const { reported } = f.current;
  const again = more ?? (kind === "freezing" && ((!!f.current.falls && isIce(f.current.code ?? 0)) || (!!reported && now <= reported.named && /^Freezing rain/.test(reported.what))));
  if (isLikely(h)) return t(again ? "{what} again from {time}" : "{what} from {time}", { what: t(NOUN[kind]), time });
  // No hour of it is likely, all of them together are: "80% chance of freezing rain" is neither certain nor just "possible".
  if ((h.own ?? 0) >= LIKELY) return t("{p}% chance of {what} from {time}", { p: Math.round(h.own!), what: t(NOUN[kind]), time });
  return possible(kind, time, t);
}

/**
 * "Freezing rain from 3 PM, 99% chance of rain from about 9 AM.": the dangers first, each with its own time. With large text
 * the end of a long heading is below the first screen. What's now a danger itself (`led`) stays before them.
 */
function withDangers(text: string, f: Forecast, now: number, then: readonly Hour[], t: Translator, led = false): string {
  if (!then.length) return text;
  const own = text.replace(/\.$/, "");
  const dangers = then.map((h) => fromThen(f, now, h, t));
  return `${(led ? [own, ...dangers] : [upper(dangers[0]!), ...dangers.slice(1), lower(own)]).join(", ")}.`;
}

/** Whether a danger stands first itself: not after one that comes before it. */
const leads = (rain: FirstRain) => rain.then[0] === rain.turn || (isDangerKind(rain.kind) && !rain.then.some((h) => h.from < rain.at));

interface FirstRain {
  at: number;
  kind: Kind;
  /** The first hours of thunder, of ice and of heavy snow, where it isn't that itself. */
  then: Hour[];
  /** That is only the hour from which the rain is snow; behind dangers it's the last of them. */
  turn?: Hour;
}

/**
 * The hour from which what falls as `kind` turns to the other. Both at once count from the second such hour on: "snow from
 * 8 AM" was one mixed hour in a day of rain. Not where it snows now, for two hours or more again after it, for no fewer
 * than it rains, and to the end: "Snow now, rain from 3 PM" read as the snow's end. Nor
 * beside heavy snow to come (`dangers`), which is the turn itself, or two dangers: then the harmless one has no room.
 */
const turnOf = (f: Forecast, kind: Kind, later: readonly Hour[], dangers: readonly Hour[] = []): Hour | undefined => {
  const snows = kind === "snow";
  if (dangers.length > 1 || dangers.some((h) => snows || dangerOf(f, h) === "heavy")) return undefined;
  const kinds = later.map((h) => h.state === "wet" && kindOf(f, [h]));
  const k = kinds.findIndex((x, i) => x === (snows ? "rain" : "snow") || (x === "mix" && (kinds[i + 1] || kind) !== kind));
  const after = kinds.slice(k).filter(Boolean);
  const back = after.filter((x) => x === kind).length;
  return snows && back > 1 && back >= after.length - back && after.at(-1) === kind ? undefined : later[k];
};

/** The first thing to fall, and when it starts. */
function firstRain(f: Forecast, now: number, list: readonly Hour[], end: number): FirstRain | null {
  const k = list.findIndex((h) => h.state === "wet");
  const q = quarters(f, now).find((x) => x.mm >= WET_MM && x.from < end);
  const hour = k < 0 ? null : list[k]!;
  const quarter = q && (!hour || q.from < hour.to) ? list.filter((h) => h.from < q.to && h.to > q.from) : [];
  // 15-minute figures come without a chance. Ice or thunder that's unlikely by its hours isn't the first thing for sure: it's named as possible.
  const over = isDangerKind(dangerOf(f, ...quarter)) && !quarter.some(isLikely) ? [] : quarter;
  if (!over.length && (!hour || list.slice(0, k).some((h) => h.state === "unknown"))) return null;
  const start = over.length ? over : [hour!];
  // All of this rain, also past the end of the period.
  const run = [...start];
  for (let i = start.at(-1)!.i + 1; i < f.hourly.time.length; i++) {
    const h = hourOf(f, i);
    if (h.state !== "wet" || h.from !== run.at(-1)!.to) break;
    run.push(h);
  }
  const turns = run.findIndex((h, i) => i >= start.length && dangersIn(f, now, [h], dangerOf(f, ...start)).length > 0);
  const kind = dangerOf(f, ...start) === "heavy" ? "heavy" : kindOf(f, over.length ? over : turns < 0 ? run : run.slice(0, turns));
  // Dangers count in the whole period, also after a pause.
  const later = [...(turns < 0 ? [] : run.slice(turns)), ...list.filter((h) => h.to > start.at(-1)!.to || h.to <= start[0]!.from)].sort((a, b) => a.from - b.from);
  const then = dangersIn(f, now, later, kind);
  // "Rain from about noon" hid the snow of the nine hours from 2 PM on.
  const turn = kind === "rain" ? turnOf(f, kind, later, then) : undefined;
  if (turn) then.push(turn);
  return { at: over.length ? q!.from : hour!.from, kind, then, turn };
}

/** Whether hours before this rain add this much (%) to the chance: "92% from about 11 PM" was 54% from then on. */
const SOONER = 10;
function maySooner(f: Forecast, now: number, at: number, list: readonly Hour[]): boolean {
  const [all, then] = [chanceFrom(f, now, list), chanceFrom(f, at, list)];
  return all != null && then != null && all - then >= SOONER;
}

/** Whether 15-minute figures have this rain: they come without a chance. */
const byQuarters = (f: Forecast, now: number, at: number) => quarters(f, now).some((x) => x.mm >= WET_MM && x.from === at);

/**
 * "70% chance of rain from about 4 PM.": the chance from that hour on, said before the time. After it ("rain from about
 * 4 PM, 70% chance") it was read as that one hour's, which has a smaller one of its own. The day's figure can be a few
 * points higher, for the hours before; when it's more than a few, no time is named (`maySooner`). Null while 15-minute
 * figures have the rain, which come without a chance, or when the hours have none; and for ice, thunder or heavy snow
 * when a good part of it belongs to what else falls.
 */
function startsAbout(f: Forecast, { t, now }: Say, rain: FirstRain, list: readonly Hour[]): string | null {
  const p = byQuarters(f, now, rain.at) ? null : chanceFrom(f, rain.at, list);
  const own = isDangerKind(rain.kind) ? chanceFrom(f, rain.at, list.filter((h) => kindOf(f, [h]) === (rain.kind === "heavy" ? "snow" : rain.kind))) : p;
  // "0% chance of heavy snow" where nobody knows that hour's: without a figure.
  if (p != null && isDangerKind(rain.kind) && p < someChance(f)) return withDangers(`${upper(possible(rain.kind, atHour(f.timezone, rain.at, t), t))}.`, f, now, rain.then, t, leads(rain));
  return p == null || p - (own ?? 0) >= SOONER ? null : withDangers(t("{p}% chance of {what} from about {time}.", { p: Math.round(p), what: t(NOUN[rain.kind]), time: atHour(f.timezone, rain.at, t) }), f, now, rain.then, t, leads(rain));
}

/**
 * "70% chance of rain today." by `say`. Ice or thunder with a clearly smaller chance than all of it doesn't lend it its name:
 * "Freezing rain possible from 8 AM, 70% chance of rain today." What isn't its name is named beside it, and all of them with
 * their times when the 15-minute figures have them.
 */
function chanceOfAll(f: Forecast, now: number, list: readonly Hour[], chance: number, t: Translator, say: (what: string) => string): string {
  const risky = riskyOf(list);
  const [rest, icy] = [false, true].map((x) => risky.filter((h) => ["storm", "freezing"].includes(kindOf(f, [h])) === x)) as [Hour[], Hour[]];
  const apart = rest.length > 0 && chance - (chanceIn(f, icy.map((h) => h.i)) ?? 0) >= SOONER;
  const kind = kindOf(f, apart ? rest : risky);
  const wet = quarters(f, now).filter((x) => x.mm >= WET_MM);
  const soon = !apart && isDangerKind(kind) && wet.length > 0;
  // Of each that counts its first hour, also a less likely one; ice, and what the 15-minute figures have already, always.
  const named = risky.map((h) => dangerOf(f, h));
  const counts = (h: Hour) => named.includes(dangerOf(f, h)) || kindOf(f, [h]) === "freezing" || wet.some((x) => x.from < h.to && x.to > h.from);
  const dangers = dangersIn(f, now, list.filter(counts), apart || soon ? null : kind);
  return soon && dangers.length ? upper(`${dangers.map((h) => fromThen(f, now, h, t)).join(", ")}.`) : withDangers(say(t(NOUN[kind])), f, now, dangers, t);
}

/** So many letters of a heading with ice, thunder or heavy snow in it are five lines on a phone 320 pixels wide. */
const ROOM = 110;

/** An airport near by had rain or snow within 75 minutes, though the forecast has none yet: beside a dry forecast some fell at the place in 41 to 54 of 100 cases. So "from about 9 AM" isn't ours to say. */
const mayFallNow = (f: Forecast): boolean => !!f.current.reported?.near;
/** What the forecast has for later, without its beginning: "100% chance of rain today.", or "Rain today." where it has no chance for it. */
function sometime(f: Forecast, now: number, list: readonly Hour[], rain: FirstRain, night: boolean, morning: boolean, t: Translator): string {
  const chance = chanceFrom(f, now, list) ?? 0;
  const sure = chance >= someChance(f);
  if (sure && isDangerKind(rain.kind)) return chanceOfAll(f, now, list, chance, t, (what) => chanceSentence(chance, what, night, morning, t));
  const text = sure ? chanceSentence(chance, t(NOUN[rain.kind]), night, morning, t) : t(night ? "{what} tonight." : "{what} today.", { what: upper(t(NOUN[rain.kind])) });
  return withDangers(text, f, now, rain.then, t, leads(rain));
}

/** So long without a danger, and it comes again: an hour's lower chance is no pause. */
const PAUSE = 2 * HOUR;
/**
 * The first hour likely to have this danger. `known`: it's said or falls already; then only of a spell that begins after
 * this time (ms) and a real pause, however small the chance of the hours before it.
 */
function dangerAhead(f: Forecast, now: number, list: readonly Hour[], kind: Kind, known: number | null, falls = false): Hour | undefined {
  // Heavy snow that isn't likely is plain snow by `dangerOf`, but no pause of it.
  const all = list.filter((h) => (kind === "heavy" ? isHeavySnow(f.hourly.code[h.i] ?? 0) : dangerOf(f, h) === kind) && (h.chance ?? 100) >= ICE_SAID);
  const k = known == null ? 0 : all.findIndex((h, i) => h.from >= known && (i || falls) && h.from - (all[i - 1]?.to ?? now) >= PAUSE);
  return k < 0 ? undefined : all.slice(k).find((h) => h.from > now && isLikely(h));
}
/** Whether ice falls now, by the sky's word or by the hour we're in. */
function iceNow(f: Forecast, now: number): boolean {
  const here = hours(f, now, now + 1) ?? [];
  return isIce((f.current.falls && f.current.code) || (wetNow(f, now, here) && wordNow(f, now, here)) || 0);
}
/** "Thunderstorm" and "thunderstorms" are one. */
const plainly = (text: string) => text.toLowerCase().replace(/s\b/g, "");

/** So many letters for two dangers, without the temperature, and behind an airport's report; Spanish has 20 more. */
const [ROOM_TWO, ROOM_REPORT] = [140, 160];
/** A danger said with a small chance is added as likely when an hour after it has so much more (%): 48% tonight hid 90% from 7 AM, and 49% to 50% is one spell. */
const FAR_MORE = 25;

/**
 * The heading with what it doesn't say itself behind it: each danger likely before 9 AM, and where the night is dry,
 * the rain or snow that begins by then. Whether it says one is read from its own words. `full`: no room for the temperature.
 */
function withUnsaid(f: Forecast, { t, now }: Say, said: string, there: string | null, dry: boolean): { text: string; more: boolean; full: boolean } {
  const nine = nineAM(f, now);
  const list = nine && hours(f, now, nine);
  const none = { text: said, more: false, full: false };
  if (!list) return none;
  const { night, end } = period(f, now);
  const here = list[0]!;
  const [today, later] = [list.filter((h) => h.from < end), list.filter((h) => h.from >= end)];
  /** Without the airport's report before it. */
  const own = there && said.startsWith(there) ? said.slice(there.length).trim() : said;
  /** Those it has for certain, or at 50% and more: they come again. */
  const again = new Set<Hour>();
  /** Those it has with a smaller figure. */
  const likely = new Set<Hour>();
  // The gravest first.
  const dangers = (["freezing", "heavy", "storm"] as const).flatMap((kind) => {
    const is = (h: Hour) => dangerOf(f, h) === kind;
    const word = plainly(t(NOUN[kind]));
    const names = (text: string | null) => !!text && plainly(text).includes(word);
    const known = names(said);
    const falls = (kind === "freezing" && iceNow(f, now)) || names(there) || (known && kind === "storm" && !!f.current.falls && isStormCode(f.current.code)) || (here.from <= now && is(here) && isLikely(here));
    // Said, but with a small chance alone.
    const small = known && !falls ? chanceIn(f, today.filter(is).map((h) => h.i)) : null;
    const little = small != null && small < LIKELY && !today.some((h) => is(h) && isLikely(h)) && later.some((h) => is(h) && (h.chance ?? 100) >= small + FAR_MORE);
    const h = dangerAhead(f, now, list, kind, falls || (known && !little) ? end : null, falls);
    if (!h || (known && said.includes(atHour(f.timezone, h.from, t)))) return [];
    // Freezing drizzle that falls now is that ice.
    const drizzle = falls && kind === "freezing" && plainly(said).includes(plainly(t("Freezing drizzle")));
    if (known || drizzle) {
      // By the figure that's printed, which is that of all hours: "80% chance tonight, likely from 7 AM" contradicts itself.
      const part = own.split(", ").find((x) => names(x)) ?? there?.split(/, |\. /).find((x) => names(x)) ?? "";
      const p = /(\d+)\s?%/.exec(part)?.[1];
      if (p ? +p >= LIKELY && !little : !/possible|posible|^little|^poca/i.test(part)) again.add(h);
      else if (p && +p < LIKELY) likely.add(h);
    }
    return [h];
  });
  // By day only before a danger that's added: "Dry for the rest of the day, thunderstorms from 8 AM" hid the rain from 5 AM on.
  const first = dry ? later.find((h) => h.state === "wet") : undefined;
  const all = first && !isDangerKind(dangerOf(f, first)) && (night || dangers.some((h) => h.from > first.from)) ? [...dangers, first] : dangers;
  const [gravest] = all;
  if (!gravest) return none;
  const text = (some: readonly Hour[]) => {
    let day = night;
    const words = [...some].sort((a, b) => a.from - b.from).map((h, i) => {
      const time = day ? atHour(f.timezone, h.from, t) : hourAhead(f, now, h.from, t);
      // The day once.
      day ||= h.from > nextMidnight(f, now);
      // "Freezing rain now, again from 4 AM.": where nothing else stands between.
      const what = upper(t(NOUN[dangerOf(f, h)]));
      if (!i && again.has(h) && (own === t("{what} now.", { what }) || own.startsWith(t("{what} now, over by {time}.", { what, time: "" }).replace(/\s*\.$/, "")))) return t("again from {time}", { time });
      // "45% chance of thunderstorms for the rest of the day, likely from midnight."
      if (!i && likely.has(h) && !own.includes(",")) return t("likely from {time}", { time });
      return fromThen(f, now, h, t, time, again.has(h));
    }).join(", ");
    return said && said !== there ? `${said.replace(/\.$/, "")}, ${words}.` : `${said} ${upper(words)}.`.trim();
  };
  const soonest = dangers.reduce((a, b) => (b.from < a.from ? b : a), gravest);
  const room = (there ? ROOM_REPORT : ROOM_TWO) + (t.lang === "es" ? 20 : 0);
  // Alone the gravest, also where a small chance of it is told: its likely hour is what must not be missed.
  const fit = (room: number) => [all, dangers, [gravest, soonest], dangers.slice(0, 2)].find((x) => new Set(x).size > 1 && text(x).length <= room) ?? [gravest];
  const usual = fit(room);
  const more = there || usual.length >= dangers.length ? usual : fit(room + ROOM_MORE);
  const some = more.length > usual.length && usual.every((h) => more.includes(h)) ? more : usual;
  return { text: text(some), more: true, full: some.length < dangers.length };
}

/** So many letters more, where one danger more fits into them. */
const ROOM_MORE = 7;
/**
 * One danger's possible hour before the likely one the heading has: "Thunderstorms from midnight" hid 32% at 3 PM, and
 * becomes "Thunderstorms possible from 3 PM, likely from midnight". Only that part changes, only of a danger that's in it once,
 * only where the whole has room, and only where it begins the forecast's sentence or stands behind "... now,": behind a later
 * hour, "possible from 6 PM" was read as the next day's.
 */
function withSooner(f: Forecast, { t, now }: Say, said: string, there: string | null): string {
  const nine = hours(f, now, nineAM(f, now) ?? period(f, now).end);
  const today = hours(f, now, period(f, now).end) ?? [];
  const start = new RegExp(`^ ?(?:[^,.]+${t("{what} now.", { what: "" }).slice(0, -1)}, )?$`);
  const found = (["freezing", "heavy", "storm"] as const).flatMap((kind) => {
    const is = (h: Hour) => (kind === "heavy" ? isHeavySnow(f.hourly.code[h.i] ?? 0) : dangerOf(f, h) === kind);
    const likely = nine?.find((h) => h.from > now && is(h) && isLikely(h));
    const soon = today.find((h) => is(h) && (h.chance ?? 0) >= someChance(f));
    const what = t(NOUN[kind]);
    if (!likely || likely.chance == null || !soon || soon.from <= now || soon.from > likely.from - PAUSE || plainly(said).split(plainly(what)).length !== 2 || (kind === "freezing" && plainly(said).includes(plainly(t("Freezing drizzle"))))) return [];
    const printed = /(\d+)\s?%/.exec(said.split(", ").find((x) => x.toLowerCase().includes(what)) ?? "")?.[1];
    const p = printed ?? Math.round(likely.chance);
    // Nearly sure isn't only "likely": then that hour's chance.
    // As the heading may have it, the longer time first: "1 AM Wednesday" before "1 AM".
    for (const time of [hourAhead(f, now, likely.from, t), atHour(f.timezone, likely.from, t)])
      for (const [as, then] of [
        ["{p}% chance of {what} from about {time}.", "{p}% chance from about {time}"],
        ["{p}% chance of {what} from {time}", "{p}% chance from {time}"],
        ["{what} from about {time}.", likely.chance >= SURELY ? "{p}% chance from {time}" : "likely from {time}"],
        ["{what} from {time}", likely.chance >= SURELY ? "{p}% chance from {time}" : "likely from {time}"],
      ] as const) {
        const part = t(as, { p, what, time }).slice(0, as.endsWith(".") ? -1 : undefined);
        const at = said.toLowerCase().indexOf(part.toLowerCase());
        if (at < 0 || !/^(?:[.,]|$)/.test(said.slice(at + part.length)) || !start.test(said.slice(there && said.startsWith(there) ? there.length : 0, at))) continue;
        const text = `${possible(kind, hourAhead(f, now, soon.from, t), t)}, ${t(then, { p, time })}`;
        return [{ from: soon.from, text: said.slice(0, at) + (/(?:^|\. )$/.test(said.slice(0, at)) ? upper(text) : text) + said.slice(at + part.length) }];
      }
    return [];
  });
  const [first] = found.sort((a, b) => a.from - b.from);
  return first && first.text.length <= ROOM_TWO + ROOM_MORE + (t.lang === "es" ? 20 : 0) ? first.text : said;
}
/** From this chance (%) on an hour isn't only "likely". */
const SURELY = 90;

/** The heading of a day without a warning: "Dry and sunny all day. 72° by 3 PM.", "70% chance of rain from about 4 PM. 72° by 3 PM." */
export function quietHeading(f: Forecast, say: Say): string | null {
  const { t, now } = say;
  const { reported } = f.current;
  /** "Light snow at Harrisburg airport, 6 mi away, 18 min ago.": what an airport or a station nearby has, where nothing falls by the forecast. */
  const there = reported && now <= reported.named ? reported.say(say) : null;
  if (hourNow(f, now) < 0) return there;
  const { night, morning, end } = period(f, now);
  const list = hours(f, now, end);
  if (!list) return there;

  let first: string | null = null;
  /** Ice, thunder or heavy snow to come. */
  let dangers: Hour[] = [];
  /** Without them, the hour in which rain turns to snow or back. */
  let turns: Hour | undefined;
  let dry = false;
  const wet = wetNow(f, now, list);
  if (wet) {
    const here = list.filter((h) => h.from <= now && now < h.to);
    const word = wordNow(f, now, here);
    // The word the sky has beside it, "Light rain"; thunderstorms as in the other sentences.
    // The forecast's own "Snow" in an hour of heavy snow. Not where an airport or the radar has the word.
    const heavy = !reported && !f.current.falls && (word == null ? kindOf(f, here) === "snow" : describeCode(word).label === "Snow") && here.some((h) => dangerOf(f, h) === "heavy" && isLikely(h));
    const what = heavy || word == null || isStormCode(word) ? upper(t(NOUN[heavy ? "heavy" : word == null ? kindOf(f, here) : "storm"])) : t(describeCode(word).label);
    const until = say.noDry ? null : dryAgain(f, now, list, end);
    // An end of the rain isn't the ice's where the forecast has none.
    const over = until != null && isIce(word ?? 0) && iceEnd(f, now) < until ? null : until;
    // One rain has one end: the 15-minute figures' own, where they have it (`rainHeading`).
    const stop = spellEnd(f, now);
    // Ice or thunder still to come, where what falls now is milder: with its time, and before any end.
    const kind = word == null ? kindOf(f, here) : sceneOf(word) === "snow" ? "snow" : "rain";
    const later = list.filter((h) => h.from > now);
    /** What falls now is a danger itself. */
    const grim = isStormCode(word) || isIce(word ?? 0);
    dangers = isIce(word ?? 0) ? dangersIn(f, now, pastIce(f, now, later), null) : dangersIn(f, now, later, word == null ? dangerOf(f, ...here) : isStormCode(word) ? "storm" : heavy || isHeavySnow(word) ? "heavy" : null);
    // Rain that turns to snow, or snow to rain, isn't "over by" the end of both. Not where only an airport says it snows.
    // Nor by the clock where an airport's snow goes on for some hours and the forecast has rain after them: it was snow then still in 6 or 7 of 10.
    // Rain now in an hour of snow says when the snow goes on: "Rain now, over by 8 PM" hid it.
    // The graver ones come first, and snow before or behind them is named as well.
    if (!f.current.snowsOn && !grim && (kind === "rain" || (kind === "snow" && kindOf(f, here) === kind))) turns = turnOf(f, kind, later, dangers);
    if (dangers.length || turns) first = withDangers(t("{what} now.", { what }), f, now, turns ? [...dangers, turns] : dangers, t, !dangers.length || (kind === "snow" && dangerOf(f, dangers[0]!) === "heavy") || grim || isDangerKind(kindOf(f, here)));
    // Nor is snow over by the end of the rain after it, unless its word has rain too: "Rain and snow".
    else first = over == null || (stop != null && stop !== over) || (kind === "snow" && word !== 68 && word !== 69 && kindOf(f, later.filter((h) => h.falls).slice(-1)) === "rain") ? t("{what} now.", { what }) : t("{what} now, over by {time}.", { what, time: atHour(f.timezone, over, t) });
  } else if ((dry = allDry(f, now, list, end))) {
    first = say.noDry ? "" : flat(f, now, list) ? drySentence(f, say, night, morning, end) : littleSentence(f, say, night, morning, end, list);
  } else {
    const rain = firstRain(f, now, list, end);
    const timed = rain && rain.at > now;
    turns = rain?.turn;
    dangers = dangersIn(f, now, list, null);
    if (rain && mayFallNow(f)) first = sometime(f, now, list, rain, night, morning, t);
    else if (timed && (byQuarters(f, now, rain.at) || !maySooner(f, now, rain.at, list))) {
      first = startsAbout(f, say, rain, list) ?? withDangers(t("{what} from about {time}.", { what: upper(t(NOUN[rain.kind])), time: atHour(f.timezone, rain.at, t) }), f, now, rain.then, t, leads(rain));
    } else if (timed || list.every((h) => h.state !== "unknown")) {
      const chance = chanceFrom(f, now, list) ?? 0;
      if (chance >= someChance(f)) first = chanceOfAll(f, now, list, chance, t, (what) => chanceSentence(chance, what, night, morning, t));
      else first = littleSentence(f, say, night, morning, end, list);
    }
  }
  // A smaller chance beside a report of now says nothing.
  // Where an airport has nothing of what the forecast says falls now, that stands for "now", but not for ice or thunder to come.
  // Rain that may not be there still turns to snow later: by the word it's told with, however little falls or after a pause.
  // Thunder and ice are never doubted like this (aviation/word, hooks/radar-near).
  const instead = reported?.instead;
  if (instead) {
    if (!dangers.length) {
      turns = turnOf(f, sceneOf(instead) === "snow" ? "snow" : "rain", list.filter((h) => h.from > now));
      first = turns ? `${there ?? ""} ${upper(fromThen(f, now, turns, t))}.`.trim() : there;
    }
  } else if (there) first = first && (dangers.length || turns || (wet && f.source !== "eccc") || (chanceFrom(f, now, list) ?? 0) >= LIKELY) ? `${there} ${first}` : there;
  if (first == null) return null;
  const { text, more, full } = withUnsaid(f, say, first, there, dry && first !== there);
  first = withSooner(f, say, text, there);
  const sooner = first !== text;
  // The night's low can come after 6 AM: the same window as `tonightLow`.
  const temp = peakOrLow(f, say, night ? end + 2 * HOUR : end, night);
  const said = [oneStop(first), temp].filter(Boolean).join(" ");
  // The first screen of a small phone has room for so much: the danger stays, the temperature goes.
  return (full || ((dangers.length || turns || more || sooner) && said.length > ROOM) ? oneStop(first) : said) || null;
}

/** "Freezing rain from 3 AM.": for under a storm that leads, where no other line has it. Up to 9 AM, likely ice only; while it falls only what comes after a pause. */
export function iceAhead(f: Forecast, { t, now }: Say): string | null {
  const list = hourNow(f, now) < 0 ? null : hours(f, now, nineAM(f, now) ?? period(f, now).end);
  const falls = !!list && iceNow(f, now);
  const ice = list && dangerAhead(f, now, list, "freezing", falls ? now : null, falls);
  return ice ? oneStop(`${upper(fromThen(f, now, ice, t))}.`) : null;
}

/** Up to when "today" or "tonight" reaches (ms); null for a forecast that doesn't have now. */
export const lastHour = (f: Forecast, now: number): number | null => (hourNow(f, now) < 0 ? null : period(f, now).end);

/** When the thunderstorms begin that this heading speaks of (ms), now at the earliest; null when it doesn't. */
export function thunderIn(heading: string | null, f: Forecast, { t, now }: Say): number | null {
  if (!heading?.toLowerCase().includes(t("thunderstorms"))) return null;
  if (f.current.falls && isStormCode(f.current.code)) return now;
  const storm = hours(f, now, nineAM(f, now) ?? period(f, now).end)?.find((h) => isStorm(f, h));
  return storm ? Math.max(now, storm.from) : null;
}

/** Whether the first whole hour from this time on is likelier wet than dry: then rain that ends in the 15-minute figures isn't over. */
const goesOn = (f: Forecast, from: number): boolean => {
  const next = f.hourly.time.findIndex((x) => x * 1000 - HOUR >= from);
  return next >= 0 && (f.hourly.precipProb[next] ?? 0) >= LIKELY;
};

/** From this chance (%) on, an hour after the 15-minute figures counts as wet for sure. */
const SURE = 80;
/** Until when it surely goes on after the 15-minute figures: hour after hour, with the same falling. `from` itself where it doesn't. */
function onUntil(f: Forecast, from: number, falls: Falling): number {
  let end = from;
  for (let i = f.hourly.time.findIndex((x) => x * 1000 - HOUR >= from); i > 0 && (f.hourly.precipProb[i] ?? 0) >= SURE; i++) {
    const to = at(f, i);
    if (fallingAt(f, to - HOUR, to) !== falls) break;
    end = to;
  }
  return end;
}

/**
 * How far freezing rain that falls now goes on by the forecast itself: its hours with ice, or with rain at 33 °F or less; 0
 * when there are none. An airport's report speaks for its own hour: "Freezing rain until at least 4:30 AM" stood over nine
 * hours of rain at 36 °F.
 */
function iceEnd(f: Forecast, now: number): number {
  const list = f.hourly.time.map((_, i) => hourOf(f, i)).filter((h) => h.to > now);
  const cold = (h: Hour | undefined, most = 0.56) => !!h && (kindOf(f, [h]) === "freezing" || (h.falls && kindOf(f, [h]) === "rain" && (f.hourly.temp[h.i] ?? 99) <= most));
  let end = 0;
  for (const [k, h] of list.entries()) {
    if (cold(h)) end = h.to;
    // An hour a hair warmer between two of them ends nothing.
    else if (h.from > now && !(cold(h, 1) && cold(list[k + 1]))) break;
  }
  return end;
}
/** What of the hours after is behind that: the report of now may add to the forecast's ice, never hide its next. */
const pastIce = (f: Forecast, now: number, list: readonly Hour[]): Hour[] => {
  const end = iceEnd(f, now);
  return list.filter((h) => h.from > now && h.from >= end);
};

/** When the rain that falls now ends by the 15-minute figures; null when they don't have its end. */
function spellEnd(f: Forecast, now: number): number | null {
  const q = quarters(f, now);
  const dry = q.findIndex((x) => x.mm < WET_MM);
  return dry <= 0 || goesOn(f, q[dry - 1]!.to) ? null : q[dry - 1]!.to;
}

/** When what's falling now is over and the rest of the period is dry; null when more may come. */
function dryAgain(f: Forecast, now: number, list: readonly Hour[], end: number): number | null {
  const q = quarters(f, now);
  const wetQ = q.findLastIndex((x) => x.mm >= WET_MM);
  let k = list.length;
  while (k > 0 && list[k - 1]!.state === "dry") k--;
  if (k === list.length) return null;
  // The 15-minute figures end it inside the last wet hour, when they reach past that hour.
  const hour = k > 0 ? list[k - 1]!.to : now;
  const quarter = wetQ >= 0 ? q[wetQ]!.to : 0;
  if (wetQ === q.length - 1 && quarter >= hour) return null;
  let over = q.length && q.at(-1)!.to >= hour ? quarter : Math.max(hour, quarter);
  // A later wet hour whose quarters are all dry: the figures disagree.
  if (k > 0 && over <= list[k - 1]!.from) return null;
  // Many small chances after it can add up to a real one: then not before most of them have passed.
  for (const h of list) if (h.to > over && (chanceIn(f, list.filter((x) => x.from >= over).map((x) => x.i)) ?? 0) >= someChance(f)) over = h.to;
  return over > now && over < end && !wetQuarter(f, over, end) ? over : null;
}

/* ---------- Rain, every 15 minutes ---------- */

export interface RainHeading {
  /** "Heavy rain 7:45 to 8:15 PM", "Snow until 9 PM", "Dry until at least 10:30 PM". */
  title: string;
  /** "Starts about 8 PM", when something lighter comes before what the title names. */
  starts: string | null;
  /** "Over by 8:30 PM", when nothing follows it. */
  over: string | null;
  /** The same as a sentence: "Rain over by 8:30 PM." */
  overSentence: string | null;
}

type Falling = "rain" | "snow" | "mix" | "freezing";
const FORCE: Record<Falling, Record<RainIntensity, string>> = {
  rain: { light: "Light rain", moderate: "Rain", heavy: "Heavy rain" },
  snow: { light: "Light snow", moderate: "Snow", heavy: "Heavy snow" },
  mix: { light: "Light rain or snow", moderate: "Rain or snow", heavy: "Heavy rain or snow" },
  freezing: { light: "Freezing rain", moderate: "Freezing rain", heavy: "Heavy freezing rain" },
};

const FALLS: Partial<Record<string, Falling>> = { drizzle: "rain", rain: "rain", snow: "snow", freezing: "freezing" };

/** What falls between two times; thunderstorms are rain here. */
function fallingAt(f: Forecast, from: number, to: number): Falling {
  const list = f.hourly.time.map((_, i) => hourOf(f, i)).filter((h) => h.from < to && h.to > from);
  if (!list.length) return precipKind(f.current.temp);
  const kind = kindOf(f, list);
  if (kind !== "storm") return kind;
  const kinds = new Set(list.map(({ i }) => precipKind(f.hourly.temp[i] ?? f.current.temp)));
  return kinds.size === 1 ? [...kinds][0]! : "mix";
}

/** The heading of the 15-minute rain chart: the heaviest part of the next three hours. Null without the figures. */
export function rainHeading(f: Forecast, say: Say): RainHeading | null {
  const { t, now } = say;
  const q = quarters(f, now);
  if (!q.length) return null;
  const tz = f.timezone;
  const end = q.at(-1)!.to;
  const wet = q.map((x) => x.mm >= WET_MM);
  if (!wet.includes(true)) {
    if (say.noDry || end - now < HOUR) return null;
    const until = { time: atHour(tz, end, t) };
    const list = hours(f, now, end) ?? [];
    const chance = Math.max(chanceFrom(f, now, list) ?? 0, ...list.map((h) => h.chance ?? 0));
    const thunder = list.some((h) => isStorm(f, h));
    const vars = { ...until, p: Math.round(chance), what: t(NOUN[chance < NO_CHANCE || (thunder && chance < someChance(f)) ? "rain" : kindOf(f, riskyOf(list))]) };
    const title = chance < NO_CHANCE && !thunder ? t("Dry until at least {time}", until) : chance < someChance(f) ? t("Little chance of {what} until {time}", vars) : t("{p}% chance of {what} until {time}", vars);
    return { title, starts: null, over: null, overSentence: null };
  }

  // The heavy part when there is one, else the whole spell: the one we're in, or the wettest. ("Rain 9 to 10 PM" while a lighter rain falls now would read as dry now.)
  const heavy = (mm: number) => intensityOf(mm) === "heavy";
  // Hours the headline calls heavy snow: by their quarters often only one is, and this would say 15 minutes.
  const heavyHours = f.hourly.time.map((_, i) => hourOf(f, i)).filter((h) => h.from > now && dangerOf(f, h) === "heavy");
  const wettest = (from: number, to: number) => q.reduce((best, x, k) => (k >= from && k < to && x.mm > q[best]!.mm ? k : best), from);
  let peak = wettest(0, q.length);
  const isHeavy = heavy(q[peak]!.mm);
  if (!isHeavy && wet[0]) peak = wettest(0, wet.includes(false) ? wet.indexOf(false) : q.length);
  const same = (k: number) => !!wet[k] && (!isHeavy || heavy(q[k]!.mm) || heavyHours.some((h) => h.from < q[k]!.to && h.to > q[k]!.from));
  let [a, b] = [peak, peak];
  while (same(a - 1)) a--;
  while (same(b + 1)) b++;
  const [from, to] = [q[a]!.from, q[b]!.to];
  // What falls now has the heading's own word: "Light snow now." isn't followed by "Light rain until 9 PM".
  const word = a === 0 ? wordNow(f, now, hours(f, now, now + 1) ?? []) : null;
  const first = word == null || isStormCode(word) ? null : word === 68 || word === 69 ? "mix" : FALLS[describeCode(word).scene]!;
  // Only as long as the hours stay with what they have now, and an airport's snow isn't taken into hours too warm for it. Ice to come is named with its time, rain and snow in turn together.
  const spell = f.hourly.time.map((_, i) => hourOf(f, i)).filter((h) => h.to > Math.max(from, now) && h.from < to);
  const kinds = spell.map((h) => fallingAt(f, h.from, h.to));
  const icy = spell.filter((_, k) => kinds[k] === "freezing");
  const ice = first === "freezing" || kinds[0] === "freezing" ? undefined : (icy.find(isLikely) ?? icy[0]);
  const turns = first != null && first !== "freezing" && (kinds.some((k, i) => k !== kinds[0] || (i && k === "snow" && first === "rain")) || (first === "snow" && spell.some((h, k) => kinds[k] === "rain" && precipKind(f.hourly.temp[h.i]) === "rain")));
  const falls = first == null ? fallingAt(f, from, to) : ice ? "freezing" : turns ? "mix" : first;
  const force = intensityOf(q[peak]!.mm);
  const own = first != null && !turns && !heavy(q[peak]!.mm) && (force === "light" || !/^Light|drizzle/i.test(describeCode(word).label));
  const what = t(own ? describeCode(word!).label : FORCE[falls][force]);
  // Its beginning is in doubt, not how hard it comes; or, where an airport nearby has nothing of it, whether it falls at all.
  if (!ice && falls !== "freezing" && (a > 0 ? mayFallNow(f) : f.current.reported?.instead)) return { title: what, starts: null, over: null, overSentence: null };
  const time = (ms: number) => atHour(tz, ms, t);
  // A pause of a quarter or two isn't an end either. The heavy part's end is its own.
  const toEnd = b === q.length - 1 || (!isHeavy && goesOn(f, to));
  let title: string;
  const iced = first === "freezing" ? iceEnd(f, now) : Infinity;
  const again = first === "freezing" ? dangersIn(f, now, pastIce(f, now, hours(f, now, period(f, now).end) ?? []), null).find((h) => dangerOf(f, h) === "freezing") : undefined;
  // More than an hour of dry figures after it: then the hours don't know better.
  const on = a === 0 && toEnd && !ice && !isHeavy && q.length - b <= 5 && hourNow(f, now) >= 0 ? onUntil(f, to, falls) : to;
  // These figures see three hours, or one: the hours after them say how long it really rains, not how hard.
  if (ice) title = !isLikely(ice) ? upper(t("freezing rain possible from {time}", { time: time(ice.from) })) : t("{what} from {time}", { what: t(FORCE.freezing[force === "heavy" ? force : "moderate"]), time: time(ice.from) });
  else if (a > 0 && falls === "freezing" && !icy.some(isLikely)) title = upper(t("freezing rain possible from {time}", { time: time(from) }));
  else if (iced <= on && iced < at(f, f.hourly.time.length - 1)) title = [iced ? t("{what} until {time}", { what, time: time(iced) }) : t("{what} now", { what }), again && fromThen(f, now, again, t)].filter(Boolean).join(", ");
  else if (on > to) {
    const { night, end: morning } = period(f, now);
    const vars = { what: t(FORCE[falls].moderate), time: time(on) };
    // The heading above says "over by 4 PM" of the same hour (`quietHeading`): then it ends there, not "at least" there.
    const ends = !say.noDry && dryAgain(f, now, hours(f, now, morning) ?? [], morning) === on;
    if (night && on >= morning) title = t("{what} now, and on through the night", { what: first != null && !turns ? t(describeCode(word!).label) : vars.what });
    else title = ends ? t("{what} until {time}", vars) : t("{what} until at least {time}", vars);
  } else if (a === 0) title = toEnd ? t("{what} until at least {time}", { what, time: time(to) }) : t("{what} until {time}", { what, time: time(to) });
  else title = toEnd ? t("{what} from {time}", { what, time: time(from) }) : `${what} ${hourSpan(tz, from, to, t)}`;

  const firstWet = wet.indexOf(true);
  const lastWet = wet.lastIndexOf(true);
  const stop = q[lastWet]!.to;
  // "Over" speaks for what comes after too: the rest of these figures, and the hours up to three later.
  const after = hours(f, stop, stop + 3 * HOUR);
  const isOver = !say.noDry && stop <= iced && !again && lastWet < q.length - 1 && !wetQuarter(f, stop, Infinity) && !!after?.every((h) => h.from < stop || (!h.falls && h.state !== "unknown" && (h.chance ?? 0) < someChance(f)));
  const when = { time: time(stop) };
  // Rain now, a pause and then snow: "Rain over by noon" was the snow's end.
  const falling = firstWet === 0 && a === 0 ? (falls === "rain" && hours(f, to, stop)?.some((h) => h.falls && maySnow(f, h.i)) ? "mix" : falls) : fallingAt(f, q[firstWet]!.from, stop);
  return {
    title,
    starts: firstWet > 0 && (firstWet < a || ice) ? t("Starts about {time}", { time: time(q[firstWet]!.from) }) : null,
    over: isOver ? t("Over by {time}", when) : null,
    overSentence: !isOver
      ? null
      : oneStop(
          falling === "rain"
            ? t("Rain over by {time}.", when)
            : falling === "snow"
              ? t("Snow over by {time}.", when)
              : falling === "mix"
                ? t("Rain or snow over by {time}.", when)
                : t("Freezing rain over by {time}.", when),
        ),
  };
}

/** "Tonight 51°": the coming (or this) night's low; null when an hour of it is missing. */
export function tonightLow(f: Forecast, { t, units, now }: Say): string | null {
  const i0 = hourNow(f, now);
  if (i0 < 0) return null;
  const { h } = local(f, now);
  const from = h < 4 || h >= 18 ? at(f, i0) : clockOn(f, lastMidnight(f, now), 18);
  const end = clockOn(f, h < 4 ? lastMidnight(f, now) : nextMidnight(f, now), 8);
  const list = slots(f, from, end);
  if (!list?.length || !list.every((i) => finite(f.hourly.temp[i]))) return null;
  return t("Tonight {temp}", { temp: formatters(units).temp(extremeOf(f, list, false)) });
}

/** The one-line form for phones: "Rain over by 8:30 PM. Tonight 51°". */
export function rainAndTonight(f: Forecast, say: Say): string | null {
  const over = rainHeading(f, say)?.overSentence;
  const tonight = tonightLow(f, say);
  return over && tonight ? `${over} ${tonight}` : null;
}

/* ---------- Hours ---------- */

type Morning = "clear" | "cloudy" | "fog" | "rain" | "snow" | null;

function skyAt(f: Forecast, i: number): Morning {
  const h = hourOf(f, i);
  if (h.state === "wet") {
    const kind = kindOf(f, [h]);
    return kind === "rain" || kind === "snow" ? kind : null;
  }
  if (h.state !== "dry") return null;
  const code = f.hourly.code[i];
  if (!finite(code)) return null;
  return code <= 1 ? "clear" : code === CLOUDY || code === MOSTLY_CLOUDY ? "cloudy" : sceneOf(code) === "fog" ? "fog" : null;
}

/** ", clear by morning": how it is at 6 and 7 AM, or all the way there. */
function byMorning(f: Forecast, say: Say): string | null {
  const { t, now } = say;
  const { h } = local(f, now);
  const midnight = h < 4 ? lastMidnight(f, now) : nextMidnight(f, now);
  const list = slots(f, at(f, hourNow(f, now)), clockOn(f, midnight, 7));
  if (!list || list.length < 4) return null;
  const sky = list.map((i) => skyAt(f, i));
  const last = sky.at(-1);
  if (!last || sky.at(-2) !== last) return null;
  if (say.noDry && last !== "rain" && last !== "snow") return null;
  if (sky.every((s) => s === last)) {
    if (last === "clear") return t("clear all night");
    if (last === "cloudy") return t("cloudy all night");
    if (last === "fog") return t("foggy all night");
    return last === "rain" ? t("rain all night") : t("snow all night");
  }
  if (last === "clear") return t("clear by morning");
  if (last === "cloudy") return t("cloudy by morning");
  if (last === "fog") return t("foggy by morning");
  if (sky[0] === last) return null; // Falling now and again in the morning isn't "by morning".
  return last === "rain" ? t("rain by morning") : t("snow by morning");
}

/** The heading over the hours: "70° or warmer from 1 to 6 PM, 58° by 10 PM", "66° by 9 PM, clear by morning". */
export function hoursHeading(f: Forecast, say: Say): string | null {
  const { t, units, now } = say;
  const i0 = hourNow(f, now);
  if (i0 < 0) return null;
  const { h } = local(f, now);
  const tz = f.timezone;
  const deg = (i: number) => degrees(f.hourly.temp[i]!, units);
  const known = (list: number[] | null): list is number[] => !!list && list.every((i) => finite(f.hourly.temp[i]));
  const say1 = (n: number, i: number) => t("{temp} by {time}", { temp: `${n}°`, time: atHour(tz, at(f, i), t) });

  const day = h >= 4 && h < 16 ? slots(f, at(f, i0), nextMidnight(f, now)) : null;
  if (known(day)) {
    const all = day.map(deg);
    const top = Math.max(...all);
    const warm = top - (units.temp === "F" ? 2 : 1);
    const peak = all.indexOf(top);
    let [a, b] = [peak, peak];
    while (all[a - 1]! >= warm) a--;
    while (all[b + 1]! >= warm) b++;
    // Two hours or more, over before midnight, and a day with a warm part to speak of.
    if (b - a >= 2 && b < all.length - 1 && top - Math.min(...all) >= 5) {
      const [from, to] = [at(f, day[a]!), at(f, day[b]!)];
      const temp = `${warm}°`;
      const first = a === 0 ? t("{temp} or warmer until {time}", { temp, time: atHour(tz, to, t) }) : t("{temp} or warmer {span}", { temp, span: hourSpan(tz, from, to, t, { from: true }) });
      const k = day.findIndex((i) => local(f, at(f, i)).h === 22);
      const cooler = k > b + 1 && all[k]! <= warm - 3 && all.slice(b, k).every((d) => d > all[k]! - 1);
      return cooler ? `${first}, ${say1(all[k]!, day[k]!)}` : first;
    }
  }

  const ahead = slots(f, at(f, i0), at(f, i0) + 12 * HOUR);
  if (!known(ahead)) return null;
  const all = ahead.map(deg);
  const reading = readingNow(f, now);
  const here = reading == null ? all[0]! : degrees(reading, units);
  const k = all.findIndex((d, j) => at(f, ahead[j]!) - now >= HOUR && Math.abs(d - here) >= 3);
  // Nothing sooner is as far from now, so it is there "by" then.
  if (k < 0 || all.slice(1, k).some((d) => Math.abs(d - here) >= Math.abs(all[k]! - here))) return null;
  const first = say1(all[k]!, ahead[k]!);
  const morning = h >= 16 || h < 4 ? byMorning(f, say) : null;
  return morning ? `${first}, ${morning}` : first;
}

/* ---------- Next rain ---------- */

export interface NextRain {
  /** "Next rain Sunday", "No rain in the next 6 days". */
  title: string;
  /** "45% chance, 0.12 in" */
  detail: string | null;
  /** One line for phones: "No rain today. Next chance Sunday, 45%". */
  line: string;
  /** When they begin (ms), if it speaks of thunderstorms on a later day. */
  thunder?: number;
}

/** "antes de el domingo" is "antes del domingo". */
const oneOf = (text: string, t: Translator) => (t.lang === "es" ? text.replace(/\bde el\b/, "del") : text);

/** "Sunday", "tomorrow", "Jan 4"; Spanish with its article, "el domingo". */
function dayName(f: Forecast, i: number, today: number, t: Translator): string {
  if (i === today + 1) return t("tomorrow");
  const noon = f.daily.time[i]! * 1000 + 12 * HOUR;
  const opts: Intl.DateTimeFormatOptions = i - today < 7 ? { weekday: "long" } : { month: "short", day: "numeric" };
  const name = dayFmtIn(f.timezone, opts, t.locale).format(noon);
  return t.lang === "es" ? `el ${name}` : name;
}

/** "No rain in the next 4 days" reaches no further: of longer spells 4 to 9 in 100 had some after all. */
const FLAT_DAYS = 4;
/** Fewer days aren't worth a sentence of their own. */
const LEAST_DAYS = 3;

/** The next rain or snow: later today, a day ahead, or none in sight. Null while it falls, or when a day before it is unknown. */
export function nextRain(f: Forecast, say: Say): NextRain | null {
  const { t, units, now } = say;
  if (hourNow(f, now) < 0) return null;
  const d = f.daily;
  const today = d.time.findIndex((x, i) => x * 1000 <= now && now < (d.time[i + 1] ?? x + 86_400) * 1000);
  const end = nextMidnight(f, now);
  const rest = hours(f, now, end);
  if (today < 0 || !rest || wetNow(f, now, rest)) return null;
  const tz = f.timezone;

  if (!allDry(f, now, rest, end)) {
    const rain = firstRain(f, now, rest, end);
    const timed = rain && rain.at > now;
    const { night, morning, end: last } = period(f, now);
    const ahead = hours(f, now, last) ?? rest;
    if (rain && mayFallNow(f)) {
      const title = sometime(f, now, ahead, rain, night, morning, t).replace(/\.$/, "");
      return { title, detail: null, line: title };
    }
    if (timed && (byQuarters(f, now, rain.at) || !maySooner(f, now, rain.at, ahead))) {
      // The heading's own words: into the night it looks further than midnight, and one rain has one chance.
      const said = startsAbout(f, say, rain, ahead) ?? withDangers(t("Next {what} about {time}", { what: t(NOUN[rain.kind]), time: atHour(tz, rain.at, t) }) + ".", f, now, rain.then, t, leads(rain));
      const title = said.replace(/\.$/, "");
      return { title, detail: null, line: title };
    }
    const chance = chanceFrom(f, now, rest) ?? 0;
    if (!timed && rest.some((h) => h.state === "unknown")) return null;
    if (chance >= someChance(f)) {
      const title = chanceOfAll(f, now, rest, chance, t, (what) => t("{p}% chance of {what} later today", { p: Math.round(chance), what })).replace(/\.$/, "");
      return { title, detail: null, line: title };
    }
  }

  // All that follows says that today is dry, or most likely is, and days after it.
  if (say.noDry || say.noAhead) return null;
  const none = flat(f, now, rest);
  const cold = (from: number, to: number) => f.hourly.time.some((x, i) => x * 1000 >= from && x * 1000 <= to && (f.hourly.temp[i] ?? 99) <= 2);
  const midnight = lastMidnight(f, now);
  const sofar = hours(f, midnight, now);
  const snowy = cold(midnight, end);
  const what = t(NOUN[snowy ? "mix" : "rain"]);
  const dryToday = !none
    ? sofar?.every((h) => h.state === "dry") ? t("Little chance of {what} today.", { what }) : t("Little chance of {what} for the rest of the day.", { what })
    : sofar?.every((h) => h.state === "dry") === true
      ? snowy
        ? t("No rain or snow today.")
        : t("No rain today.")
      : sofar?.some((h) => h.state === "wet")
        ? snowy
          ? t("No more rain or snow today.")
          : t("No more rain today.")
        : snowy
          ? t("No rain or snow for the rest of today.")
          : t("No rain for the rest of today.");

  // Of all days together, today's rest first: small chances add up. How far that stays without a trace, and little.
  let clean = none;
  let dry = 1 - (chanceFrom(f, now, rest) ?? 0) / 100;
  let [flatDays, littleDays] = [0, 0];
  /** The same of the days after today alone: a next chance after them isn't the first when this adds up. */
  let before = 1;
  for (let i = today + 1; i < d.time.length; i++) {
    const from = d.time[i]! * 1000;
    const inDay = f.hourly.time.map((_, k) => hourOf(f, k)).filter((h) => h.from >= from && h.to <= (d.time[i + 1] ?? d.time[i]! + 86_400) * 1000);
    const hourly = inDay.filter((h) => h.state === "wet" || (h.state === "maybe" && (h.chance ?? 0) >= someChance(f)));
    const mm = d.precipSum[i];
    const daily = d.precipProbMax[i];
    // Worked out from all its hours, the day's figure stands: the last or first of them can carry the next day's rain, or the last one's.
    const whole = worksOutDays(f) && finite(daily);
    const chances = [daily, ...(whole ? [] : hourly.map((h) => h.chance))].filter(finite);
    const chance = chances.length ? Math.round(Math.max(...chances)) : null;
    // By the chance where there is one: an amount beside "2%" is one model's.
    const falls = hourly.some((h) => h.state === "wet") || (chance == null ? finite(mm) && mm >= WET_MM : chance >= someChance(f)) || ["storm", "hail", "freezing"].includes(sceneOf(d.code[i]) ?? "");
    if (!falls) {
      if (chance == null && !finite(mm)) break; // Nothing known from this day on.
      const trace = (chance ?? 0) >= NO_CHANCE || inDay.some((h) => (h.chance ?? 0) >= NO_CHANCE) || (mm ?? 0) >= WET_MM || WET_SCENES.has(sceneOf(d.code[i]) ?? "") || inDay.some((h) => h.state === "maybe");
      if (trace) clean = false;
      dry *= 1 - (chance ?? 0) / 100;
      before *= 1 - (chance ?? 0) / 100;
      const n = i - today;
      if (clean && n <= FLAT_DAYS && 100 * (1 - dry) < NO_CHANCE) flatDays = n;
      if (100 * (1 - dry) < someChance(f)) littleDays = n;
      continue;
    }
    const kind = dayKind(f, i, hourly);
    const day = dayName(f, i, today, t);
    const what = t(NOUN[kind]);
    const storm = kind === "storm" ? { thunder: inDay.find((h) => isStorm(f, h))?.from ?? from + 15 * HOUR } : null;
    const amount = finite(mm) && mm >= RAINY_DAY_MM && kind !== "snow" && kind !== "mix" ? formatters(units).precip(mm) : null;
    if (100 * (1 - before) >= someChance(f) && chance != null && chance >= someChance(f)) {
      const vars = { what, day, p: chance };
      const some = oneOf(t("Some chance of {what} before {day}, then {p}%", vars), t);
      return { title: some, detail: amount, line: `${dryToday} ${kind === "rain" && !snowy ? oneOf(t("Some chance before {day}, then {p}%", vars), t) : some}`, ...storm };
    }
    const chanceText = chance != null && chance >= someChance(f) ? t("{p}% chance", { p: chance }) : null;
    // Elsewhere a day's chance is its largest hour's, which runs low.
    const title = chance == null || chance >= (worksOutDays(f) ? LIKELY : 40) ? t("Next {what} {day}", { what, day }) : t("Next chance of {what} {day}", { what, day });
    const next = chance == null || chance < someChance(f) ? title : kind === "rain" && !snowy ? t("Next chance {day}, {p}%", { day, p: chance }) : t("Next chance of {what} {day}, {p}%", { what, day, p: chance });
    return { title, detail: chanceText && amount ? `${chanceText}, ${amount}` : (chanceText ?? amount), line: `${dryToday} ${next}`, ...storm };
  }
  const trace = flatDays < LEAST_DAYS;
  const n = trace ? littleDays : flatDays;
  if (n < LEAST_DAYS) return null;
  const freezing = d.tMin.slice(today + 1, today + 1 + n).some((c) => (c ?? 99) <= 2) || snowy;
  const title = trace ? t("Little chance of {what} in the next {n} days", { what: t(NOUN[freezing ? "mix" : "rain"]), n }) : freezing ? t("No rain or snow in the next {n} days", { n }) : t("No rain in the next {n} days", { n });
  return { title, detail: null, line: title };
}

function dayKind(f: Forecast, i: number, hourly: readonly Hour[]): Kind {
  const scene = sceneOf(f.daily.code[i]);
  if (isStormCode(f.daily.code[i])) return "storm";
  if (scene === "freezing") return scene;
  if (hourly.length) return kindOf(f, hourly);
  if (scene === "snow") return (f.daily.tMax[i] ?? 0) > 2 ? "mix" : "snow";
  if (scene === "rain" || scene === "drizzle") return "rain";
  const low = f.daily.tMin[i];
  const high = f.daily.tMax[i];
  return finite(high) && high <= 0 ? "snow" : finite(low) && low <= 2 ? "mix" : "rain";
}
