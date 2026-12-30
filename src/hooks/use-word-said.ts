import { skipToken, useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/store/app-store";
import { useForecast } from "./queries";
import { useNow } from "./use-now";
import type { wordNear } from "./word-near";
import type { radarNear } from "./radar-near";
import { withNowWord } from "@/lib/weather/now-word";
import type { Forecast } from "@/lib/api/forecast-shape";

/**
 * The code of the page's word for now, for the picture of the sky behind it: it had rain under "Light snow". It reads what
 * `useNowWord` has asked for and asks nothing itself, so a page without that word has the forecast's (`own`).
 */
export function useWordSaid(own: number | null): number | null {
  const f = useForecast().data;
  const now = useNow(60_000);
  const { lat, lon } = useAppStore((s) => s.location);
  const { data: word } = useQuery<Awaited<ReturnType<typeof wordNear>>>({ queryKey: ["aviation", "word", lat, lon], queryFn: skipToken });
  const { data: radar } = useQuery<Awaited<ReturnType<typeof radarNear>>>({ queryKey: ["radar", "word", lat, lon], queryFn: skipToken });
  if (!f || !(word || radar)) return own;
  const seen = (named: Forecast) => radar?.onto(named, f, now) ?? named;
  return (word ? word.onto(f, now, seen) : seen(withNowWord(f, now))).current.code;
}
