"use client";

import { reportMagnitude } from "@/lib/feeds/report-words";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { useFormat } from "./use-format";

/** An official report's size, speed or rating in the person's units; null for one without. */
export function useMagnitude() {
  const fmt = useFormat();
  return (r: Pick<StormReport, "kind" | "magnitude" | "unit">): string | null => {
    const m = reportMagnitude(r);
    if (!m) return null;
    if (m.kind === "length") return fmt.precip(m.mm);
    if (m.kind === "speed") return fmt.wind(m.ms);
    if (m.kind === "rating") return m.text;
    return `${m.value}${m.unit ? ` ${m.unit.toLowerCase()}` : ""}`;
  };
}
