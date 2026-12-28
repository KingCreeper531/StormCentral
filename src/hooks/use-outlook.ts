"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { OutlookKind, OutlookResponse } from "@/lib/api/types";
import { qk, usePoll } from "./queries";

/** The Storm Prediction Center's outlook. Daily asks for it as well: beside Radar's questions it had their lists of radars and countries come along. */
export function useOutlook(enabled: boolean, kind: OutlookKind = "categorical", day: 1 | 2 | 3 = 1) {
  const { enabled: polling, refetchInterval } = usePoll("outlook");
  return useQuery({
    queryKey: qk.outlook(day, kind),
    queryFn: ({ signal }) => getJson<OutlookResponse>(`/api/outlook?day=${day}&kind=${kind}`, { signal }),
    enabled: enabled && polling,
    refetchInterval,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
}
