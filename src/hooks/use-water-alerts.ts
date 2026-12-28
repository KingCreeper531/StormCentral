"use client";

import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { trueTime } from "@/lib/feeds/true-time";
import type { WaterAlertsResponse } from "@/lib/feeds/water-alerts";
import { seaNear } from "@/lib/sea-near";
import { useAppStore } from "@/store/app-store";
import { r2, usePoll } from "./queries";
import { waterAlertsUrl } from "./water-queries";

/** The last answer says nothing of now after this long. */
const SEA_OLD_MS = 15 * 60_000;
/**
 * What is out for the sea or the Great Lake beside a place on land, whose own list never has it (feeds/water-alerts).
 * `unknown`: there is such water, and nobody can say; `asking`: the first answer is still to come. Inland nobody is asked.
 */
export function useWaterAlerts(now: number): { alerts: readonly WeatherAlert[]; farther: readonly string[]; canada?: boolean | null; unknown: boolean; asking: boolean } {
  const loc = useAppStore((s) => s.location);
  const { enabled, refetchInterval } = usePoll("waterAlerts");
  const near = seaNear(loc);
  const { data, dataUpdatedAt, failureCount, fetchStatus } = useQuery({
    queryKey: ["waterAlerts", r2(loc.lat), r2(loc.lon)] as const,
    queryFn: ({ signal }) => getJson<WaterAlertsResponse>(waterAlertsUrl(loc), { signal, timeoutMs: 25_000 }),
    enabled: enabled && near,
    refetchInterval: ({ state }) => refetchInterval && (state.error ? 30_000 : refetchInterval),
    staleTime: 2 * 60_000,
  });
  const failed = failureCount > 0 || fetchStatus === "paused";
  return { alerts: data?.alerts ?? NO_ALERTS, farther: data?.farther ?? NO_IDS, canada: data?.canada, unknown: near && (data ? now - trueTime(dataUpdatedAt) > SEA_OLD_MS : failed), asking: near && !data && !failed };
}
const NO_ALERTS: readonly WeatherAlert[] = [];
const NO_IDS: readonly string[] = [];
