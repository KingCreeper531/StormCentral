"use client";

import { useAlertsHere } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import { rainTotal } from "@/lib/weather/rain-total";
import type { Say } from "@/lib/weather/sentences";
import { cn } from "@/lib/utils";

/** Of rain. The sea's and the lakes' floods say nothing about it. */
const FLOOD = /^(?!coastal|lakeshore).*(flood|hydrologic)/i;

export interface RainTotalProps {
  f: Forecast;
  say: Say;
  /** Up to when it counts (ms). */
  end: number | null;
  /** Nothing about how hard it rains may be said (stage.tsx, `wary`), or the page shows a danger the forecast may have missed. */
  warned: boolean;
  /** See `rainTotal`. */
  missed?: boolean;
  className?: string;
}

/** Under "Rain until at least 4 AM": how hard, how much more tonight, and beside a flood alert that the forecast can miss the worst of it. */
export function RainTotalLine({ f, say, end, warned, missed, className }: RainTotalProps) {
  const flood = useAlertsHere().filter((a) => FLOOD.test(a.event));
  // A warning before a watch or an advisory.
  const said = rainTotal(f, say, end, { flood: (flood.find((a) => /warning/i.test(a.event)) ?? flood[0])?.event ?? null, wary: warned, missed });
  if (!said) return null;
  const text = [said.force, said.total].filter(Boolean).join(" ");
  if (!text && !said.flood) return null;
  return (
    <p className={cn("text-[0.9375rem] leading-5 text-ink-2", className)}>
      {said.flood && <b className="block font-semibold text-ink">{said.flood}</b>}
      {text}
    </p>
  );
}
