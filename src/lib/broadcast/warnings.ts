/** The warnings the on-air graphics follow: the counts, the ticker and the one that leads (lead.ts). */
import type { WeatherAlert } from "../api/types";

/** Most serious first. */
export const BROADCAST_EVENTS = ["Tornado Warning", "Extreme Wind Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"] as const;
export type BroadcastEvent = (typeof BROADCAST_EVENTS)[number];

const isEvent = (e: string): e is BroadcastEvent => (BROADCAST_EVENTS as readonly string[]).includes(e);

/**
 * Official warnings of the kinds above that haven't expired, most serious
 * first, then soonest to end. Each once: the map's lists overlap (the
 * national list and the one for your area carry the same warnings).
 */
export function broadcastWarnings(alerts: readonly WeatherAlert[], now: number): WeatherAlert[] {
  const seen = new Set<string>();
  return alerts
    .filter((a) => isEvent(a.event) && (a.source ?? "nws") === "nws" && Date.parse(a.ends ?? a.expires) > now && !seen.has(a.id) && !!seen.add(a.id))
    .sort((x, y) => y.rank - x.rank || Date.parse(x.ends ?? x.expires) - Date.parse(y.ends ?? y.expires));
}
