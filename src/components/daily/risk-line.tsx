"use client";

import { TriangleAlert } from "lucide-react";
import { useOutlook } from "@/hooks/radar-queries";
import { useT } from "@/lib/i18n/use-t";
import { outlookDay, riskAt } from "@/lib/storm-risk";
import { cn } from "@/lib/utils";

/** When its day is over (lib/feeds/outlook). */
type Ends = { expires?: string | null } | undefined;

export interface RiskProps {
  /** The place, and when the storms begin that are spoken of (ms). */
  place: { lat: number; lon: number };
  at: number;
  /** Today's, on a line of its own under the heading; else a sentence that follows the one about a later day, on the same line without a `className`. */
  today: boolean;
  className?: string;
}

/** After a sentence about thunderstorms: that they could be severe, by the Storm Prediction Center's outlook for that hour. */
export function RiskLine({ place, at, today, className }: RiskProps) {
  const t = useT();
  const first = useOutlook(true, "categorical").data;
  const day = outlookDay(at, Date.parse((first as Ends)?.expires ?? ""));
  const later = useOutlook(day != null && day > 1, "categorical", day ?? 2).data;
  // The second day's file can be older than the first's: then the third has that day.
  const next = day === 2 && at >= Date.parse((later as Ends)?.expires ?? "");
  const third = useOutlook(next, "categorical", 3).data;
  const risk = [first, later, third].map((o) => riskAt(o, place, at, today)).find((r) => r) ?? null;
  if (!risk) return null;
  const said = `${t(risk.name)}, ${t("level {n} of 5", { n: risk.level })}`;
  if (!today)
    return (
      <span className={className}>
        {!className && ". "}
        {t("They could be severe.")} {said}
      </span>
    );
  return (
    <div className={cn("flex items-start gap-2 text-ink", className)}>
      <TriangleAlert className="mt-px size-[1.125rem] shrink-0" aria-hidden />
      <p className="min-w-0">
        <b className="block text-base leading-[1.3125rem] font-semibold">{t("They could be severe.")}</b>
        <span className="block text-[0.84375rem] leading-[1.1875rem] text-ink-2">{said}</span>
      </p>
    </div>
  );
}
