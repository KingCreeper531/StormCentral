"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useNow } from "@/hooks/use-now";
import { getJson } from "@/lib/api/http";
import { forecastSource, riskSource, stillGood, type SurgeStatus, type SurgeStorm } from "@/lib/surge/model";
import type { SurgeMap } from "@/lib/surge/when";

const NO_STORMS: SurgeStorm[] = [];

/** The surge map that's wanted, by the server's list for the forecast. `source` is null while there's none. */
export function useSurge(kind: SurgeMap) {
  const live = kind === "auto";
  const now = useNow();
  const q = useQuery({
    queryKey: ["surge"],
    queryFn: ({ signal }) => getJson<SurgeStatus>("/api/surge", { signal, timeoutMs: 30_000 }),
    enabled: live,
    // That it is missing has to be said soon; it goes on trying below.
    retry: 1,
    staleTime: 4 * 60_000,
    refetchInterval: ({ state }) => (state.status === "error" ? 30_000 : 5 * 60_000),
  });
  const listed = q.data?.storms ?? NO_STORMS;
  // Without a connection the last list stays, but not past its time.
  const good = stillGood(listed, now).length;
  const storms = useMemo(() => (good === listed.length ? listed : stillGood(listed, now)), [listed, good]); // eslint-disable-line react-hooks/exhaustive-deps
  const source = useMemo(() => (live ? forecastSource({ storms }) : riskSource(kind)), [live, kind, storms]);
  const at = live && storms.length ? storms.map((s) => s.at).sort()[0]! : null;
  return { source, storms, at, loading: live && q.isPending, failed: live && !source && (q.isError || listed.length > 0) };
}
