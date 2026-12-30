import { notifyManager, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import type { Forecast } from "@/lib/api/forecast-shape";
import { withNowWord } from "@/lib/weather/now-word";
import { useAppStore } from "@/store/app-store";
import { useForecast } from "./queries";
import type { radarNear } from "./radar-near";
import { useNow } from "./use-now";
import type { wordNear } from "./word-near";

/**
 * An answer the page has, as it stands in the cache. Not by a `useQuery` of its own: the last one to watch a query says how
 * it's asked, and one without a way to ask left the page's own without an answer once all of them were asked again.
 */
export const answerIn = <T,>(client: QueryClient, key: readonly unknown[]) => ({
  watch: (changed: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
  read: () => client.getQueryData<T>(key),
});
function useAnswer<T>(of: "aviation" | "radar", lat: number, lon: number): T | undefined {
  const client = useQueryClient();
  const { watch, read } = useMemo(() => answerIn<T>(client, [of, "word", lat, lon]), [client, of, lat, lon]);
  return useSyncExternalStore(watch, read, read);
}

/**
 * The code of the page's word for now, for the picture of the sky behind it: it had rain under "Light snow". It reads what
 * `useNowWord` has asked for and asks nothing itself, so a page without that word has the forecast's (`own`).
 */
export function useWordSaid(own: number | null): number | null {
  const f = useForecast().data;
  const now = useNow(60_000);
  const { lat, lon } = useAppStore((s) => s.location);
  const word = useAnswer<Awaited<ReturnType<typeof wordNear>>>("aviation", lat, lon);
  const radar = useAnswer<Awaited<ReturnType<typeof radarNear>>>("radar", lat, lon);
  if (!f || !(word || radar)) return own;
  const seen = (named: Forecast) => radar?.onto(named, f, now) ?? named;
  return (word ? word.onto(f, now, seen) : seen(withNowWord(f, now))).current.code;
}
