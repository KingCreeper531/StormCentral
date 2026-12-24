"use client";

import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { StormReportsResponse } from "@/lib/feeds/storm-reports";
import type { LatLon } from "@/lib/geo";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { useAppStore } from "@/store/app-store";

/** How far back. The app on a phone has no server that picks the place's own out of the whole country's: half a megabyte for a day, so it takes the hours its radar map loads too. */
export const OFFICIAL_HOURS = IS_STATIC_BUNDLE ? 6 : 24;

/** The NWS's storm reports around a place, for pages without the radar's national map of them. */
export function useOfficialNear(loc: LatLon, radiusKm: number) {
  const hydrated = useAppStore((s) => s.hydrated);
  // As the feed rounds it: a few steps down the road are the same answer.
  const [lat, lon, km] = [loc.lat.toFixed(1), loc.lon.toFixed(1), Math.round(radiusKm)];
  return useQuery({
    queryKey: ["stormReports", "near", lat, lon, km],
    queryFn: ({ signal }) => getJson<StormReportsResponse>(`/api/storm-reports?hours=${OFFICIAL_HOURS}&lat=${lat}&lon=${lon}&radiusKm=${km}`, { signal, timeoutMs: 25_000 }),
    enabled: hydrated,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
  });
}
