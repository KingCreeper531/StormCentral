/**
 * What a tapped hour or day says, in whole sentences (components/charts/forecast-detail). Loaded with the first tap.
 *
 * An amount is said as it's known. For one hour that's little: with 0.3 in forecast, the middle half of the wet hours
 * measured 0.07 to 0.32 in. So it says what it mostly stays under. At 177 airports, on days not used to choose the
 * limits, 83 of 100 wet hours and 78 to 83 of 100 wet days did.
 */
import type { Forecast } from "../api/open-meteo";
import { NO_CHANCE } from "../day-chance";
import { compassWord } from "../geo";
import type { Translator } from "../i18n/core";
import { fallsIn, skyName } from "./hour-row";
import { hourWord } from "./hour-word";
import { intensityOf, precipKind, SLOT_MS, WET_MM, type RainIntensity } from "./rain-outlook";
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
const IN = 25.4;
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

const convertBack = (v: number, u: PrecipUnit) => (u === "in" ? v * IN : v);

/** Round figures an amount can stay under, in the reader's unit. */
const STEPS: Record<PrecipUnit, readonly number[]> = { in: [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 20], mm: [2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 300, 500] };
const under = (mm: number, u: PrecipUnit) => {
  const v = convertPrecip(mm, u) - 1e-6;
  return `${STEPS[u].find((s) => s >= v) ?? STEPS[u].at(-1)!}\u00a0${u}`;
};

/** What an hour's rain mostly stays under, in the reader's unit: a step more from 68 °F on. Never under the forecast's own amount: from 7.6 mm on there's no limit (`rainLines`). */
export function hourLimit(mm: number, tempC: number | null | undefined, u: PrecipUnit): number {
  const k = (mm < 1.65 ? 0 : mm < 3.8 ? 1 : 2) + ((tempC ?? 20) < 20 ? 0 : 1);
  return (u === "in" ? [0.1, 0.2, 0.3, 0.5] : [3, 5, 8, 12])[k]!;
}
/** The same for a day (mm), `ahead` days from now; never under what the forecast itself has. */
export const dayLimit = (mm: number, ahead: number): number => Math.max(mm, ahead < 3 ? 0.06 * IN + 1.4 * mm : 0.25 * IN + 0.75 * mm);

/** An amount the forecast has, with one figure: more would say it's known better than it is. */
function rough(mm: number, u: PrecipUnit): string | null {
  const v = convertPrecip(mm, u);
  return v < (u === "in" ? 0.01 : 0.1) ? null : `${Number(v.toPrecision(1))}\u00a0${u}`;
}

type Kind = "rain" | "snow" | "freezing rain" | "rain or snow";
const NAME: Record<Kind, string> = { rain: "Rain", snow: "Snow", "freezing rain": "Freezing rain", "rain or snow": "Rain or snow" };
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
function rainLines(mm: number, tempC: number | null | undefined, sure: boolean, light: boolean, say: DetailSay): string[] {
  const u = say.units.precip;
  const heavy = mm >= 5 ? [say.t("It may be heavy.")] : [];
  return mm >= 7.6 ? heavy : [...heavy, limitLine(`${hourLimit(mm, tempC, u)}\u00a0${u}`, sure, light, say)];
}

/** Thunder in the name: then "no rain" would be too much. */
const orStorm = (code: number | null | undefined, mm: number) => ((code ?? 0) >= 95 ? Math.max(mm, WET_MM) : mm);

/** Null for a small chance that a warning, or rain that falls already, says otherwise about. */
function chanceLine(kind: Kind, pop: number, when: string | null, falls: boolean, mm: number, { t, warned }: DetailSay, code?: number | null): string | null {
  if (pop < 20 && (warned || falls)) return null;
  const vars = { pop, what: t(kind) };
  // "0%" would be surer than anybody is. The same line as everywhere on the page (`NO_CHANCE`).
  if (pop < NO_CHANCE) return orStorm(code, mm) < WET_MM ? t("No {what} expected.", vars) : t("Little chance of {what}.", vars);
  return when ? t("{pop}% chance of {what} {when}.", { ...vars, when }) : t("{pop}% chance of {what}.", vars);
}

const windLine = (mean: string | null, dir: number | null | undefined, gust: string | null, t: Translator) =>
  mean &&
  (finite(dir) ? t(gust ? "Wind {speed} from the {dir}, gusts to {gust}." : "Wind {speed} from the {dir}.", { speed: mean, dir: t(compassWord(dir)), gust: gust ?? "" }) : t(gust ? "Wind {speed}, gusts to {gust}." : "Wind {speed}.", { speed: mean, gust: gust ?? "" }));

