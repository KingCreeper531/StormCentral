/** The warnings the on-air graphics follow: the counts, the ticker and the one that leads (lead.ts). */
import { endsAt } from "../alerting/told";
import { hasEnded, withoutCopies } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { byDanger } from "../warning-advice";

/** Most serious first. */
export const BROADCAST_EVENTS = ["Tornado Warning", "Extreme Wind Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"] as const;
export type BroadcastEvent = (typeof BROADCAST_EVENTS)[number];

export const isEvent = (e: string): e is BroadcastEvent => (BROADCAST_EVENTS as readonly string[]).includes(e);

type List = Pick<AlertsResponse, "alerts" | "updated">;

/** The order of every list of storms: by danger, then the soonest to end. */
export const byDangerThenEnd = (x: WeatherAlert, y: WeatherAlert) => byDanger(x, y) || endsAt(x) - endsAt(y) || 0;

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
    .sort(byDangerThenEnd);
}

/**
 * Environment Canada's that lead like those (lib/feeds/hazards `parseEccc`): tornado and severe thunderstorm warnings, and
 * whatever it warns of in red. The others are named beside the place, like a winter storm warning in the U.S.
 */
export const canadaWarnings = (alerts: readonly WeatherAlert[], now: number): WeatherAlert[] => alerts.filter((a) => leadsInCanada(a) && !hasEnded(a, now));
export const leadsInCanada = (a: WeatherAlert) => a.source === "eccc" && a.category === "warning" && (isEvent(a.event) || canadaColor(a) === "Red");

/** Both countries', in the order of `broadcastWarnings`. */
export const together = (us: WeatherAlert[], canada: WeatherAlert[]): WeatherAlert[] =>
  canada.length ? [...us, ...canada].sort(byDangerThenEnd) : us;
