"use client";

import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse } from "@/lib/api/types";
import type { GaugeFacts } from "@/lib/gauge-post/post";
import { hasEnded } from "@/lib/alerts";
import { isOfGauge, speaksOfIceJam } from "@/lib/water-marks/ice-jam";

/** Whether a warning that is out for this gauge speaks of an ice jam. False also while that can't be known: it's a word more, and nothing says that there is none. */
export function useGaugeIceJam({ lat, lon, name }: Pick<GaugeFacts, "lat" | "lon" | "name">, now: number): boolean {
  const { data } = useQuery({
    queryKey: ["gauge-alerts", lat, lon] as const,
    queryFn: ({ signal }) => getJson<AlertsResponse>(`/api/alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { signal }),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: 1,
  });
  return !!data?.alerts.some((a) => !hasEnded(a, now) && isOfGauge(a, name) && speaksOfIceJam(a));
}
