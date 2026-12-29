"use client";

import { useState } from "react";
import type { ScoreResult } from "@/lib/science/scores";
import type { WindSample } from "@/lib/science/wind";
import { fmtIn } from "@/lib/weather/view";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Section } from "../ui/section";
import { StatusText, statusColor } from "../ui/status";

/** English; show with `t(VERDICT[status])`. */
export const VERDICT: Record<ScoreResult["status"], string> = { go: "Good to fly", caution: "Fly with caution", "no-go": "Grounded" };

export interface FlightHour {
  i: number;
  t: number;
  atAlt: WindSample | null;
  /** Null when the forecast has no gusts. */
  gustAtAlt: number | null;
  result: ScoreResult;
}

/** The warning, or what isn't known of the warnings, that speaks against the hour: its wind can be calm. */
const warnedOf = (h?: FlightHour) => h?.result.factors.find((x) => x.key === "warnings")?.detail;

/**
 * Hourly go / caution / no-go strip. Phones: 12 columns over two rows with an
 * hour label every 3 hours; md+: one row of 24. Pointing at or tapping a cell
 * shows that hour in the readout underneath, so nothing depends on hover.
 */
export function FlightWindows({ hours, timeZone }: { hours: FlightHour[]; timeZone: string }) {
  const t = useT();
  const fmt = useFormat();
  const [sel, setSel] = useState<number | null>(null);
  const hourFmt = fmtIn(timeZone, { hour: "numeric" }, t.locale);
  const shown = sel != null && sel < hours.length ? sel : 0;
  const h = hours[shown];
  const why = warnedOf(h);
  const hourLabel = (k: number, time: number) => (k === 0 ? t("Now") : hourFmt.format(time));

  return (
    <Section title={t("Flight windows")} subtitle={t("Next 24 hours")}>
      {/* Every hour has its name where they fit side by side at the size they are written in, else every third. */}
      <div className="@container text-[0.71875rem]">
        <ol
          aria-label={t("Hourly flight status")}
          className="grid grid-cols-12 gap-x-[2px] gap-y-3 md:grid-cols-24"
          onPointerLeave={(e) => {
            // Touch pointers "leave" right after lifting; keep the tapped hour selected.
            if (e.pointerType === "mouse") setSel(null);
          }}
        >
          {hours.map((hr, k) => {
            const verdict = t(VERDICT[hr.result.status]);
            const text = `${hourFmt.format(hr.t)}: ${verdict} (${hr.result.score})`;
            const its = warnedOf(hr);
            return (
              <li key={hr.i} title={text} className="flex min-w-0 flex-col" onPointerEnter={() => setSel(k)} onPointerDown={() => setSel(k)}>
                <span
                  aria-hidden
                  className="h-10 rounded-[2px]"
                  style={{ background: statusColor(hr.result.status), opacity: 0.35 + (hr.result.score / 100) * 0.65 }}
                />
                <span aria-hidden className={cn("mt-1 h-0.5 rounded-[1px]", k === shown ? "bg-accent" : "bg-transparent")} />
                <span
                  aria-hidden
                  className={cn(
                    "mt-1.5 text-[0.71875rem] leading-none whitespace-nowrap tabular",
                    k === 0 ? "font-semibold text-ink" : "text-ink-2",
                    k % 3 !== 0 && "invisible overflow-hidden @min-[75em]:visible @min-[75em]:overflow-visible",
                  )}
                >
                  {hourLabel(k, hr.t)}
                </span>
                {/* Read out where it changes, not with each of the hours it lasts. */}
                <span className="sr-only">{its && its !== warnedOf(hours[k - 1]) ? `${text}. ${its}` : text}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-line pt-3 lg:flex-row lg:items-center lg:justify-between">
        {h && (
          <div className="min-w-0 text-sm">
            <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-12 font-semibold text-ink tabular">{hourLabel(shown, h.t)}</span>
              <StatusText status={h.result.status} label={t(VERDICT[h.result.status])} />
              <span className="text-ink-2 tabular">{t("Score {n}", { n: h.result.score })}</span>
              <span className="text-ink-2 tabular">{t("Wind {wind}, gusts {gust}", { wind: fmt.wind(h.atAlt?.speedMs), gust: fmt.wind(h.gustAtAlt) })}</span>
            </p>
            {/* Its line is there for every hour once one has it: the page below doesn't jump from hour to hour. */}
            {hours.some(warnedOf) && <p className="mt-1 min-h-[1lh] text-ink-2">{why}</p>}
          </div>
        )}
        <div role="group" aria-label={t("Legend")} className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <StatusText status="go" label={t("Go")} className="text-sm text-ink-2" />
          <StatusText status="caution" label={t("Caution")} className="text-sm text-ink-2" />
          <StatusText status="no-go" label={t("No-go")} className="text-sm text-ink-2" />
          <span className="note">{t("Stronger colors score higher.")}</span>
        </div>
      </div>
    </Section>
  );
}
