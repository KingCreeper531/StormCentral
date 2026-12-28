import { useQuery } from "@tanstack/react-query";
import { getJson, withTimeout } from "@/lib/api/http";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { decodePack } from "@/lib/hazard-packs";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import type { WorldMapNow, WorldPlaceNow, WorldWordsNow } from "@/lib/world/answers";

/** Our server asks the sources every three to five minutes. */
const EVERY_MS = 2 * 60_000;
/** From when on an answer of ours counts as too old to go by, when our server no longer answers. */
export const TOO_OLD_MS = 15 * 60_000;
/** The app that runs without our server has none of these. */
const HERE = !IS_STATIC_BUNDLE;

export function useWorldPlace({ lat, lon }: LatLon, enabled = true) {
  return useQuery({
    queryKey: ["world", "place", lat.toFixed(3), lon.toFixed(3)],
    queryFn: ({ signal }) => getJson<WorldPlaceNow>(`/api/world-warnings?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { signal }),
    enabled: HERE && enabled,
    refetchInterval: EVERY_MS,
    staleTime: 60_000,
  });
}

export function useWorldMap(enabled: boolean) {
  return useQuery({ queryKey: ["world", "map"], queryFn: ({ signal }) => getJson<WorldMapNow>("/api/world-warnings", { signal, timeoutMs: 20_000 }), enabled: HERE && enabled, refetchInterval: EVERY_MS, staleTime: 60_000 });
}

/** A pack never changes: each is loaded once. */
export const worldPack = (id: string) => ({
  queryKey: ["world", "pack", id] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Map<string, PolygonalGeometry>> => {
    const res = await fetch(`/api/world-warnings?pack=${id}`, { signal: withTimeout(signal, 25_000) });
    if (!res.ok) throw new Error(`${res.status}`);
    return new Map(decodePack(new Uint8Array(await res.arrayBuffer())).map((a) => [a.id, a.geometry!]));
  },
  staleTime: Infinity,
  gcTime: 10 * 60_000,
});

export function useWorldWords(id: string | null) {
  return useQuery({ queryKey: ["world", "words", id], queryFn: ({ signal }) => getJson<WorldWordsNow>(`/api/world-warnings?words=${encodeURIComponent(id!)}`, { signal }), enabled: HERE && !!id, staleTime: Infinity });
}
