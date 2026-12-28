/**
 * What a tapped hour or day says, in whole sentences (components/charts/forecast-detail). Loaded with the first tap.
 *
 * An amount is said as it's known. For one hour that's little: with 0.3 in forecast, the middle half of the wet hours
 * measured 0.07 to 0.32 in. So it says what it mostly stays under. At 177 airports, on days not used to choose the
 * limits, 83 of 100 wet hours and 78 to 83 of 100 wet days did.
 */
import type { Forecast } from "../api/open-meteo";
import { isStorm, NO_CHANCE, someChance } from "../day-chance";
import { dayCourse } from "../day-course";
import { compassWord } from "../geo";
import type { Translator } from "../i18n/core";
import { convertBack, dayLimit, IN, rough, under } from "./amounts";
import { DAY_RANGE_SHOWN, dayRange } from "./day-range";
import { dayFalls, dayWords, kindAt, maybeWet, type Falls } from "./day-rain";
import { fallsIn, skyName } from "./hour-row";
import { forceWords, harms } from "./rain-total";
import { hourWord } from "./hour-word";
import { intensityOf, SLOT_MS, WET_MM, type RainIntensity } from "./rain-outlook";
import { rainToCome } from "./rain-to-come";
import { atHour, oneStop } from "./say-time";
import { hourSpan } from "./say-hours";
import { formatters, type PrecipUnit, type UnitPrefs } from "./units";
import { dayFmtIn, fmtIn } from "./view";
import { middayOf, todayIndex } from "./day-view";
import { describeCode } from "./wmo";

export interface Detail {
  title: string;
  /** Sentences, each on its own line. */
  lines: string[];
}
export interface DetailSay {
  t: Translator;
  units: UnitPrefs;
  now: number;
  /** A warning is in effect, or may be: chance, temperature and wind only, nothing about how hard it will be or how unlikely. */
  warned?: boolean;
  /** A warning leads the page: what the sky is now goes unsaid too. */
  stern?: boolean;
  /** Until then (ms) a warning holds or a storm is near: a dry sky goes unsaid for what begins before it. */
  until?: number;
}

const HOUR = 3_600_000;
/** From this chance (%) on there's no "if it rains". */
const SURE = 80;
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** What an hour's rain mostly stays under, in the reader's unit: a step more from 68 °F on. Never under the forecast's own amount: from 7.6 mm on there's no limit (`rainLines`). */
export function hourLimit(mm: number, tempC: number | null | undefined, u: PrecipUnit): number {
  const k = (mm < 1.65 ? 0 : mm < 3.8 ? 1 : 2) + ((tempC ?? 20) < 20 ? 0 : 1);
  return (u === "in" ? [0.1, 0.2, 0.3, 0.5] : [3, 5, 8, 12])[k]!;
}
const NAME: Record<Falls, string> = { rain: "Rain", snow: "Snow", "freezing rain": "Freezing rain", "rain or snow": "Rain or snow", "rain or freezing rain": "Rain or freezing rain", "snow or freezing rain": "Snow or freezing rain", "rain, snow or freezing rain": "Rain, snow or freezing rain" };
/** The rain an amount stays under in most cases; `sure` without "if it rains". */
function limitLine(amount: string, sure: boolean, light: boolean, { t }: DetailSay): string {
  const vars = { amount };
  if (light) return t(sure ? "Most likely light, usually no more than {amount}." : "If it rains, most likely light, usually no more than {amount}.", vars);
  return t(sure ? "Usually no more than {amount}." : "If it rains, usually no more than {amount}.", vars);
}

/** What the 15-minute figures have for the hour that begins at `at` (ms): the page shows them below. Null without any. */
function quartersOf(f: Forecast, at: number): { sum: number; force: RainIntensity } | null {
  const known = (f.minutely15?.time ?? []).flatMap((s, k) => (s * 1000 > at && s * 1000 <= at + HOUR ? [f.minutely15!.precip[k]] : [])).filter(finite);
  return known.length ? { sum: known.reduce((a, b) => a + b, 0), force: intensityOf(Math.max(...known)) } : null;
}

/** Whether it rains or snows in the 15 minutes we're in. */
const fallsNow = (f: Forecast, now: number) => !!f.minutely15?.time.some((s, k) => s * 1000 > now && s * 1000 - SLOT_MS <= now && (f.minutely15!.precip[k] ?? 0) >= WET_MM);

/** How hard it rains in an hour. From 5 mm on it may be heavy; from 7.6 mm on nothing else: of the hours with 10 and more, one in ten brought 0.9 in. */
function rainLines(mm: number, tempC: number | null | undefined, sure: boolean, light: boolean, say: DetailSay, harm = false): string[] {
  const u = say.units.precip;
  const heavy = mm >= 5 ? [say.t("It may be heavy.")] : mm >= 2 && !harm ? [say.t("Light to moderate, by the forecast.")] : [];
  return mm >= 7.6 || harm ? heavy : [...heavy, limitLine(`${hourLimit(mm, tempC, u)}\u00a0${u}`, sure, light, say)];
}

