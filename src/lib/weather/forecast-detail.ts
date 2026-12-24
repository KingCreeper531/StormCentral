/**
 * What a tapped hour or day says, in whole sentences (components/charts/forecast-detail). Loaded with the first tap.
 *
 * An amount is said as it's known. For one hour that's little: with 0.3 in forecast, the middle half of the wet hours
 * measured 0.07 to 0.32 in. So it says what it mostly stays under. At 177 airports, on days not used to choose the
 * limits, 83 of 100 wet hours and 78 to 83 of 100 wet days did.
 */
import type { Forecast } from "../api/open-meteo";
import { compassWord } from "../geo";
import type { Translator } from "../i18n/core";
import { fallsIn, hourWord } from "./hour-word";
import { precipKind } from "./rain-outlook";
import { rainToCome } from "./rain-to-come";
import { hourSpan, oneStop } from "./say-time";
import { convertPrecip, formatters, type PrecipUnit, type UnitPrefs } from "./units";
import { dayFmtIn, fmtIn, middayOf, todayIndex } from "./view";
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
  /** A warning is in effect: no sentence that makes little of the rain or snow. */
  warned?: boolean;
}

const HOUR = 3_600_000;
/** From this chance (%) on there's no "if it rains". */
const SURE = 80;
const IN = 25.4;
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Round figures an amount can stay under, in the reader's unit. */
const STEPS: Record<PrecipUnit, readonly number[]> = { in: [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 20], mm: [3, 5, 8, 12, 20, 25, 40, 50, 75, 100, 150, 200, 300, 500] };
const under = (mm: number, u: PrecipUnit) => {
  const v = convertPrecip(mm, u) - 1e-6;
  return `${STEPS[u].find((s) => s >= v) ?? STEPS[u].at(-1)!}\u00a0${u}`;
};

/** What an hour's rain mostly stays under (mm): a step more from 68 °F on. */
export function hourLimit(mm: number, tempC: number | null | undefined): number {
  const k = (mm < 1.65 ? 0 : mm < 3.8 ? 1 : 2) + ((tempC ?? 20) < 20 ? 0 : 1);
  return [0.1, 0.2, 0.3, 0.5][k]! * IN;
}
/** The same for a day, `ahead` days from now; never under what the forecast itself has. */
export const dayLimit = (mm: number, ahead: number): number => Math.max(mm, ahead < 3 ? 0.06 * IN + 1.4 * mm : 0.25 * IN + 0.75 * mm);

/** An amount the forecast has, with one figure: more would say it's known better than it is. */
function rough(mm: number, u: PrecipUnit): string | null {
  const v = convertPrecip(mm, u);
  return v < (u === "in" ? 0.01 : 0.1) ? null : `${Number(v.toPrecision(1))}\u00a0${u}`;
}

type Kind = "rain" | "snow" | "freezing rain" | "rain or snow";
/** By the code where it names one: a little snow in the rain is still rain. */
function kindAt(code: number | null | undefined, tempC: number | null | undefined, cm: number | null | undefined): Kind {
  const { scene } = describeCode(code);
  if (scene === "freezing") return "freezing rain";
  if (scene === "snow") return "snow";
  if (scene === "rain" || scene === "drizzle" || scene === "storm" || scene === "hail") return "rain";
  const kind = (cm ?? 0) > 0 ? "snow" : precipKind(tempC);
  return kind === "mix" ? "rain or snow" : kind;
}

/** The rain an amount stays under in most cases; `sure` without "if it rains". */
function limitLine(limit: number, sure: boolean, light: boolean, { t, units }: DetailSay): string {
  const vars = { amount: under(limit, units.precip) };
  if (light) return t(sure ? "Most likely light, usually no more than {amount}." : "If it rains, most likely light, usually no more than {amount}.", vars);
  return t(sure ? "Usually no more than {amount}." : "If it rains, usually no more than {amount}.", vars);
}

/** How hard it rains in an hour. From 5 mm on it may be heavy; from 10 mm on nothing else: one such hour in ten brought 0.9 in or more. */
function rainLines(mm: number, tempC: number | null | undefined, pop: number, light: boolean, say: DetailSay): string[] {
  const heavy = mm >= 5 ? [say.t("It may be heavy.")] : [];
  return mm >= 10 || say.warned ? heavy : [...heavy, limitLine(hourLimit(mm, tempC), pop >= SURE, light, say)];
}

/** The sky's name; without "light" or "heavy" where it's wet, which are said from the amount or not at all. */
function skyName(code: number | null | undefined): string {
  const { label, scene } = describeCode(code);
  return scene === "rain" || scene === "drizzle" ? "Rain" : scene === "snow" ? "Snow" : scene === "freezing" ? "Freezing rain" : label;
}

function chanceLine(kind: Kind, pop: number, when: string | null, { t }: DetailSay): string {
  const vars = { pop, what: t(kind) };
  // "0%" would be surer than anybody is.
  if (pop < 5) return t("Little chance of {what}.", vars);
  return when ? t("{pop}% chance of {what} {when}.", { ...vars, when }) : t("{pop}% chance of {what}.", vars);
}

