"use client";

import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { ForecastRecord } from "@/lib/forecast-record";
import { useAppStore } from "@/store/app-store";
import { qk, r1 } from "./queries";
import { useIn48 } from "./use-in48";

/** How close the forecast was near the place, and in the whole country (record/). In the 48 states only: elsewhere nobody has counted. */
export function useForecastRecord() {
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  const inside = useIn48(loc);
  return useQuery({
    queryKey: qk.forecastRecord(loc),
    queryFn: ({ signal }) => getJson<ForecastRecord>(`/api/forecast-record?lat=${r1(loc.lat)}&lon=${r1(loc.lon)}`, { signal }),
    enabled: hydrated && inside !== false,
    // It changes once a day.
    staleTime: 3 * 3_600_000,
    gcTime: 24 * 3_600_000,
    retry: 1,
  });
}
