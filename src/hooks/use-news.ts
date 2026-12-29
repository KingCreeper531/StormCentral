import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { NewsResponse } from "@/lib/feeds/news";
import { feedAgain } from "./feed-again";
import { qk } from "./queries";

/** The newest weather stories (refreshed every 10 minutes while the page is open). */
export function useNews() {
  return useQuery({
    queryKey: qk.news,
    queryFn: ({ signal }) => getJson<NewsResponse>("/api/news", { signal, timeoutMs: 25_000 }),
    refetchInterval: (q) => feedAgain(q) || 10 * 60_000,
    staleTime: 5 * 60_000,
  });
}
