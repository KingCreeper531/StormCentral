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
import type { AirQuality, Forecast } from "../api/open-meteo";
import { chanceIn, ICE_SAID, isIce, isStorm as isStormCode, NO_CHANCE, SOME_CHANCE, someChance, worksOutDays } from "../day-chance";
import { isHeavySnow } from "../day-code";
import type { Translator } from "../i18n/core";
import { usAqiCategory } from "../science/air";
import { intensityOf, precipKind, SLOT_MS, WET_MM, type RainIntensity } from "./rain-outlook";
import { atHour, oneStop } from "./say-time";
import { hourSpan } from "./say-hours";
import { convertTemp, formatters, type UnitPrefs } from "./units";
import { worse } from "./now-word";
import { dayFmtIn } from "./view";
import { measuredNow } from "./day-view";
import { describeCode } from "./wmo";

export interface Say {
  t: Translator;
  units: UnitPrefs;
  now: number;
  /** The page shows a warning or a storm that the forecast may have missed: no sentence says that it's dry or will be. */
  noDry?: boolean;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
/** A saved forecast older than this isn't put into words. */
const MAX_AGE_MS = 24 * HOUR;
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
function nextMidnight(f: Forecast, at: number): number {
  const { h, min, day } = local(f, at);
  let m = Math.floor(at / MIN) * MIN + (24 * 60 - h * 60 - min) * MIN;
  while (local(f, m).day === day) m += 15 * MIN;
  while (local(f, m - MIN).day !== day) m -= 15 * MIN;
  return m;
}

/** The place's last midnight. */
function lastMidnight(f: Forecast, at: number): number {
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
function hourNow(f: Forecast, now: number): number {
  if (!(now - f.fetchedAt <= MAX_AGE_MS) || !f.timezone || !zoneFmt(f.timezone)) return -1;
  return f.hourly.time.findIndex((t) => t * 1000 <= now && now < (t + 3600) * 1000);
}

/** Every slot from `from` to `to` (inclusive), or null when an hour is missing between them. */
function slots(f: Forecast, from: number, to: number): number[] | null {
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

const at = (f: Forecast, i: number) => f.hourly.time[i]! * 1000;
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** `heavy`: heavy snow, only where it's told as a danger (`dangerOf`). */
type Kind = "rain" | "snow" | "mix" | "freezing" | "storm" | "heavy";
const NOUN: Record<Kind, string> = { rain: "rain", snow: "snow", mix: "rain or snow", freezing: "freezing rain", storm: "thunderstorms", heavy: "heavy snow" };
const TITLE: Record<Kind, string> = { rain: "Rain", snow: "Snow", mix: "Rain or snow", freezing: "Freezing rain", storm: "Thunderstorms", heavy: "Heavy snow" };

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
function kindOf(f: Forecast, list: readonly Hour[]): Exclude<Kind, "heavy"> {
  const kinds = new Set<Exclude<Kind, "heavy">>();
  for (const { i } of list) {
    const scene = sceneOf(f.hourly.code[i]);
    if (scene === "storm" || scene === "hail") kinds.add("storm");
    else if (scene === "freezing" || scene === "snow") kinds.add(scene);
    else if (scene === "rain" || scene === "drizzle") kinds.add("rain");
    else kinds.add((f.hourly.snowfall[i] ?? 0) > 0 ? "snow" : precipKind(f.hourly.temp[i] ?? f.current.temp));
  }
  if (kinds.has("storm")) return "storm";
  if (kinds.has("freezing")) return "freezing";
  return kinds.size === 1 ? [...kinds][0]! : "mix";
}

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

/**
 * The warmest (or coldest) of these hours; when no other hour of its day goes further, the day's own high (or low). In the
 * last three hours before it the hour is a little short of that (lib/us-mix), and the day's figure stands right below.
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
  const line = (k: number, warm: boolean) => ({ temp: fmt.temp(extremeOf(f, list, warm)), time: atHour(f.timezone, at(f, list[k]!), t) });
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

type Sky = "sunny" | "mostly" | "partly" | "cloudy" | null;

/** The sky over these slots in one word, or null when it changes too much, or a code is missing. */
function skyOf(f: Forecast, list: readonly number[]): Sky {
  const codes = list.map((i) => f.hourly.code[i]);
  if (codes.length < 3 || !codes.every(finite)) return null;
  if (codes.every((c) => c === 3)) return "cloudy";
  if (!codes.every((c) => c <= 2)) return null;
  const clear = codes.filter((c) => c <= 1).length / codes.length;
  return clear === 1 ? "sunny" : clear >= 0.6 ? "mostly" : "partly";
}

/** The part of the day a sentence speaks for: to midnight, or from the evening on to 6 AM. */
function period(f: Forecast, now: number): { night: boolean; morning: boolean; end: number } {
  const { h } = local(f, now);
  const midnight = nextMidnight(f, now);
  if (h < 4) return { night: true, morning: false, end: clockOn(f, lastMidnight(f, now), 6) };
  if (h >= 18) return { night: true, morning: false, end: clockOn(f, midnight, 6) };
  return { night: false, morning: h < 11, end: midnight };
}

const SKY: Record<Exclude<Sky, null>, readonly [day: string, night: string]> = { sunny: ["Sunny", "Clear"], mostly: ["Mostly sunny", "Mostly clear"], partly: ["Partly sunny", "Partly cloudy"], cloudy: ["Cloudy", "Cloudy"] };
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
    if (sky === "sunny") return t("Dry and clear tonight.");
    if (sky === "mostly") return t("Dry and mostly clear tonight.");
    if (sky === "cloudy") return t("Dry and cloudy tonight.");
    return t("Dry tonight.");
  }
  const light = (since: number): Sky => {
    const list = slots(f, since, end);
    return list?.every((i) => f.hourly.isDay[i] != null) ? skyOf(f, list.filter((i) => f.hourly.isDay[i] === 1)) : null;
  };
  const midnight = lastMidnight(f, now);
  if (morning && allDry(f, now, hours(f, midnight, end), end)) {
    const sky = light(midnight);
    if (sky === "sunny") return t("Dry and sunny all day.");
    if (sky === "mostly") return t("Dry and mostly sunny all day.");
    if (sky === "partly") return t("Dry and partly sunny all day.");
    if (sky === "cloudy") return t("Dry and cloudy all day.");
    if (!light(from)) return t("Dry all day.");
  }
  const sky = light(from);
  if (sky === "sunny") return t("Dry and sunny for the rest of the day.");
  if (sky === "mostly") return t("Dry and mostly sunny for the rest of the day.");
  if (sky === "partly") return t("Dry and partly sunny for the rest of the day.");
  if (sky === "cloudy") return t("Dry and cloudy for the rest of the day.");
  return t("Dry for the rest of the day.");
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
function fromThen(f: Forecast, now: number, h: Hour, t: Translator): string {
  const kind = dangerOf(f, h);
  // In the hour we're in, while the sky and the 15 minutes don't have it: no time that's past, and nothing certain.
  if (h.from <= now) return t(kind === "storm" ? "thunderstorms possible" : kind === "heavy" ? "heavy snow possible" : "freezing rain possible");
  const time = atHour(f.timezone, h.from, t);
  if (isLikely(h)) return t("{what} from {time}", { what: t(NOUN[kind]), time });
  // No hour of it is likely, all of them together are: "80% chance of freezing rain" is neither certain nor just "possible".
  if ((h.own ?? 0) >= LIKELY) return t("{p}% chance of {what} from {time}", { p: Math.round(h.own!), what: t(NOUN[kind]), time });
  // Only dangers are said when they're unlikely. Two sentences, for the Spanish "posibles" and "posible".
  return kind === "storm" ? t("thunderstorms possible from {time}", { time }) : t("freezing rain possible from {time}", { time });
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
const leads = (rain: FirstRain) => isDangerKind(rain.kind) && !rain.then.some((h) => h.from < rain.at);

interface FirstRain {
  at: number;
  kind: Kind;
  /** The first hours of thunder, of ice and of heavy snow, where it isn't that itself. */
  then: Hour[];
}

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
  return { at: over.length ? q!.from : hour!.from, kind, then: dangersIn(f, now, later, kind) };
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
  // Of each that counts its first hour, also a less likely one; ice always, and what the 15-minute figures have.
  const named = risky.map((h) => dangerOf(f, h));
  const dangers = dangersIn(f, now, list.filter((h) => named.includes(dangerOf(f, h)) || kindOf(f, [h]) === "freezing" || wet.some((x) => x.from < h.to && x.to > h.from)), apart || soon ? null : kind);
  return soon && dangers.length ? upper(`${dangers.map((h) => fromThen(f, now, h, t)).join(", ")}.`) : withDangers(say(t(NOUN[kind])), f, now, dangers, t);
}

/** So many letters of a heading with ice, thunder or heavy snow in it are five lines on a phone 320 pixels wide. */
const ROOM = 110;

/** The heading of a day without a warning: "Dry and sunny all day. 72° by 3 PM.", "70% chance of rain from about 4 PM. 72° by 3 PM." */
export function quietHeading(f: Forecast, say: Say): string | null {
  const { t, now } = say;
  if (hourNow(f, now) < 0) return null;
  const { night, morning, end } = period(f, now);
  const list = hours(f, now, end);
  if (!list) return null;

  let first: string | null = null;
  /** Ice, thunder or heavy snow to come. */
  let dangers: Hour[] = [];
  const wet = wetNow(f, now, list);
  if (wet) {
    const here = list.filter((h) => h.from <= now && now < h.to);
    const word = wordNow(f, now, here);
    // The word the sky has beside it, "Light rain"; thunderstorms as in the other sentences.
    const what = t(word == null || isStormCode(word) ? TITLE[word == null ? kindOf(f, here) : "storm"] : describeCode(word).label);
    const over = say.noDry ? null : dryAgain(f, now, list, end);
    // One rain has one end: the 15-minute figures' own, where they have it (`rainHeading`).
    const stop = spellEnd(f, now);
    // Ice or thunder still to come, where what falls now is milder: with its time, and before any end.
    const kind = word == null ? kindOf(f, here) : sceneOf(word) === "snow" ? "snow" : "rain";
    const later = list.filter((h) => h.from > now);
    dangers = dangersIn(f, now, later, word == null ? dangerOf(f, ...here) : isStormCode(word) ? "storm" : isIce(word) ? "freezing" : isHeavySnow(word) ? "heavy" : null);
    // Rain that turns to snow, or snow to rain, isn't "over by" the end of both. Not where only an airport says it snows.
    const turns = dangers.length || isStormCode(word) || isIce(word ?? 0) || kindOf(f, here) !== kind || (kind !== "snow" && kind !== "rain") ? undefined : later.find((h) => h.state === "wet" && kindOf(f, [h]) === (kind === "snow" ? "rain" : "snow"));
    if (dangers.length || turns) first = withDangers(t("{what} now.", { what }), f, now, turns ? [turns] : dangers, t, !!turns || (kind === "snow" && dangerOf(f, dangers[0]!) === "heavy") || isStormCode(word) || isIce(word ?? 0) || isDangerKind(kindOf(f, here)));
    else first = over == null || (stop != null && stop !== over) ? t("{what} now.", { what }) : t("{what} now, over by {time}.", { what, time: atHour(f.timezone, over, t) });
  } else if (allDry(f, now, list, end)) {
    first = say.noDry ? "" : flat(f, now, list) ? drySentence(f, say, night, morning, end) : littleSentence(f, say, night, morning, end, list);
  } else {
    const rain = firstRain(f, now, list, end);
    const timed = rain && rain.at > now;
    dangers = dangersIn(f, now, list, null);
    if (timed && (byQuarters(f, now, rain.at) || !maySooner(f, now, rain.at, list))) {
      first = startsAbout(f, say, rain, list) ?? withDangers(t("{what} from about {time}.", { what: t(TITLE[rain.kind]), time: atHour(f.timezone, rain.at, t) }), f, now, rain.then, t, leads(rain));
    } else if (timed || list.every((h) => h.state !== "unknown")) {
      const chance = chanceFrom(f, now, list) ?? 0;
      if (chance >= someChance(f)) first = chanceOfAll(f, now, list, chance, t, (what) => chanceSentence(chance, what, night, morning, t));
      else first = littleSentence(f, say, night, morning, end, list);
    }
  }
  if (first == null) return null;
  // The night's low can come after 6 AM: the same window as `tonightLow`.
  const temp = peakOrLow(f, say, night ? end + 2 * HOUR : end, night);
  const said = [oneStop(first), temp].filter(Boolean).join(" ");
  // The first screen of a small phone has room for so much: the danger stays, the temperature goes.
  return (dangers.length && said.length > ROOM ? oneStop(first) : said) || null;
}

/** Up to when "today" or "tonight" reaches (ms); null for a forecast that doesn't have now. */
export const lastHour = (f: Forecast, now: number): number | null => (hourNow(f, now) < 0 ? null : period(f, now).end);

/** When the thunderstorms begin that this heading speaks of (ms), now at the earliest; null when it doesn't. */
export function thunderIn(heading: string | null, f: Forecast, { t, now }: Say): number | null {
  if (!heading?.toLowerCase().includes(t("thunderstorms"))) return null;
  if (f.current.falls && isStormCode(f.current.code)) return now;
  const storm = hours(f, now, period(f, now).end)?.find((h) => isStorm(f, h));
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
  const wettest = (from: number, to: number) => q.reduce((best, x, k) => (k >= from && k < to && x.mm > q[best]!.mm ? k : best), from);
  let peak = wettest(0, q.length);
  const isHeavy = heavy(q[peak]!.mm);
  if (!isHeavy && wet[0]) peak = wettest(0, wet.includes(false) ? wet.indexOf(false) : q.length);
  const same = (k: number) => !!wet[k] && (!isHeavy || heavy(q[k]!.mm));
  let [a, b] = [peak, peak];
  while (same(a - 1)) a--;
  while (same(b + 1)) b++;
  const [from, to] = [q[a]!.from, q[b]!.to];
  // What falls now has the heading's own word: "Light snow now." isn't followed by "Light rain until 9 PM".
  const word = a === 0 ? wordNow(f, now, hours(f, now, now + 1) ?? []) : null;
  const first = word == null || isStormCode(word) ? null : FALLS[describeCode(word).scene]!;
  // Only as long as the hours stay with what they have now. Ice to come is named with its time, rain and snow in turn together.
  const spell = f.hourly.time.map((_, i) => hourOf(f, i)).filter((h) => h.to > Math.max(from, now) && h.from < to);
  const kinds = spell.map((h) => fallingAt(f, h.from, h.to));
  const icy = spell.filter((_, k) => kinds[k] === "freezing");
  const ice = first === "freezing" || kinds[0] === "freezing" ? undefined : (icy.find(isLikely) ?? icy[0]);
  const turns = first != null && first !== "freezing" && kinds.some((k) => k !== kinds[0]);
  const falls = first == null ? fallingAt(f, from, to) : ice ? "freezing" : turns ? "mix" : first;
  const force = intensityOf(q[peak]!.mm);
  const own = first != null && !turns && !heavy(q[peak]!.mm) && (force === "light" || !/^Light|drizzle/i.test(describeCode(word).label));
  const what = t(own ? describeCode(word!).label : FORCE[falls][force]);
  const time = (ms: number) => atHour(tz, ms, t);
  // A pause of a quarter or two isn't an end either. The heavy part's end is its own.
  const toEnd = b === q.length - 1 || (!isHeavy && goesOn(f, to));
  let title: string;
  // More than an hour of dry figures after it: then the hours don't know better.
  const on = a === 0 && toEnd && !ice && !isHeavy && q.length - b <= 5 && hourNow(f, now) >= 0 ? onUntil(f, to, falls) : to;
  // These figures see three hours, or one: the hours after them say how long it really rains, not how hard.
  if (ice) title = !isLikely(ice) ? upper(t("freezing rain possible from {time}", { time: time(ice.from) })) : t("{what} from {time}", { what: t(FORCE.freezing[force === "heavy" ? force : "moderate"]), time: time(ice.from) });
  else if (a > 0 && falls === "freezing" && !icy.some(isLikely)) title = upper(t("freezing rain possible from {time}", { time: time(from) }));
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
  const isOver = !say.noDry && lastWet < q.length - 1 && !wetQuarter(f, stop, Infinity) && !!after?.every((h) => h.from < stop || (!h.falls && h.state !== "unknown" && (h.chance ?? 0) < someChance(f)));
  const when = { time: time(stop) };
  const falling = firstWet === 0 && a === 0 ? falls : fallingAt(f, q[firstWet]!.from, stop);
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
  return code <= 1 ? "clear" : code === 3 ? "cloudy" : sceneOf(code) === "fog" ? "fog" : null;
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
    const ahead = hours(f, now, period(f, now).end) ?? rest;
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

  // All that follows says that today is dry, or most likely is.
  if (say.noDry) return null;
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

/* ---------- Wind, sun, air ---------- */

/** A short heading and the figures under it. */
export interface FactLine {
  title: string;
  detail: string | null;
}

/** m/s: 20, 30 and 45 mph gusts; without gusts, 15, 25 and 40 mph of steady wind. */
const GUSTY = [8.9, 13.4, 20.1];
const STEADY = [6.7, 11.2, 17.9];
const WINDY = ["Light wind", "Breezy", "Windy", "Very windy"] as const;
const WIND_FROM = ["North wind", "Northeast wind", "East wind", "Southeast wind", "South wind", "Southwest wind", "West wind", "Northwest wind"] as const;

/** "Breezy until 6 PM / West wind, gusts to 28 mph": the strongest part of the rest of the day. */
export function windLine(f: Forecast, say: Say): FactLine | null {
  const { t, units, now } = say;
  const i0 = hourNow(f, now);
  if (i0 < 0) return null;
  const end = nextMidnight(f, now);
  const { gust10, wind10, dir10 } = f.hourly;
  // Gusts are the strongest of the hour before their time; steady wind is a reading at its time.
  const read = (gusts: boolean) => {
    const before = gusts ? HOUR : 0;
    const list = slots(f, at(f, i0) + before, end - HOUR + before);
    return list?.every((i) => finite((gusts ? gust10 : wind10)[i])) ? { list, before } : null;
  };
  const gusty = read(true);
  const { list, before } = gusty ?? read(false) ?? { list: [], before: 0 };
  if (!list.length) return null;
  const gusts = !!gusty;
  const speed = (i: number) => (gusts ? gust10[i]! : wind10[i]!);
  const level = (i: number) => {
    const by = (v: number, steps: readonly number[]) => steps.filter((s) => v >= s).length;
    return Math.max(by(speed(i), gusts ? GUSTY : STEADY), finite(wind10[i]) ? by(wind10[i]!, STEADY) : 0);
  };
  const levels = list.map(level);
  const most = Math.max(...levels);
  const strongest = Math.max(...list.map(speed));
  const peak = list.findIndex((i, k) => levels[k] === most && speed(i) === Math.max(...list.filter((_, j) => levels[j] === most).map(speed)));
  let [a, b] = [peak, peak];
  while (levels[a - 1] === most) a--;
  while (levels[b + 1] === most) b++;

  const tz = f.timezone;
  const what = t(WINDY[most]!);
  const from = at(f, list[a]!) - before;
  const until = at(f, list[b]!) - before + HOUR;
  let title: string;
  if (b === list.length - 1) title = a === 0 ? t("{what} for the rest of the day", { what }) : t("{what} from {time}", { what, time: atHour(tz, from, t) });
  else if (a === 0) title = t("{what} until {time}", { what, time: atHour(tz, until, t) });
  else title = `${what} ${hourSpan(tz, from, until, t, { from: true })}`;

  // The direction only when it holds through all of it.
  const run = list.slice(a, b + 1).map((i) => dir10[i]);
  const main = dir10[list[peak]!];
  const steady = finite(main) && run.every((d) => finite(d) && Math.abs(((d - main + 540) % 360) - 180) <= 45);
  const figure = formatters(units).wind(strongest);
  const side = steady ? t(WIND_FROM[Math.round(main / 45) % 8]!) : null;
  let detail: string;
  if (gusts) detail = side ? t("{wind}, gusts to {gust}", { wind: side, gust: figure }) : t("Gusts to {gust}", { gust: figure });
  else detail = side ? t("{wind}, up to {speed}", { wind: side, speed: figure }) : t("Up to {speed}", { speed: figure });
  return { title, detail };
}

function uvText(uv: number, t: Translator): string {
  const n = Math.round(uv);
  if (n >= 11) return t("UV {n}, extreme", { n });
  if (n >= 8) return t("UV {n}, very high", { n });
  if (n >= 6) return t("UV {n}, high", { n });
  return n >= 3 ? t("UV {n}, moderate", { n }) : t("UV {n}, low", { n });
}

/** "Strong sun noon to 3 PM / UV 8, very high" for what's left of the day; null after sunset, or without the figures. */
export function sunLine(f: Forecast, say: Say): FactLine | null {
  const { t, now } = say;
  const i0 = hourNow(f, now);
  const list = i0 < 0 ? null : slots(f, at(f, i0), nextMidnight(f, now));
  if (!list || !list.every((i) => finite(f.hourly.uv[i]))) return null;
  const uv = list.map((i) => Math.round(f.hourly.uv[i]!));
  const top = Math.max(...uv);
  if (top <= 0) return null;
  if (top < 6) {
    const morning = slots(f, lastMidnight(f, now), now);
    const today = morning?.every((i) => finite(f.hourly.uv[i]) && Math.round(f.hourly.uv[i]!) < 6);
    return { title: today ? t("No strong sun today") : t("No strong sun for the rest of the day"), detail: uvText(top, t) };
  }
  const peak = uv.indexOf(top);
  let [a, b] = [peak, peak];
  while (uv[a - 1]! >= 6) a--;
  while (uv[b + 1]! >= 6) b++;
  const what = t("Strong sun");
  const tz = f.timezone;
  if (b === list.length - 1) return null;
  const until = at(f, list[b + 1]!);
  const title = a === 0 ? t("{what} until {time}", { what, time: atHour(tz, until, t) }) : `${what} ${hourSpan(tz, at(f, list[a]!), until, t)}`;
  return { title, detail: uvText(top, t) };
}

/** "Air quality is good / US AQI 38", for this hour; null when it isn't known. */
export function airLine(air: AirQuality | null | undefined, { t, now }: Pick<Say, "t" | "now">): FactLine | null {
  const time = air?.hourly.time ?? [];
  const i = time.findIndex((x, k) => x * 1000 <= now && now < Math.min(time[k + 1] ?? Infinity, x + 3600) * 1000);
  const aqi = i < 0 ? null : air!.hourly.usAqi[i];
  if (!finite(aqi) || aqi < 0 || !(now - air!.fetchedAt <= MAX_AGE_MS)) return null;
  const n = Math.round(aqi);
  const titles = [
    t("Air quality is good"),
    t("Air quality is moderate"),
    t("Air quality is unhealthy for sensitive groups"),
    t("Air quality is unhealthy"),
    t("Air quality is very unhealthy"),
    t("Air quality is hazardous"),
  ];
  return { title: titles[usAqiCategory(n)!.level]!, detail: t("US AQI {n}", { n }) };
}
