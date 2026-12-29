import { useQuery } from "@tanstack/react-query";
import { getJson, withTimeout } from "@/lib/api/http";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { decodePack } from "@/lib/hazard-packs";
import { IS_STATIC_BUNDLE, PUBLIC_APP_URL } from "@/lib/platform";
import type { WorldMapNow, WorldPlaceNow, WorldWordsNow } from "@/lib/world/answers";
import { onItsWay } from "@/lib/world/tells";

/** Our server asks the sources every three to five minutes. */
const EVERY_MS = 2 * 60_000;
/** While a source has no list, though it was asked: it's tried again before long. The answers are good for 30 seconds. */
const SOON_MS = 31_000;
/** While its first round is under way: the answer is good for five seconds then. */
const LOOKING_MS = 8_000;
export const askAgain = (data: { sources: readonly { tells: { is: string; looking?: true } }[] } | undefined) => {
  // Not one answer yet: the question failed, while our server was starting maybe.
  if (!data) return SOON_MS;
  const any = (is: string) => data.sources.some((s) => s.tells.is === is);
  return data.sources.some((s) => onItsWay(s.tells)) ? LOOKING_MS : any("silent") ? SOON_MS : EVERY_MS;
};
/** From when on an answer of ours counts as too old to go by, when our server no longer answers. */
export const TOO_OLD_MS = 15 * 60_000;
/**
 * Where these warnings are gathered. An app without a server of its own (Android), or with one that doesn't gather them (the
 * desktop's says `off`), asks our website: every copy asking the weather services by itself would be too much for them.
 */
let from = IS_STATIC_BUNDLE ? PUBLIC_APP_URL : "";
/**
 * An app that was installed long ago, or a page left open, meets a server of later days. What isn't as this one knows it
 * counts as no answer, which every part of the page can say; read as one it would take the page down, with the US's warnings on it.
 */
function sound<T>(answer: T, map: boolean): T {
  const { off, sources, warnings } = (answer ?? {}) as { off?: true; sources?: unknown; warnings?: unknown };
  const list = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every((x) => typeof x === "object" && x !== null);
  const warned = (v: unknown) => list(v) && v.every((w) => typeof w.id === "string" && typeof w.source === "string" && typeof w.names === "object" && w.names !== null);
  const known = list(sources) && sources.every((s) => typeof s.id === "string" && typeof (s.tells as { is?: unknown } | null | undefined)?.is === "string" && Array.isArray(s.countries) && (map ? warned(s.warnings) : true));
  if (!(off || known) || !list(sources) || !(map || off || warned(warnings))) throw new Error("not an answer this app knows");
  return answer;
}
export async function ask<T extends { off?: true }>(query: string, signal: AbortSignal, timeoutMs = 20_000): Promise<T> {
  const get = async () => sound(await getJson<T>(`${from}/api/world-warnings${query}`, { signal, timeoutMs }), !query);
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
  // Just after our server has started it may not have it yet.
  refetchInterval: ({ state }: { state: { status: string } }) => state.status === "error" && SOON_MS,
  gcTime: 10 * 60_000,
});

export function useWorldWords(id: string | null) {
  return useQuery({ queryKey: ["world", "words", id], queryFn: async ({ signal }) => {
      const got = await getJson<WorldWordsNow>(`${from}/api/world-warnings?words=${encodeURIComponent(id!)}`, { signal });
      if (!Array.isArray(got?.words)) throw new Error("not an answer this app knows");
      return got;
    }, enabled: !!id, staleTime: Infinity });
}
