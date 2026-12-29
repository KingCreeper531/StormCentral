"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { withTimeout } from "@/lib/api/http";
import { isPicture, stampUrl, THERE_AGAIN_MS, THERE_RETRY_MS } from "@/lib/radar/satellite-there";

const NONE: readonly number[] = [];

/** The slots whose picture is there, and whether each has been answered or failed: one asked for again after an error counts as failed until it comes. */
function join(asked: UseQueryResult<{ slot: number; there: boolean }>[]) {
  return { have: asked.flatMap((q) => (q.data?.there ? q.data.slot : [])), known: asked.every((q) => q.data || q.errorUpdateCount > 0) };
}

/** Which of a GOES layer's pictures NASA really has (lib/radar/satellite-there). One that was there stays; the others are asked for again. */
export function useSatelliteThere(layer: string | null, slots: readonly number[]) {
  return useQueries({
    queries: (layer ? slots : NONE).map((slot) => ({
      queryKey: ["satellite-there", layer, slot] as const,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const res = await fetch(stampUrl(layer!, slot), { signal: withTimeout(signal, 15_000) });
        if (!res.ok) throw new Error(`GIBS ${res.status}`);
        const type = res.headers.get("content-type");
        // A message instead of a picture says nothing about whether there is one.
        if (!type?.startsWith("image/")) throw new Error("GIBS sent no picture");
        return { slot, there: isPicture(type, (await res.arrayBuffer()).byteLength) };
      },
      refetchInterval: (q: { state: { status: string; data?: { there: boolean } } }) => (q.state.data?.there ? false : q.state.status === "error" ? THERE_RETRY_MS : THERE_AGAIN_MS) as number | false,
      staleTime: (q: { state: { data?: { there: boolean } } }) => (q.state.data?.there ? Infinity : THERE_RETRY_MS),
      retry: 1,
    })),
    combine: join,
  });
}
