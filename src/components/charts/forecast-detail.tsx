"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useAlertsHere } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import { inEffect } from "@/lib/alerts";
import { useT } from "@/lib/i18n/use-t";
import { dayDetail, hourDetail } from "@/lib/weather/forecast-detail";

const WET = /flood|storm|rain|snow|winter|blizzard|hurricane|tornado|tropical|typhoon|extreme wind|avalanche|special weather/i;
/** Whether an alert for rain, flooding, snow or ice is in effect here: nothing may then say how hard it will be. */
const useWarned = (now: number) => inEffect(useAlertsHere(), now).some((a) => WET.test(a.event));

/** What the tapped hour or day has to say. `live`: where a screen reader hears it, a place that was there before. */
export default function ForecastDetail({ f, now, of, i, live, stern }: { f: Forecast; now: number; of: "hour" | "day"; i: number; live: HTMLElement | null; stern?: boolean }) {
  const t = useT();
  const { units } = useFormat();
  const warned = useWarned(now) || !!stern;
  const { title, lines } = (of === "hour" ? hourDetail : dayDetail)(f, i, { t, units, now, warned });
  const top = useRef<HTMLParagraphElement>(null);
  // Below the edge of the screen or behind the tabs it would seem that nothing had happened: only as far as needed.
  useEffect(() => {
    top.current?.parentElement?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [i]);
  return (
    <>
      <p ref={top} className="text-[0.9375rem] leading-5 font-semibold text-ink">{title}</p>
      {lines.map((line) => (
        <p key={line} className="text-[0.875rem] leading-5 text-pretty text-ink-2 tabular">
          {line}
        </p>
      ))}
      {live && createPortal(`${title}. ${lines.join(" ")}`, live)}
    </>
  );
}
