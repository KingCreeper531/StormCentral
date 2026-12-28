"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getJson } from "@/lib/api/http";
import { forecastSource, riskSource, type SurgeStatus } from "@/lib/surge/model";
import type { SurgeMap } from "@/lib/surge/when";

/** The surge map that's wanted, by the server's list for the forecast. `source` is null while there's none. */
export function useSurge(kind: SurgeMap) {
  const live = kind === "auto";
  const q = useQuery({
    queryKey: ["surge"],
    queryFn: ({ signal }) => getJson<SurgeStatus>("/api/surge", { signal, timeoutMs: 30_000 }),
    enabled: live,
    // That it is missing has to be said soon; it goes on trying below.
    retry: 1,
    staleTime: 4 * 60_000,
    refetchInterval: ({ state }) => (state.status === "error" ? 30_000 : 5 * 60_000),
  });
  const status = q.data;
  const source = useMemo(() => (live ? status && forecastSource(status) : riskSource(kind)) ?? null, [live, kind, status]);
  const at = live && status?.storms.length ? status.storms.map((s) => s.at).sort()[0]! : null;
  return { source, at, loading: live && q.isPending, failed: live && q.isError };
}
