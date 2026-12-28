import { useQuery } from "@tanstack/react-query";
import { warnedByCanada } from "@/lib/canada";
import { useAppStore } from "@/store/app-store";

let code: typeof import("@/lib/aviation/word") | null = null;

/** What the nearest Canadian station says falls there, and the code that puts it on Daily and on Radar (lib/canada-station); nothing in every other country. `zone`: the place's, from its forecast. */
export function useCanadaStation(zone: string | undefined) {
  const place = useAppStore((s) => s.location);
  const { lat, lon } = place;
  const { data: station } = useQuery({
    queryKey: ["aviation", "canada", lat, lon],
    queryFn: async ({ signal }) => (code = await import("@/lib/aviation/word")).fetchStation(place, signal),
    enabled: !!zone && warnedByCanada(place, zone),
    retry: false,
    staleTime: 9 * 60_000,
    refetchInterval: 10 * 60_000,
  });
  return { code, station };
}