const said = (lines: readonly (string | null)[]) => lines.filter((x) => x != null).map(oneStop);

const DRY = new Set(["clear", "partly", "cloudy", "fog"]);
/** ": Clear" after a name, unless what the page shows says otherwise. */
const skyOf = (name: string, code: number | null | undefined, at: number, current: boolean, { t, stern, until = 0 }: DetailSay) =>
  (stern && current) || (at < until && DRY.has(describeCode(code).scene)) ? name : `${name}: ${t(skyName(code))}`;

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
  const small = heavy && (pop ?? 0) < 20;
  if (small && falling) lines.push(t("{what} now.", { what: t(NAME[kind]) }));
  else if (finite(pop)) lines.push(chanceLine(kind, pop, hourSpan(f.timezone, at, at + HOUR, t, { from: true }), !small && (quarters?.sum ?? 0) >= WET_MM, Math.max(mm ?? 0, quarters?.sum ?? 0, falling ? WET_MM : 0), say, code));
  if (finite(mm) && !warned && f.source !== "nws") {
    const light = hourWord(f, r) === "light";
    if (more) {
      if (heavy) lines.push(t(!small || falling ? "It may be heavy." : kind === "snow" ? "If it snows, it may be heavy." : "If it rains, it may be heavy."));
    } else if ((pop ?? 100) >= 20) {
      if (kind === "snow") {
        if (light) lines.push(t(falling ? "Most likely light." : "If it snows, most likely light."));
      } else if (f.mixed) {
        lines.push(...rainLines(mm, h.temp[r], falling || (pop ?? 100) >= SURE, light, say));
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
  const total = (s: readonly (number | null)[]) => hours.reduce((sum, j) => sum + (s[j] ?? 0), 0);
  // 7 mm of water are about 10 cm of snow. A flake or two in a day of rain doesn't make it a day of snow.
  const snows = total(f.hourly.snowfall) / 0.7 > 0.2 * total(f.hourly.precip);
  const kind = kindAt(d.code[i], d.tMax[i], snows ? 1 : 0);
  if (finite(pop)) lines.push(chanceLine(kind, pop, ahead === 0 ? t("in the rest of the day") : null, ahead === 0 && fallsNow(f, now), ahead === 0 ? Math.max(rainToCome(f, now) ?? 0, fallsNow(f, now) ? WET_MM : 0) : (d.precipSum[i] ?? 0), say, d.code[i]));
  // Part of a day's hours would make a small amount of a wet day. Snow has its own line in the row, as a depth.
  const whole = hours.length >= 23 && hours.every((j) => finite(f.hourly.precip[j]));
  // Of today's next hours the 15-minute figures may have more.
  const extra = hours.reduce((sum, j) => sum + (f.hourly.time[j]! * 1000 > now ? Math.max(0, (quartersOf(f, f.hourly.time[j]! * 1000 - HOUR)?.sum ?? 0) - (f.hourly.precip[j] ?? 0)) : 0), 0);
  const left = ahead === 0 ? rainToCome(f, now) : null;
  const mm = ahead === 0 ? left == null ? null : left + extra : whole ? d.precipSum[i] : null;
  if (finite(mm) && !warned && (pop ?? 100) >= 20 && !snows && kind !== "snow") {
    const amount = rough(mm, units.precip);
    if (f.mixed) lines.push(limitLine(under(dayLimit(mm, ahead), units.precip), (ahead === 0 && fallsNow(f, now)) || (pop ?? 0) >= SURE, false, say));
    else if (amount) lines.push(t("The forecast has about {amount} in all.", { amount }));
  }
  if (finite(d.tMax[i]) && finite(d.tMin[i])) lines.push(t("High {hi}, low {lo}.", { hi: fmt.temp(d.tMax[i]), lo: fmt.temp(d.tMin[i]) }));
  const wind = finite(d.windMax[i]) ? fmt.wind(d.windMax[i]) : null;
  const gust = finite(d.gustMax[i]) ? fmt.wind(d.gustMax[i]) : null;
  if (wind) lines.push(t(gust ? "Wind up to {speed}, gusts to {gust}." : "Wind up to {speed}.", { speed: wind, gust: gust ?? "" }));
  const name = dayFmtIn(f.timezone, { weekday: "long", month: "long", day: "numeric" }, t.locale).format(middayOf(d.time[i]!));
  return { title: skyOf(ahead === 0 ? t("Today") : name, d.code[i], d.time[i]! * 1000, ahead === 0, say), lines: said(lines) };
}
