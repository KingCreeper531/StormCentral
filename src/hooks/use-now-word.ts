import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import { fallsNow, withNowWord } from "@/lib/weather/now-word";
import { airportsNow } from "./use-airports-now";

/** The forecast with one word for what falls now (lib/weather/now-word): the nearest airport's, which is asked only while something falls. */
export function useNowWord(f: Forecast | undefined, now: number): Forecast | undefined {
  const qc = useQueryClient();
  const { lat = 0, lon = 0 } = f ?? {};
  const { data } = useQuery({
    queryKey: ["aviation", "word", lat, lon],
    queryFn: async () => {
      const [{ nowWord }, { airports }] = await Promise.all([import("@/lib/aviation/word"), qc.fetchQuery(airportsNow({ lat, lon }))]);
      return nowWord(airports, { lat, lon, elevM: f?.elevation }, Date.now(), f?.current.temp ?? null);
    },
    enabled: !!f && fallsNow(f, now),
    retry: false,
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
  });
  return useMemo(() => f && withNowWord(f, now, data), [f, now, data]);
}
