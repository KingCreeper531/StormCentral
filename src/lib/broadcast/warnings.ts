/** The warnings the on-air graphics follow: the counts, the ticker and the one that leads (lead.ts). */
import { hasEnded, inEffect, withoutCopies } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { byDanger } from "../warning-advice";

/** Most serious first. */
export const BROADCAST_EVENTS = ["Tornado Warning", "Extreme Wind Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"] as const;
export type BroadcastEvent = (typeof BROADCAST_EVENTS)[number];

const isEvent = (e: string): e is BroadcastEvent => (BROADCAST_EVENTS as readonly string[]).includes(e);

type List = Pick<AlertsResponse, "alerts" | "updated">;

/**
 * The national list with the place's own, which may know of a warning a few
 * seconds sooner. The older of the two lists never adds a storm warning: the
 * newer one without it says that the NWS cancelled it. (The national list has
 * them all, except one without a polygon.)
 */
export function withOwnList(national: List | undefined, own: List | undefined): WeatherAlert[] {
  if (!national || !own) return [...((national ?? own)?.alerts ?? [])];
  const newer = Date.parse(own.updated) >= Date.parse(national.updated);
  return [...national.alerts, ...own.alerts.filter((a) => newer || !a.geometry || !isEvent(a.event))];
}

/**
 * Official warnings of the kinds above that haven't expired, a tornado that is
 * there first, then the most serious, then soonest to end. Each once: the lists overlap, and while only one
 * of them has an update, which gets a new id, the other has the version before.
 */
export function broadcastWarnings(alerts: readonly WeatherAlert[], now: number): WeatherAlert[] {
  // Every version some other one names, whether that one is still on or not.
  const seen = new Set(alerts.flatMap((a) => a.references ?? []));
  return withoutCopies(alerts)
    .filter((a) => isEvent(a.event) && (a.source ?? "nws") === "nws" && !hasEnded(a, now) && !seen.has(a.id) && !!seen.add(a.id))
    .sort((x, y) => byDanger(x, y) || Date.parse(x.ends ?? x.expires) - Date.parse(y.ends ?? y.expires));
}

/**
 * Environment Canada's that lead like those (lib/feeds/hazards `parseEccc`): tornado and severe thunderstorm warnings, and
 * whatever it warns of in red. The others are named beside the place, like a winter storm warning in the U.S.
 */
export const canadaWarnings = (alerts: readonly WeatherAlert[], now: number): WeatherAlert[] => alerts.filter((a) => leadsInCanada(a) && !hasEnded(a, now));
const leadsInCanada = (a: WeatherAlert) => a.source === "eccc" && a.category === "warning" && (isEvent(a.event) || canadaColor(a) === "Red");

/** Both countries', in the order of `broadcastWarnings`. */
export const together = (us: WeatherAlert[], canada: WeatherAlert[]): WeatherAlert[] =>
  canada.length ? [...us, ...canada].sort((x, y) => byDanger(x, y) || Date.parse(x.ends ?? x.expires) - Date.parse(y.ends ?? y.expires)) : us;

/** Orders for the people there, whose names don't say "warning". */
const ORDERS = ["Evacuation Immediate", "Civil Emergency Message"];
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
  const weight = (a: WeatherAlert) => a.rank + COLOR_RANK[canadaColor(a) ?? "none"] + (ORDERS.includes(a.event) ? 1000 : 0);
  const rest = on.filter((a) => !(a.source === "eccc" ? leadsInCanada(a) : isEvent(a.event)) && worthSaying(a)).sort((a, b) => weight(b) - weight(a));
  const color = rest[0] && canadaColor(rest[0]);
  return { other: rest[0]?.event ?? null, ...(color && { color }), none: on.every((a) => ONLY_WORDS.test(a.event)) };
}
