import { queryOptions, useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { AirportsNowResponse } from "@/lib/aviation/now";
import type { LatLon } from "@/lib/geo";

/** What falls at the airports around a place (lib/aviation/now), asked for by a tenth of a degree: neighbours share the answer, and so do Radar and Daily. */
export const airportsNow = ({ lat, lon }: LatLon) => {
  const at = `lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`;
  return queryOptions({
    queryKey: ["aviation", "now", at],
    // The sentence stands without it: nobody waits long, and a refusal isn't asked about again right away.
    queryFn: ({ signal }) => getJson<AirportsNowResponse>(`/api/aviation/now?${at}`, { signal, timeoutMs: 8_000 }),
    retry: false,
    staleTime: 4 * 60_000,
  });
};

/** The answer to that, without asking: Daily and Radar do for their own words. */
export const useAirportsHeard = (place: LatLon) => useQuery({ ...airportsNow(place), enabled: false }).data?.airports;
