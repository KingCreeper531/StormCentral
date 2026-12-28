"use client";

import { useEffect, useRef } from "react";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import { useT } from "@/lib/i18n/use-t";
import { hourMarks } from "@/lib/weather/hour-marks";

/** Words under one of the hours. They show only while the strip shows all of them: never half a sentence at its edge. */
function Mark({ text, left }: { text: string; left: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => (el.style.opacity = e!.intersectionRatio > 0.97 ? "" : "0"), { root: el.closest("[role=group]"), threshold: [0, 0.5, 0.97, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <p ref={ref} aria-hidden className="pointer-events-none absolute bottom-0 flex h-(--words) -translate-x-1/2 flex-col items-center whitespace-nowrap text-ink-2 transition-opacity" style={{ left }}>
      <span className="mb-1 h-1.5 w-px bg-line-strong" />
      <span className="text-[0.84375rem] leading-[1.125rem]">{text}</span>
    </p>
  );
}

/** What the big hour chart points out under its hours: the warmest ones, and sunset or sunrise. They lie over it, so nothing moves when they come. */
export function HourMarks({ f, now, idx }: { f: Forecast; now: number; idx: readonly number[] }) {
  const t = useT();
  const { units } = useFormat();
  return hourMarks(f, now, idx, { t, units }).map((m) => <Mark key={m.id} text={m.text} left={`${((m.at + 0.5) / idx.length) * 100}%`} />);
}
