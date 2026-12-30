import type { Forecast } from "./api/forecast-shape";
import { chanceIn, isStorm, someChance, SOME_CHANCE, withDayChances } from "./day-chance";
import { dayCourse, type DayCourse, type DayRun } from "./day-course";
import type { Lang } from "./i18n/core";
import { dayFalls, maybeWet, type Falls } from "./weather/day-rain";
import { hourSentence, hourThere, NOON } from "./weather/hour-sentence";
import { fallsIn, hourCode } from "./weather/hour-row";
import { currentHourIndex } from "./weather/view";
import { todayIndex } from "./weather/day-view";

/**
 * The forecast Android's own code uses while the app is closed, exactly as the
 * page and the background script worked it out: StoredForecast.java takes the
 * widgets' days and hours and the morning briefing's figures from it instead of
 * asking for a forecast of its own, which would say something else than the app.
 * Written by the page and the background script (native/runner/background).
 */
/** What a day is called from one of its hours on, where that isn't its own name any more: the snow after a morning's rain. */
export interface DayLeft {
  code: number;
  what: Falls;
  runs?: DayRun[];
}

export interface StoredForecast {
  lat: number;
  lon: number;
  /** When this forecast was loaded. */
  made: string;
  utcOffsetSeconds: number;
  /** The National Weather Service's: its chances are for blocks of hours, so no hour is the likeliest. */
  nws?: true;
  /** The National Blend is mixed in: a temperature asked for later is the best match's alone (StoredForecast.blend). */
  mixed?: true;
  /** From which chance (%) on a figure is due, where that isn't the usual 20 (`someChance`). */
  some?: number;
  /** °C, m/s; `date` is the place's local date, `what` falls unless it's rain; `wet`: an amount or thunder in the forecast, whatever the chance. */
  days: { date: string; code: number | null; hiC: number | null; loC: number | null; pop: number | null; gust: number | null; uv: number | null; what?: Falls; wet?: true; runs?: DayRun[] }[];
  /**
   * `say`: from noon to midnight what a briefing in that hour says of the weather up to the next morning (`hourSentence`), and
   * `wary` where a warning keeps it from promising dry weather, if that's something else. `rest`: the chance of rain or snow from the hour on to the end of its day, for a briefing sent hours after this was stored.
   */
  hours: { time: string; code: number | null; tempC: number | null; pop: number | null; rest: number | null; left?: DayLeft; say?: string; wary?: string }[];
  /** What `say` and `wary` are written in. */
  lang?: Lang;
  /** For the background script's next forecast of this place, which can't look it up itself (lib/valley). */
  deep?: number;
}

/** For the selected location, which the widgets show. */
export const STORED_KEY = "forecast";
/** For the place the briefing is about, when that's another one. */
export const STORED_HOME_KEY = "forecast-home";

const DAYS = 8;
// A widget shows and keeps 24 hours; the rest covers the hours this may be old by then.
const HOURS = 32;

/** The chance that it's wet between hour `i` and the end of its day, by the rule of the day's own (lib/day-chance). */
function restOfDay(f: Forecast, i: number): number | null {
  const { time } = f.hourly;
  const start = f.daily.time.findLastIndex((t) => t <= time[i]!);
  if (start < 0) return null;
  const end = f.daily.time[start + 1] ?? f.daily.time[start]! + 86_400;
  // An hour's chance is for what falls up to its time.
  return chanceIn(f, time.flatMap((t, j) => (t > time[i]! && t <= end ? [j] : [])));
}

/** Where they say more than the code does. */
const runsOf = (code: number | null | undefined, course: DayCourse | null): { runs?: DayRun[] } => (course && (course.runs.length > 1 || course.runs[0]!.heavy != null || course.runs[0]!.maybe || (isStorm(code) && course.runs[0]!.kind !== "storm")) ? { runs: course.runs } : {});

/** What day `k` is called at `at`, as the page has it then. Only with that day and the next: this is asked for every hour. */
function nameAt(f: Forecast, k: number, at: number): DayLeft {
  const daily = Object.fromEntries(Object.entries(f.daily).map(([key, s]) => [key, s?.slice(k, k + 2)])) as Forecast["daily"];
  const g = withDayChances({ ...f, daily }, null, at);
  const course = dayCourse(g, 0, at);
  return { code: g.daily.code[0] ?? 3, what: dayFalls(g, 0, at).kind, ...runsOf(g.daily.code[0], course) };
}

/** The same for hour `i`: only where it changes with the hours that are over. `whole`: the days' names from now on, each worked out once. */
function leftOfDay(f: Forecast, i: number, now: number, whole: Map<number, string>): { left?: DayLeft } {
  const at = Math.max(now, f.hourly.time[i]! * 1000);
  const k = f.daily.time.findLastIndex((t) => t * 1000 <= at);
  if (k < 0) return {};
  if (!whole.has(k)) whole.set(k, JSON.stringify(nameAt(f, k, Math.max(now, f.daily.time[k]! * 1000))));
  const left = nameAt(f, k, at);
  return JSON.stringify(left) === whole.get(k) ? {} : { left };
}

function saysAt(f: Forecast, i: number, lang: Lang): { say?: string; wary?: string } {
  const [say, wary] = [false, true].map((noDry) => hourSentence(f, i, lang, noDry));
  return say == null || wary == null ? {} : { say, ...(wary !== say && { wary }) };
}

export function storedForecast(at: { lat: number; lon: number }, f: Forecast, now: number, /** For the briefing's sentences; without it there are none. */ lang?: Lang): StoredForecast {
  const { daily: d, hourly: h, utcOffsetSeconds } = f;
  const days: StoredForecast["days"] = [];
  for (let i = todayIndex(f, now); i < d.time.length && days.length < DAYS; i++) {
    // Midday, so a day after a daylight-saving change still lands on its own date.
    const date = new Date((d.time[i]! + utcOffsetSeconds + 43_200) * 1000).toISOString().slice(0, 10);
    const { kind } = dayFalls(f, i, now);
    const course = dayCourse(f, i, now);
    days.push({ date, code: d.code[i] ?? null, hiC: d.tMax[i] ?? null, loC: d.tMin[i] ?? null, pop: d.precipProbMax[i] ?? null, gust: d.gustMax[i] ?? null, uv: d.uvMax[i] ?? null, ...(kind !== "rain" && { what: kind }), ...(maybeWet(f, i, now) && { wet: true as const }), ...runsOf(d.code[i], course) });
  }
  const hours: StoredForecast["hours"] = [];
  const whole = new Map<number, string>();
  for (let i = currentHourIndex(f, now); i < h.time.length && hours.length < HOURS; i++) {
    hours.push({ time: new Date(h.time[i]! * 1000).toISOString(), code: hourCode(f, i, now) ?? null, tempC: h.temp[i] ?? null, pop: h.precipProb[fallsIn(f, i)] ?? null, rest: restOfDay(f, i), ...leftOfDay(f, i, now, whole), ...(lang && hourThere(f, h.time[i]! * 1000) >= NOON && saysAt(f, i, lang)) });
  }
  // A page left open can hold an old forecast: its age is that of its conditions, not of this moment.
  const made = Math.min(now, f.current.time * 1000);
  return { lat: at.lat, lon: at.lon, made: new Date(made).toISOString(), utcOffsetSeconds, ...(f.source === "nws" && { nws: true as const }), ...(f.mixed && { mixed: true as const }), ...(someChance(f) !== SOME_CHANCE && { some: someChance(f) }), days, hours, ...(lang && { lang }), ...(f.deep != null && { deep: f.deep }) };
}
