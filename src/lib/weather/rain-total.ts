/**
 * How hard it will rain and how much more, under the heading of the next hours. Said as it's known: the forecast's own
 * amount with "about", what it mostly stays under (`dayLimit`, where that was measured), and "light to moderate" where an
 * hour's word would be wrong too often (hour-word.ts). Beside a flood alert or a storm nothing makes it small.
 */
import type { Forecast } from "../api/open-meteo";
import { dayLimit, rough, under } from "./amounts";
import { WET_MM } from "./rain-outlook";
import { atHour, oneStop } from "./say-time";

import type { Say } from "./sentences";

const HOUR = 3_600_000;
/** Millimetres in an hour: from here on the National Weather Service calls rain heavy, and from 5 on it often is. */
const HEAVY = 7.6;
const MAY_BE_HEAVY = 5;
const LIGHT = 2;
/** In 15 minutes, as in the bars' own words (rain-outlook). */
const HEAVY_15 = 2;
/** A smaller amount (mm) than an inch isn't said beside a flood alert. */
const MUCH = 25;

export interface RainTotal {
  /** "It may be heavy at times." */
  force: string | null;
  /** "About 0.8 in more by 6 AM, usually no more than 1.5 in." */
  total: string | null;
  /** Beside a flood alert: "The heaviest rain can be missing from this. Go by the Flash Flood Warning." */
  flood: string | null;
}

/** How hard, by the most rain (mm) in one of the hours; `careful`: only what's heavy. Never light from 68 °F on (`warmest`, °C), where a shower passes by or pours (hour-word.ts). */
export const forceWords = (most: number, careful: boolean, warmest: number): string | null =>
  most >= HEAVY ? "Heavy at times." : most >= MAY_BE_HEAVY ? "It may be heavy at times." : careful || (most < LIGHT && warmest >= 20) ? null : most < LIGHT ? "Mostly light." : "Light to moderate, by the forecast.";

/** Up to `end` (ms), midnight or 6 AM (`lastHour`). `flood`: the name of a flood alert in effect; `wary`: a storm, or any alert about rain, or none can be checked. Null for snow, whose depth has a line of its own, and when nothing more falls. */
export function rainTotal(f: Forecast, say: Say, end: number | null, { flood, wary }: { flood: string | null; wary: boolean }): RainTotal | null {
  const { t, now, units } = say;
  if (end == null) return null;
  const { time, precip, snowfall, temp } = f.hourly;
  const quarters = (f.minutely15?.time ?? []).map((s, k) => ({ to: s * 1000, mm: f.minutely15!.precip[k] ?? null }));
  // The hour we're in counts for what's left of it; where the 15 minutes have more than an hour's amount, they are believed.
  const hours = time.flatMap((s, i) => {
    const to = s * 1000;
    if (to <= now || to > end) return [];
    const own = precip[i];
    if (own == null) return [null];
    const left = Math.min(1, (to - now) / HOUR);
    const parts = quarters.filter((q) => q.to > now && q.to <= to && q.to > to - HOUR && q.mm != null);
    return [{ mm: Math.max(own * left, parts.reduce((a, q) => a + q.mm!, 0)), rate: own, heavy: parts.some((q) => q.mm! >= HEAVY_15), temp: temp[i] ?? 99, snow: (snowfall[i] ?? 0) > 0 }];
  });
  if (!hours.length || hours.some((h) => h == null)) return null;
  const known = hours as { mm: number; rate: number; heavy: boolean; temp: number; snow: boolean }[];
  const mm = known.reduce((a, h) => a + h.mm, 0);
  if (mm < WET_MM || known.some((h) => h.snow)) return null;

  const most = Math.max(...known.map((h) => h.rate));
  const careful = wary || flood != null;
  const force = forceWords(most >= HEAVY || !known.some((h) => h.heavy) ? most : MAY_BE_HEAVY, careful, Math.max(...known.map((h) => h.temp)));
  const amount = careful && mm < MUCH ? null : rough(mm, units.precip);
  const by = atHour(f.timezone, end, t);
  const total = !amount ? null : f.mixed && !careful ? t("About {amount} more by {time}, usually no more than {most}.", { amount, time: by, most: under(dayLimit(mm, 0), units.precip) }) : t("About {amount} more by {time}.", { amount, time: by });
  return { force: force && t(force), total: total && oneStop(total), flood: flood && t("The heaviest rain can be missing from the forecast. Go by the {event}.", { event: t(flood) }) };
}
