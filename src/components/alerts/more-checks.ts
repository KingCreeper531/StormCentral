/**
 * The notification checks beside the warnings' (./alert-checks runs them): custom alerts, lightning, reports nearby, the
 * briefing, rain, storms on their way and activity. In a file of its own, which comes when somebody has one on.
 */
import type { QueryClient } from "@tanstack/react-query";
import { standIns } from "@/lib/abroad-hours";
import type { WeatherAlert } from "@/lib/api/types";
import { trueTime } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import type { WorldPlaceNow } from "@/lib/world/answers";
import type { EngineIO } from "@/lib/alerting/engine";
import { checkActivity, checkBriefing, checkLightning, checkRainSoon, checkSpotterReports, checkStorms, type ExtrasIO } from "@/lib/alerting/extras";
import type { WatchConfig } from "@/lib/alerting/types";

export { checkRules } from "@/lib/alerting/rules";

/** As long as the pages go by an answer of ours (`TOO_OLD_MS` in hooks/use-world-warnings, held together by held-abroad.test.ts). */
export const HELD_MS = 15 * 60_000;
/** What another country warns of at a place, where a page has just had it: nothing is asked for. */
export function heldAbroad(client: QueryClient, { lat, lon }: LatLon, now: number): WeatherAlert[] {
  const { data, dataUpdatedAt = 0 } = client.getQueryState<WorldPlaceNow>(["world", "place", lat.toFixed(3), lon.toFixed(3)]) ?? {};
  return data && now - trueTime(dataUpdatedAt) <= HELD_MS ? standIns(data, now) : [];
}

export type Extra = "lightning" | "spotter" | "briefing" | "rain" | "storms" | "activity";
/** What only these ask (lib/alerting/asks). */
type Asks = Omit<ExtrasIO, "now" | "fetchForecast" | "fetchAlerts" | "fetchWarned" | "country" | "kvGet" | "kvSet" | "notify">;

/** One after the other, with the engine's own storage and notifier. One that fails doesn't keep the next from running. */
export async function checkExtras(cfg: WatchConfig, { now, fetchForecast, fetchWarned, country, kvGet, kvSet, notify }: EngineIO, asks: Asks, want: Record<Extra, boolean>) {
  const io: ExtrasIO = { now, fetchForecast, fetchWarned, ...asks, country, kvGet, kvSet, notify };
  if (want.lightning) await checkLightning(cfg, io).catch(() => {});
  if (want.spotter) await checkSpotterReports(cfg, io).catch(() => {});
  if (want.briefing) await checkBriefing(cfg, io).catch(() => {});
  if (want.rain) await checkRainSoon(cfg, io).catch(() => {});
  if (want.storms) await checkStorms(cfg, io).catch(() => {});
  if (want.activity) await checkActivity(cfg, io).catch(() => {});
}
