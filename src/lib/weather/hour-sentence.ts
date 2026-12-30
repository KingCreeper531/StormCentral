import type { Forecast } from "../api/forecast-shape";
import { chanceIn, ICE_SAID, isIce, isStorm } from "../day-chance";
import { isHeavySnow, type DayFalls } from "../day-code";
import { dayCourse } from "../day-course";
import { translator, type Lang } from "../i18n/core";
import { atHour, oneStop } from "./say-time";
import { hourSaid, quietHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";

/** From this hour of the place's clock on a briefing looks into the night, and has the page's own first sentence. */
export const NOON = 12;
/** From this one on nobody says "No rain expected" without knowing the night. */
export const EVENING = 17;

/** The hour of the place's clock. */
export const hourThere = (f: Pick<Forecast, "utcOffsetSeconds">, at: number) => new Date(at + f.utcOffsetSeconds * 1000).getUTCHours();

const HOUR = 3600;
const LIKELY = 50;
/** More would push the high and the low out of a notification; only what the day's own words name goes beyond it. */
const MOST = 2;

/**
 * What the sentence has no word for, or leaves out, by its first hour up to 9 AM: "Heavy freezing rain from 8 PM.", "Hail
 * possible from 4 AM.", "With hail." It's as sure as its hours are. Ice, heavy snow and thunder only of today, which is what
 * a briefing always told. Whatever the day's own words name (`dayCourse`) is named here too, however unlikely; and beside
 * "Little chance of rain" nothing else.
 */
function besides(f: Forecast, i: number, said: string, lang: Lang): string {
  const t = translator(lang);
  const { time, code, precipProb } = f.hourly;
  const now = time[i]!;
  const today = now + (24 - hourThere(f, now * 1000)) * HOUR;
  const has = (...words: string[]) => words.some((x) => said.toLowerCase().includes(t(x).toLowerCase()));
  const thunder = has("thunderstorms");
  // The day's own words, for the hours it still has.
  const day = f.daily.time.findLastIndex((x) => x <= now);
  const course = dayCourse(f, day, now * 1000);
  const own = course?.code ?? f.daily.code[day] ?? 0;
  const run = (kind: DayFalls, worst = false) => !!course?.runs.some((r) => r.kind === kind && (!worst || r.heavy != null));
  /** The gravest first: what it's called, its codes, whether the sentence has it, whether the day's own words do, and up to when it counts. */
  const kinds: [what: string, is: (c: number) => boolean, has: boolean, named: boolean, until?: number][] = [
    ["heavy freezing rain", (c) => c === 57 || c === 67, has("Heavy freezing rain", "Heavy freezing drizzle"), own === 57 || own === 67 || run("ice", true)],
    [thunder ? "hail" : "thunderstorms with hail", (c) => c > 95, false, own > 95 || run("storm", true)],
    ["freezing rain", isIce, has("freezing rain", "Freezing drizzle"), isIce(own) || run("ice"), today],
    ["heavy snow", isHeavySnow, has("heavy snow"), isHeavySnow(own) || run("snow", true), today],
    ["thunderstorms", isStorm, thunder, isStorm(own) || run("storm"), today],
    ["violent showers", (c) => c === 82, has("Violent showers"), own === 82],
    ["heavy rain", (c) => c === 65, has("Heavy rain"), own === 65],
    ["freezing fog", (c) => c === 48, false, own === 48],
    ["fog", (c) => c === 45, false, own === 45],
  ];
  const little = /^(?:Little|Poca)/.test(said);
  const told: string[] = [];
  let dayTold = false;
  // What falls already stands first: "With hail, heavy freezing rain from 8 PM."
  const falling: string[] = [];
  const list = kinds.flatMap(([what, is, known, named, until = today + 9 * HOUR]) => {
    // "Heavy freezing rain" and "thunderstorms with hail" have said the milder one.
    if (known || (little && !named) || (told.length >= MOST && !named) || told.some((x) => x.includes(what))) return [];
    // Heavy snow too unlikely to show for its hours is in the forecast's own codes.
    const all = time.flatMap((x, k) => (x > now && x <= until && (is(code[k] ?? 0) || (named && is(f.codes?.[k] ?? 0))) && (named || !isIce(code[k] ?? 0) || (precipProb[k] ?? 100) >= ICE_SAID) ? [k] : []));
    if (!all.length) return [];
    const fog = what.endsWith("fog");
    const sure = all.find((k) => fog || (precipProb[k] ?? 100) >= LIKELY);
    const k = sure ?? all[0]!;
    const p = Math.round(chanceIn(f, all) ?? 100);
    told.push(what);
    if (k === i + 1 && sure) {
      falling.push(what === "hail" ? t("with hail") : t("{what} now", { what: t(what) }));
      return [];
    }
    if (k === i + 1 && p < LIKELY) return [t("{what} possible now", { what: t(what) })];
    const at = k === i + 1 ? now : time[k]! - HOUR;
    const vars = { p, what: t(what), time: dayTold ? atHour(f.timezone, at * 1000, t) : hourSaid(f, now * 1000, at * 1000, t) };
    // The day once.
    dayTold ||= at > today;
    return [t(sure ? "{what} from {time}" : p >= LIKELY ? "{p}% chance of {what} from {time}" : "{what} possible from {time}", vars)];
  });
  const text = [...falling, ...list].join(", ");
  return text && oneStop(`${text.charAt(0).toUpperCase()}${text.slice(1)}.`);
}

/**
 * The page's first sentence (`quietHeading`) for the full hour that begins at `f.hourly.time[i]`, by the forecast alone: what
 * the briefing says of rain, snow, ice, thunder and the sky. Without the word for now, an airport's report and the 15-minute
 * amounts, which are about one moment and not kept, and without the temperature, which the briefing has itself. "" where
 * nothing is left to say; null where it can't be told. `noDry`: a warning keeps it from promising dry weather.
 */
export function hourSentence(f: Forecast, i: number, lang: Lang, noDry: boolean): string | null {
  const time = f.hourly.time[i]!;
  // A chance of rain that nobody knows is told as that, not as dry weather.
  if (f.daily.precipProbMax[f.daily.time.findLastIndex((x) => x <= time)] == null) return null;
  const g: Forecast = { ...f, minutely15: null, current: { ...f.current, time, code: f.hourly.code[i + 1] ?? null, falls: false, reported: undefined, snowsOn: undefined, temp: f.hourly.temp[i] ?? null } as Forecast["current"] };
  try {
    const said = quietHeading(g, { t: translator(lang), units: UNIT_PRESETS.metric, now: time * 1000, noDry, noTemp: true }) ?? (noDry ? "" : null);
    return said == null ? null : `${said} ${besides(f, i, said, lang)}`.trim();
  } catch {
    return null; // The background script's clock doesn't know something the sentence asks of it.
  }
}
