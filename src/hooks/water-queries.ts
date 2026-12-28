/** How the water is asked about, for the pages and the notification checks. In a file of its own: with later-queries.ts the checks would bring every other panel's questions along. */
import { getJson } from "@/lib/api/http";
import type { LatLon } from "@/lib/geo";
import type { WaterTempsResponse } from "@/lib/science/water-gauges";
import { r2 } from "./queries";

export const waterTempsQuery = (loc: LatLon) => ({
  queryKey: ["waterTemps", r2(loc.lat), r2(loc.lon)] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => getJson<WaterTempsResponse>(`/api/water-temps?lat=${r2(loc.lat)}&lon=${r2(loc.lon)}`, { signal, timeoutMs: 25_000 }),
});

/** To a hundred meters: two decimals moved Somerset, Maryland, 7.8 km from the Potomac, out of its Storm Warning's reach. */
export const waterAlertsUrl = ({ lat, lon }: LatLon) => `/api/water-alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
