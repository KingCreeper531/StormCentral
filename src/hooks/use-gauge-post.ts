import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { GaugeFacts } from "@/lib/gauge-post/post";

/** One river gauge for its post (/gauge). `query`: the page's own address, which says which. */
export function useGaugePost(query: string) {
  return useQuery({
    queryKey: ["gauge-post", query] as const,
    queryFn: ({ signal }) => getJson<GaugeFacts>(`/api/gauge?${query}`, { signal, timeoutMs: 45_000 }),
    enabled: !!query,
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
