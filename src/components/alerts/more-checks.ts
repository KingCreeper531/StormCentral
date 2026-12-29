/**
 * The notification checks beside the warnings' (./alert-checks runs them): custom alerts, lightning, reports nearby, the
 * briefing, rain, storms on their way and activity. In a file of its own, which comes when somebody has one on.
 */
import type { EngineIO } from "@/lib/alerting/engine";
import { checkActivity, checkBriefing, checkLightning, checkRainSoon, checkSpotterReports, checkStorms, type ExtrasIO } from "@/lib/alerting/extras";
import type { WatchConfig } from "@/lib/alerting/types";

export { checkRules } from "@/lib/alerting/rules";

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
