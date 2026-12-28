"use client";

import { useContext } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { useOverhead } from "@/hooks/use-overhead";
import type { Forecast } from "@/lib/api/open-meteo";
import { rainTotal } from "@/lib/weather/rain-total";
import type { Say } from "@/lib/weather/sentences";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Doubt } from "./doubt";

/** Of rain. The sea's and the lakes' floods say nothing about it. */
const FLOOD = /^(?!coastal|lakeshore).*(flood|hydrologic)/i;

export interface RainTotalProps {
  f: Forecast;
  say: Say;
  /** Up to when it counts (ms). */
  end: number | null;
  /** Nothing about how hard it rains may be said (stage.tsx, `wary`). Nor where `say` promises no dry weather, but for an airport's report (`Doubt`). */
  warned?: boolean;
  className?: string;
}

/** Under "Rain until at least 4 AM": how hard, how much more tonight, and beside a flood alert that the forecast can miss the worst of it. */
export function RainTotalLine({ f, say, end, warned, className }: RainTotalProps) {
  const flood = useAlertsHere().filter((a) => FLOOD.test(a.event));
  // Where the only doubt is an airport's report of rain or snow, the forecast missed when it begins, not how much comes. Of a storm or ice it missed more, and of a storm that was here in the last hour nobody knows.
  const doubt = useContext(Doubt);
  const { reported } = f.current;
  const passed = useOverhead(useAppStore((s) => s.location), say.now) > 0;
  const missed = doubt != null && doubt === reported?.until && !reported.grave && !passed;
  // A warning before a watch or an advisory.
  const said = rainTotal(f, say, end, { flood: (flood.find((a) => /warning/i.test(a.event)) ?? flood[0])?.event ?? null, wary: !!warned || (!!say.noDry && !missed), missed });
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
