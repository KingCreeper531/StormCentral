import { inEffect, isOrder } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { isEvent, leadsInCanada } from "./warnings";

/** Orders for the people there, and word that 911 can't be called, whose names don't say "warning". */
const NO_911 = "911 Telephone Outage";
export const ORDERS: readonly string[] = ["Evacuation Immediate", "Civil Emergency Message", NO_911];
const worthSaying = (a: WeatherAlert) => /\b(?:Warning|Watch|Advisory|Emergency)$/.test(a.event) || ORDERS.includes(a.event);
/** Canada says by its color which counts most. */
const COLOR_RANK = { Red: 600, Orange: 400, Yellow: 200, none: 0 };
/** Nobody has to act on these. */
const ONLY_WORDS = /(?:Statement|Outlook|Forecast)$/;

/**
 * What the place's own list has besides the storm warnings, for a word about
 * the place on a day without them. `none`: nothing but statements, so "no
 * warnings" is true.
 */
export function placeAlerts(own: readonly WeatherAlert[], now: number): { other: string | null; color?: string; none: boolean } {
  const on = inEffect([...own], now);
  // An order comes before everything; that 911 can't be called counts like a warning, not like the statement it's sent as.
  const weight = (a: WeatherAlert) => a.rank + COLOR_RANK[canadaColor(a) ?? "none"] + (a.event === NO_911 ? 24 : isOrder(a.event) ? 1000 : 0);
  const rest = on.filter((a) => !(a.source === "eccc" ? leadsInCanada(a) : isEvent(a.event)) && worthSaying(a)).sort((a, b) => weight(b) - weight(a));
  const color = rest[0] && canadaColor(rest[0]);
  return { other: rest[0]?.event ?? null, ...(color && { color }), none: on.every((a) => ONLY_WORDS.test(a.event)) };
}
