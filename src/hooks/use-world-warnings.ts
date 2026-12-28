import { useQuery } from "@tanstack/react-query";
import { getJson, withTimeout } from "@/lib/api/http";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { decodePack } from "@/lib/hazard-packs";
import { IS_STATIC_BUNDLE, PUBLIC_APP_URL } from "@/lib/platform";
import type { WorldMapNow, WorldPlaceNow, WorldWordsNow } from "@/lib/world/answers";

/** Our server asks the sources every three to five minutes. */
const EVERY_MS = 2 * 60_000;
/** While a source has no list yet: our server has just started, and has the first ones within a minute. Its answers are good for 30 seconds. */
const SOON_MS = 31_000;
export const askAgain = (data: { sources: readonly { tells: { is: string } }[] } | undefined) => (data?.sources.some((s) => s.tells.is === "silent") ? SOON_MS : EVERY_MS);
/** From when on an answer of ours counts as too old to go by, when our server no longer answers. */
export const TOO_OLD_MS = 15 * 60_000;
/**
 * Where these warnings are gathered. An app without a server of its own (Android), or with one that doesn't gather them (the
 * desktop's says `off`), asks our website: every copy asking the weather services by itself would be too much for them.
 */
let from = IS_STATIC_BUNDLE ? PUBLIC_APP_URL : "";
export async function ask<T extends { off?: true }>(query: string, signal: AbortSignal, timeoutMs = 20_000): Promise<T> {
  const get = () => getJson<T>(`${from}/api/world-warnings${query}`, { signal, timeoutMs });
  // The map and the place ask at the same moment: each goes by where it asked itself, not by what the other has found out since.
  const asked = from;
  const answer = await get();
  if (!answer.off || asked || window.location.origin === PUBLIC_APP_URL) return answer;
  from = PUBLIC_APP_URL;
  return get();
}

export function useWorldPlace({ lat, lon }: LatLon, enabled = true) {
  return useQuery({
    queryKey: ["world", "place", lat.toFixed(3), lon.toFixed(3)],
    queryFn: ({ signal }) => ask<WorldPlaceNow>(`?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, signal),
    enabled,
    refetchInterval: (q) => askAgain(q.state.data),
    staleTime: 60_000,
  });
}

export function useWorldMap(enabled: boolean) {
  return useQuery({ queryKey: ["world", "map"], queryFn: ({ signal }) => ask<WorldMapNow>("", signal), enabled, refetchInterval: (q) => askAgain(q.state.data), staleTime: 60_000 });
}

/** A pack never changes: each is loaded once. */
export const worldPack = (id: string) => ({
  queryKey: ["world", "pack", id] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Map<string, PolygonalGeometry>> => {
    const res = await fetch(`${from}/api/world-warnings?pack=${id}`, { signal: withTimeout(signal, 25_000) });
    if (!res.ok) throw new Error(`${res.status}`);
    return new Map(decodePack(new Uint8Array(await res.arrayBuffer())).map((a) => [a.id, a.geometry!]));
  },
  staleTime: Infinity,
  gcTime: 10 * 60_000,
});

export function useWorldWords(id: string | null) {
  return useQuery({ queryKey: ["world", "words", id], queryFn: ({ signal }) => getJson<WorldWordsNow>(`${from}/api/world-warnings?words=${encodeURIComponent(id!)}`, { signal }), enabled: !!id, staleTime: Infinity });
}
