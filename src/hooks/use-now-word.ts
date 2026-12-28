import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import { useAppStore } from "@/store/app-store";
import { mayFall, withNowWord } from "@/lib/weather/now-word";

/** The forecast with one word for what falls now (lib/weather/now-word): the nearest airport's, in Canada the nearest station's. Asked while something falls, or may by the forecast's sky. */
export function useNowWord(f: Forecast | undefined, now: number): Forecast | undefined {
  const qc = useQueryClient();
  const { lat, lon } = useAppStore((s) => s.location);
  const { data } = useQuery({
    queryKey: ["aviation", "word", lat, lon],
    queryFn: async () => (await import("./word-near")).wordNear(qc, { lat, lon }, f?.timezone, f?.current.temp ?? null),
    enabled: !!f && mayFall(f, now),
    retry: false,
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
  });
  return useMemo(() => {
    const named = f && withNowWord(f, now, data?.word);
    return named && data ? data.onto(named, f, now) : named;
  }, [f, now, data]);
}