/** Null for a small chance that a warning, or rain that falls already, says otherwise about. */
function chanceLine(kind: Falls, pop: number, some: number, when: string | null, falls: boolean, maybe: boolean, { t, warned }: DetailSay): string | null {
  if (pop < some && (warned || falls)) return null;
  const vars = { pop, what: t(kind) };
  // "0%" would be surer than anybody is. The same line as everywhere on the page (`NO_CHANCE`).
  if (pop < NO_CHANCE) return t(maybe ? "Little chance of {what}." : "No {what} expected.", vars);
  return when ? t("{pop}% chance of {what} {when}.", { ...vars, when }) : t("{pop}% chance of {what}.", vars);
}

const windLine = (mean: string | null, dir: number | null | undefined, gust: string | null, t: Translator) =>
  mean &&
  (finite(dir) ? t(gust ? "Wind {speed} from the {dir}, gusts to {gust}." : "Wind {speed} from the {dir}.", { speed: mean, dir: t(compassWord(dir)), gust: gust ?? "" }) : t(gust ? "Wind {speed}, gusts to {gust}." : "Wind {speed}.", { speed: mean, gust: gust ?? "" }));

const said = (lines: readonly (string | null)[]) => lines.filter((x) => x != null).map(oneStop);

const DRY = new Set(["clear", "partly", "cloudy", "fog"]);
/** ": Clear" after a name, unless what the page shows says otherwise. */
const skyOf = (name: string, code: number | null | undefined, at: number, current: boolean, { t, stern, until = 0 }: DetailSay, words = t(skyName(code))) =>
  (stern && current) || (at < until && DRY.has(describeCode(code).scene)) ? name : `${name}: ${words}`;

/** The hour that begins at `i`: "4 PM" is from 4 to 5. */
export function hourDetail(f: Forecast, i: number, say: DetailSay): Detail {
  const { t, units, now, warned } = say;
  const fmt = formatters(units);
  const h = f.hourly;
  const at = h.time[i]! * 1000;
  const r = fallsIn(f, i);
  const code = h.code[r];
  const name = at <= now ? t("Now") : fmtIn(f.timezone, { hour: "numeric" }, t.locale).format(at);
  const lines: (string | null)[] = [];
  const pop = h.precipProb[r];
  const mm = h.precip[r];
  const kind = kindAt(code, h.temp[r], h.snowfall[r]);
  const quarters = quartersOf(f, at);
  const falling = at <= now && fallsNow(f, now);
  // The hour's own amount can be the Blend's, the quarters are the best match's: where they have more, they are believed.
  // The Weather Service's amounts are for six hours, only spread over them here.
  const more = finite(mm) && !warned && f.source !== "nws" && quarters && (quarters.force !== "light" || quarters.sum > convertBack(hourLimit(mm, h.temp[r], units.precip), units.precip));
  const heavy = more && (quarters.force === "heavy" || mm >= 5);
  // Heavy rain in the quarters with a small chance for the hour: "it" needs to be named, and the chance is part of it.
  const some = someChance(f);
  const small = heavy && (pop ?? 0) < some;
  if (small && falling) lines.push(t("{what} now.", { what: t(NAME[kind]) }));
  else if (finite(pop)) lines.push(chanceLine(kind, pop, some, hourSpan(f.timezone, at, at + HOUR, t, { from: true }), !small && (quarters?.sum ?? 0) >= WET_MM, falling || Math.max(mm ?? 0, quarters?.sum ?? 0) >= WET_MM || isStorm(code), say));
  if (finite(mm) && !warned && f.source !== "nws") {
    const light = hourWord(f, r) === "light";
    if (more) {
      if (heavy) lines.push(t(!small || falling ? "It may be heavy." : kind === "snow" ? "If it snows, it may be heavy." : "If it rains, it may be heavy."));
    } else if ((pop ?? 100) >= some) {
      if (kind === "snow") {
        if (light) lines.push(t(falling ? "Most likely light." : "If it snows, most likely light."));
      } else if (f.mixed) {
        lines.push(...rainLines(mm, h.temp[r], falling || (pop ?? 100) >= SURE, light, say, harms(f, r)));
      } else {
        const amount = rough(mm, units.precip);
        if (amount) lines.push(t("The forecast has about {amount} for the hour.", { amount }));
      }
    }
  }
  const temp = finite(h.temp[i]) ? fmt.temp(h.temp[i]) : null;
  const feels = finite(h.feelsLike[i]) ? fmt.temp(h.feelsLike[i]) : null;
  if (temp) lines.push(feels && feels !== temp ? t("{temp}, feels like {feels}.", { temp, feels }) : `${temp}.`);
  const wind = windLine(finite(h.wind10[i]) ? fmt.wind(h.wind10[i]) : null, h.dir10[i], finite(h.gust10[r]) ? fmt.wind(h.gust10[r]) : null, t);
  if (wind) lines.push(wind);
  return { title: skyOf(name, code, at, at <= now, say), lines: said(lines) };
}

