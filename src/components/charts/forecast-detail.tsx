"use client";

import { useContext, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { dayDetail, hourDetail, spoken } from "@/lib/weather/forecast-detail";
import { Doubt } from "../daily/doubt";
import type { DetailProps } from "./detail-slot";

/** The tap the page has scrolled for. */
let scrolledFor = 0;
/** Words this soon after a tap are its answer. */
const SOON_MS = 1000;

/** What the tapped hour or day has to say. */
export default function ForecastDetail({ f, now, of, i, live, tap, stern, warned }: DetailProps) {
  const t = useT();
  const { units } = useFormat();
  // An airport's report of rain that the forecast doesn't have counts for the tapped hour too, whatever else is in doubt.
  const until = Math.max(useContext(Doubt) ?? 0, f.current.reported?.until ?? 0);
  const { title, lines } = (of === "hour" ? hourDetail : dayDetail)(f, i, { t, units, now, stern, warned, until });
  const top = useRef<HTMLParagraphElement>(null);
  // Below the edge of the screen or behind the tabs it would seem that nothing had happened: only as far as needed, and
  // once for each tap. A new forecast, a new hour or a warning that comes in doesn't move somebody who reads elsewhere,
  // nor do words that come late on a slow line: by then somebody may be back at a warning on top.
  useEffect(() => {
    if (scrolledFor === tap) return;
    scrolledFor = tap;
    if (performance.now() - tap > SOON_MS) return;
    top.current?.parentElement?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [tap]);
  return (
    <>
      <p ref={top} className="text-[0.9375rem] leading-5 font-semibold text-ink">
        {title}
      </p>
      {lines.map((line) => (
        <p key={line} className="text-[0.875rem] leading-5 text-pretty text-ink-2 tabular">
          {line}
        </p>
      ))}
      {live && createPortal(spoken({ title, lines }), live)}
    </>
  );
}
