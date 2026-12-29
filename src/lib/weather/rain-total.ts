/**
 * How hard it will rain and how much more, under the heading of the next hours. Said as it's known: the forecast's own
 * amount with "about", what it mostly stays under, and "light to moderate" where an hour's word would be wrong too often
 * (hour-word.ts). Nothing makes it small beside a flood alert or a storm, with thunder or ice in the hours themselves or
 * the six after them, or before heavy rain in those: there the amount goes unsaid too, but for an inch and more beside a
 * flood alert that isn't a Flash Flood Warning (41 of 100 such rains brought more than forecast).
 *
 * "Usually no more than" is `dayLimit`, counted anew for the hours left (40 airports, 2024 and 2025, the Blend's own
 * amounts, the next 12 hours): below 68 °F 90 of 100 stayed under it, from there on 80, and with less than 0.1 in forecast
 * 13 of 100 brought twice as much or more. So it's only said when it's cooler.
 */
import type { Forecast } from "../api/open-meteo";
import { isIce, isStorm } from "../day-chance";
import { dayLimit, rough, under } from "./amounts";
import { WET_MM } from "./rain-outlook";
import { atHour, oneStop } from "./say-time";
import type { Say } from "./sentences";
import { describeCode } from "./wmo";

const HOUR = 3_600_000;
/** Millimetres in an hour: from here on the National Weather Service calls rain heavy, and from 5 on it often is. */
const HEAVY = 7.6;
const MAY_BE_HEAVY = 5;
const LIGHT = 2;
/** In 15 minutes, as in the bars' own words (rain-outlook). */
const HEAVY_15 = 2;
/** A smaller amount (mm) than an inch isn't said beside a flood alert. */
const MUCH = 25;
/** °C: 68 °F. */
const WARM = 20;
/** So many hours after the last one are looked at for heavy rain, thunder and ice. */
const AFTER = 6;

export interface RainTotal {
  /** "It may be heavy at times." */
  force: string | null;
  /** "About 0.8 in more by 6 AM, usually no more than 1.5 in. It goes on after that." */
  total: string | null;
  /** Beside a flood alert: "The heaviest rain can be missing from this. Go by the Flash Flood Warning." */
  flood: string | null;
}

/** Thunder, ice, or rain that may freeze: no word makes such an hour small. */
export const harms = (f: Forecast, i: number): boolean => isStorm(f.hourly.code?.[i]) || isIce(f.hourly.code?.[i] ?? 0) || ((f.hourly.precip[i] ?? 0) >= WET_MM && (f.hourly.temp[i] ?? 99) <= 0);

/** How hard, by the most rain (mm) in one of the hours; `careful`: only what's heavy. Never light from 68 °F on (`warmest`, °C), where a shower passes by or pours (hour-word.ts). */
export const forceWords = (most: number, careful: boolean, warmest: number): string | null =>
  most >= HEAVY ? "Heavy at times." : most >= MAY_BE_HEAVY ? "It may be heavy at times." : careful || (most < LIGHT && warmest >= WARM) ? null : most < LIGHT ? "Mostly light." : "Light to moderate, by the forecast.";

/** Up to `end` (ms), midnight or 6 AM (`lastHour`). `flood`: the name of a flood alert in effect; `wary`: a storm, or any alert about rain, or none can be checked; `missed`: an airport nearby has rain that the forecast hasn't, so nothing is called light and no amount is "usually no more", but what comes is still told. Null for snow, whose depth has a line of its own, when nothing more falls, and when an hour is missing. */
export function rainTotal(f: Forecast, say: Say, end: number | null, { flood, wary, missed }: { flood: string | null; wary: boolean; missed?: boolean }): RainTotal | null {
  const { t, now, units } = say;
  const beside = flood && t("The heaviest rain can be missing from the forecast. Go by the {event}.", { event: t(flood) });
  const nothing = beside ? { force: null, total: null, flood: beside } : null;
  if (end == null) return nothing;
  const { time, precip, snowfall, temp } = f.hourly;
  const quarters = (f.minutely15?.time ?? []).map((s, k) => ({ to: s * 1000, mm: f.minutely15!.precip[k] ?? null }));
  const list = time.flatMap((s, i) => (s * 1000 > now && s * 1000 <= end ? [i] : []));
  // Every hour up to the end, or the time named would be later than what's counted.
  if (!list.length || list.length !== Math.ceil((end - now) / HOUR) || list.some((i) => precip[i] == null || (snowfall[i] ?? 0) > 0)) return nothing;
  const hours = list.map((i) => {
    const to = time[i]! * 1000;
    const parts = quarters.filter((q) => q.to > now && q.to <= to && q.to > to - HOUR && q.mm != null);
    const sum = parts.reduce((a, q) => a + q.mm!, 0);
    // The hour we're in counts for what's left of it; where the 15 minutes have more than an hour's amount, they are believed.
    return { mm: Math.max(precip[i]! * Math.min(1, (to - now) / HOUR), sum), rate: Math.max(precip[i]!, sum), heavy: parts.some((q) => q.mm! >= HEAVY_15) };
  });
  const mm = hours.reduce((a, h) => a + h.mm, 0);
  if (mm < WET_MM) return nothing;

  // What comes after the time named, as long as it goes on.
  const next = list.at(-1)! + 1;
  const dry = precip.findIndex((x, i) => i >= next && (x ?? 0) < WET_MM);
  const after = precip.slice(next, Math.min(next + AFTER, dry < 0 ? Infinity : dry)) as number[];
  // Also after a dry hour or two: whoever reads "mostly light" leaves the car where it is.
  const pours = precip.slice(next, next + AFTER).some((x, i) => (x ?? 0) >= MAY_BE_HEAVY || harms(f, next + i));
  // Also what falls now by a report nearby, which the forecast's hours don't have.
  const here = f.current;
  // Snow by an airport, over hours of rain (lib/aviation/word): their melted inches would read as its depth, and nothing calls it light.
  const snows = !!here?.falls && describeCode(here.code).scene === "snow";
  const careful = wary || missed || flood != null || snows;
  const harm = list.some((i) => harms(f, i)) || (!!here?.falls && (isStorm(here.code) || isIce(here.code ?? 0)));
  const warmest = Math.max(...list.map((i) => temp[i] ?? 99));
  const most = Math.max(...hours.map((h) => h.rate));
  const force = forceWords(most >= HEAVY || !hours.some((h) => h.heavy) ? most : MAY_BE_HEAVY, careful || harm || pours, warmest);
  // An amount only where it can't calm anybody wrongly: none with thunder or ice, before heavy rain, in a storm, or when the alerts aren't known.
  const amount = harm || pours || snows || (flood ? mm < MUCH || /flash flood warning/i.test(flood) : wary) ? null : rough(mm, units.precip, careful);
  const by = atHour(f.timezone, end, t);
  const total = !amount ? null : f.mixed && !careful && warmest < WARM ? t("About {amount} more by {time}, usually no more than {most}.", { amount, time: by, most: under(dayLimit(mm, 0), units.precip) }) : t("About {amount} more by {time}.", { amount, time: by });
  const on = !after.length || !total ? null : t("It goes on after that.");
  return { force: force && t(force), total: total && [oneStop(total), on].filter(Boolean).join(" "), flood: beside };
}
