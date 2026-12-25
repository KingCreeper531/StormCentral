import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import { toWebcam, type WebcamsResponse } from "@/lib/webcams";

// Module-level, so TanStack only re-maps the list when new data arrives.
const selectWebcams = (r: WebcamsResponse) => r.cams.map(toWebcam);

/**
 * Live cameras for the radar map (lib/webcams), while the layer is on. The
 * list changes slowly; each camera's picture refreshes itself in its card.
 */
export function useWebcams(enabled: boolean) {
  return useQuery({
    queryKey: ["webcams"],
    queryFn: ({ signal }) => getJson<WebcamsResponse>("/api/webcams", { signal, timeoutMs: 30_000 }),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    select: selectWebcams,
  });
}