/** Day `i`; today's rain is what is still to come. */
export function dayDetail(f: Forecast, i: number, say: DetailSay): Detail {
  const { t, units, now, warned } = say;
  const fmt = formatters(units);
  const d = f.daily;
  const ahead = i - todayIndex(f, now);
  const lines: (string | null)[] = [];
  const pop = d.precipProbMax[i];
  const end = d.time[i + 1] ?? d.time[i]! + 86_400;
  const hours = f.hourly.time.flatMap((s, j) => (s > d.time[i]! && s <= end ? [j] : []));
  const { kind, snows } = dayFalls(f, i, now);
  const some = someChance(f);
  if (finite(pop)) lines.push(chanceLine(kind, pop, some, ahead === 0 ? t("in the rest of the day") : null, ahead === 0 && fallsNow(f, now), maybeWet(f, i, now) || (ahead === 0 && fallsNow(f, now)), say));
  // Part of a day's hours would make a small amount of a wet day. Snow has its own line in the row, as a depth.
  const whole = hours.length >= 23 && hours.every((j) => finite(f.hourly.precip[j]));
  // How hard: beside a warning only what's heavy.
  const toCome = hours.filter((j) => f.hourly.time[j]! * 1000 > now);
  const harm = toCome.some((j) => harms(f, j));
  const most = Math.max(0, ...toCome.map((j) => f.hourly.precip[j] ?? 0));
  if (whole && (pop ?? 100) >= some && most >= WET_MM && !snows && kind === "rain") {
    const force = forceWords(most, !!warned || harm, Math.max(...toCome.map((j) => f.hourly.temp[j] ?? 99)));
    if (force) lines.push(t(force));
  }
  // Of today's next hours the 15-minute figures may have more.
  const extra = hours.reduce((sum, j) => sum + (f.hourly.time[j]! * 1000 > now ? Math.max(0, (quartersOf(f, f.hourly.time[j]! * 1000 - HOUR)?.sum ?? 0) - (f.hourly.precip[j] ?? 0)) : 0), 0);
  const left = ahead === 0 ? rainToCome(f, now) : null;
  const mm = ahead === 0 ? left == null ? null : left + extra : whole ? d.precipSum[i] : null;
  // No amount with thunder or ice: a storm brings more than its forecast, and of ice little is enough.
  if (finite(mm) && !warned && !harm && (pop ?? 100) >= some && !snows && kind !== "snow") {
    const amount = rough(mm, units.precip);
    if (f.mixed && amount) lines.push(t("The forecast has about {amount}.", { amount }));
    // From 68 °F on too many days bring more: 24 of 100, and 36 with less than 0.1 in forecast (40 airports, 2024 and 2025).
    const warm = toCome.some((j) => (f.hourly.temp[j] ?? 0) >= 20) && (ahead === 0 || mm < 0.25 * IN);
    if (f.mixed && !warm) lines.push(limitLine(under(dayLimit(mm, ahead), units.precip), (ahead === 0 && fallsNow(f, now)) || (pop ?? 0) >= SURE, false, say));
    else if (!f.mixed && amount) lines.push(t("The forecast has about {amount} in all.", { amount }));
  }
  if (finite(d.tMax[i]) && finite(d.tMin[i])) {
    const [hi, lo] = [fmt.temp(d.tMax[i]), fmt.temp(d.tMin[i])];
    const range = DAY_RANGE_SHOWN ? dayRange(f, i, now) : null;
    const ends = ([from, to]: readonly [number, number]) => ({ from: fmt.temp(from), to: fmt.temp(to) });
    if (range) lines.push(t("High {hi}, most likely between {from} and {to}.", { hi, ...ends(range.high) }), t("Low {lo}, most likely between {from} and {to}.", { lo, ...ends(range.low) }));
    else lines.push(t("High {hi}, low {lo}.", { hi, lo }));
  }
  const wind = finite(d.windMax[i]) ? fmt.wind(d.windMax[i]) : null;
  const gust = finite(d.gustMax[i]) ? fmt.wind(d.gustMax[i]) : null;
  if (wind) lines.push(t(gust ? "Wind up to {speed}, gusts to {gust}." : "Wind up to {speed}.", { speed: wind, gust: gust ?? "" }));
  const name = dayFmtIn(f.timezone, { weekday: "long", month: "long", day: "numeric" }, t.locale).format(middayOf(d.time[i]!));
  const words = dayWords(d.code[i] ?? null, dayCourse(f, i, now), t(skyName(d.code[i])), t, (ms) => atHour(f.timezone, ms, t), Math.max(now, d.time[i]! * 1000));
  return { title: skyOf(ahead === 0 ? t("Today") : name, d.code[i], d.time[i]! * 1000, ahead === 0, say, words), lines: said(lines) };
}
