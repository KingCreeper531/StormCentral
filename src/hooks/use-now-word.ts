import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import { useAppStore } from "@/store/app-store";
import { withNowWord } from "@/lib/weather/now-word";

/** The forecast with one word for what falls now (lib/weather/now-word): the nearest airport's, in Canada the nearest station's. Asked whatever the forecast has: freezing drizzle fell at Anchorage under a "mostly clear" one. */
export function useNowWord(f: Forecast | undefined, now: number, map = false): Forecast | undefined {
  const qc = useQueryClient();
  const { lat, lon } = useAppStore((s) => s.location);
  const { data } = useQuery({
    queryKey: ["aviation", "word", lat, lon],
    queryFn: async () => (await import("./word-near")).wordNear(qc, { lat, lon }, f!),
    enabled: !!f,
    retry: false,
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
  });
  const { data: radar } = useQuery({
    queryKey: ["radar", "word", lat, lon],
    queryFn: async () => (await import("./radar-near")).radarNear(qc, { lat, lon }, f!, map),
    enabled: !!f,
    retry: false,
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
  });
  return useMemo(() => {
    const seen = (named: Forecast) => radar?.onto(named, f!, now) ?? named;
    return f && (data ? data.onto(f, now, seen) : seen(withNowWord(f, now)));
  }, [f, now, data, radar]);
}
