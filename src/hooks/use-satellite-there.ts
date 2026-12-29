"use client";

import { useQueries, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { withTimeout } from "@/lib/api/http";
import { askNext, firstTile, seen, THERE_RETRY_MS, type There } from "@/lib/radar/satellite-there";

const NONE: readonly number[] = [];

/** The slots whose picture is there, and whether each has been answered or failed: one asked for again after an error counts as failed until it comes. */
function join(asked: UseQueryResult<There>[]) {
  return { have: asked.flatMap((q) => (q.data?.there ? q.data.slot : [])), known: asked.every((q) => q.data || q.errorUpdateCount > 0) };
}

/** Which of a GOES layer's pictures NASA really has (lib/radar/satellite-there). One that was there stays; the others are asked for again. */
export function useSatelliteThere(layer: string | null, slots: readonly number[]) {
  return useQueries({
    queries: (layer ? slots : NONE).map((slot) => {
      const queryKey = ["satellite-there", layer, slot] as const;
      return {
        queryKey,
        queryFn: async ({ signal, client }: { signal: AbortSignal; client: QueryClient }) => {
          const res = await fetch(firstTile(layer!, slot), { method: "HEAD", signal: withTimeout(signal, 15_000) });
          if (!res.ok && res.status !== 404) throw new Error(`GIBS ${res.status}`);
          return seen(slot, res.ok, Date.now(), client.getQueryData<There>(queryKey));
        },
        refetchInterval: (q: { state: { status: string; errorUpdateCount: number; data?: There } }) => askNext(q.state.data, q.state.status === "error" ? q.state.errorUpdateCount : 0),
        staleTime: (q: { state: { data?: There } }) => (q.state.data?.there ? Infinity : THERE_RETRY_MS[0]),
        retry: false,
        // Without a connection it fails and says so, instead of waiting for one without a word.
        networkMode: "always" as const,
      };
    }),
    combine: join,
  });
}