const windLine = (mean: string | null, dir: number | null | undefined, gust: string | null, t: Translator) =>
  mean &&
  (finite(dir) ? t(gust ? "Wind {speed} from the {dir}, gusts to {gust}." : "Wind {speed} from the {dir}.", { speed: mean, dir: t(compassWord(dir)), gust: gust ?? "" }) : t(gust ? "Wind {speed}, gusts to {gust}." : "Wind {speed}.", { speed: mean, gust: gust ?? "" }));

/** Hour `i`. Its chance and amount are for the hour that ends then, from Google for the one that begins. */
export function hourDetail(f: Forecast, i: number, say: DetailSay): Detail {
  const { t, units, now, warned } = say;
  const fmt = formatters(units);
  const h = f.hourly;
  const at = h.time[i]! * 1000;
  /** The hour its rain is from: for "Now" the one we're in. */
  const r = fallsIn(f, i, now);
  const from = h.time[r]! * 1000 - (f.source === "google" ? 0 : HOUR);
  const name = at <= now ? t("Now") : fmtIn(f.timezone, { hour: "numeric" }, t.locale).format(at);
  const lines: string[] = [];
  const pop = h.precipProb[r];
  const mm = h.precip[r];
  const kind = kindAt(h.code[r], h.temp[r], h.snowfall[r]);
  if (finite(pop)) lines.push(chanceLine(kind, pop, hourSpan(f.timezone, from, from + HOUR, t, { from: true }), say));
  // The Weather Service's amounts are for six hours, only spread over them here.
  if (finite(mm) && f.source !== "nws" && (pop ?? 100) >= 20) {
    const light = !warned && hourWord(f, r) === "light";
    if (kind === "snow") {
      if (light) lines.push(t("If it snows, most likely light."));
    } else if (f.mixed) {
      lines.push(...rainLines(mm, h.temp[r], pop ?? 100, light, say));
    } else if (!warned) {
      const amount = rough(mm, units.precip);
      if (amount) lines.push(t("The forecast has about {amount} for the hour.", { amount }));
    }
  }
  const temp = finite(h.temp[i]) ? fmt.temp(h.temp[i]) : null;
  const feels = finite(h.feelsLike[i]) ? fmt.temp(h.feelsLike[i]) : null;
  if (temp) lines.push(feels && feels !== temp ? t("{temp}, feels like {feels}.", { temp, feels }) : `${temp}.`);
  const wind = windLine(finite(h.wind10[i]) ? fmt.wind(h.wind10[i]) : null, h.dir10[i], finite(h.gust10[i]) ? fmt.wind(h.gust10[i]) : null, t);
  if (wind) lines.push(wind);
  return { title: `${name}: ${t(skyName(h.code[i]))}`, lines: lines.map(oneStop) };
}

/** Day `i`; today's rain is what is still to come. */
export function dayDetail(f: Forecast, i: number, say: DetailSay): Detail {
  const { t, units, now, warned } = say;
  const fmt = formatters(units);
  const d = f.daily;
  const ahead = i - todayIndex(f, now);
  const lines: string[] = [];
  const pop = d.precipProbMax[i];
  const end = d.time[i + 1] ?? d.time[i]! + 86_400;
  const hours = f.hourly.time.flatMap((s, j) => (s > d.time[i]! && s <= end ? [j] : []));
  const snows = hours.some((j) => (f.hourly.snowfall[j] ?? 0) > 0);
  const kind = kindAt(d.code[i], d.tMax[i], snows ? 1 : 0);
  if (finite(pop)) lines.push(chanceLine(kind, pop, ahead === 0 ? t("in the rest of the day") : null, say));
  // Part of a day's hours would make a small amount of a wet day. Snow has its own line in the row, as a depth.
  const whole = hours.length >= 23 && hours.every((j) => finite(f.hourly.precip[j]));
  const mm = ahead === 0 ? rainToCome(f, now) : whole ? d.precipSum[i] : null;
  if (finite(mm) && !warned && (pop ?? 100) >= 20 && !snows && kind !== "snow") {
    const amount = rough(mm, units.precip);
    if (f.mixed) lines.push(limitLine(dayLimit(mm, ahead), (pop ?? 0) >= SURE, false, say));
    else if (amount) lines.push(t("The forecast has about {amount} in all.", { amount }));
  }
  if (finite(d.tMax[i]) && finite(d.tMin[i])) lines.push(t("High {hi}, low {lo}.", { hi: fmt.temp(d.tMax[i]), lo: fmt.temp(d.tMin[i]) }));
  const wind = finite(d.windMax[i]) ? fmt.wind(d.windMax[i]) : null;
  const gust = finite(d.gustMax[i]) ? fmt.wind(d.gustMax[i]) : null;
  if (wind) lines.push(t(gust ? "Wind up to {speed}, gusts to {gust}." : "Wind up to {speed}.", { speed: wind, gust: gust ?? "" }));
  const name = dayFmtIn(f.timezone, { weekday: "long", month: "long", day: "numeric" }, t.locale).format(middayOf(d.time[i]!));
  return { title: `${ahead === 0 ? t("Today") : name}: ${t(skyName(d.code[i]))}`, lines: lines.map(oneStop) };
}
