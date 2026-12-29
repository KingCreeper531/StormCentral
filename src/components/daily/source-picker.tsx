"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ForecastSourceId } from "@/lib/forecast-source-ids";
import { FORECAST_SOURCES, mayServe, sourcesFor } from "@/lib/forecast-sources";
import { useT } from "@/lib/i18n/use-t";
import { in48 } from "@/lib/us-outline";
import { cn } from "@/lib/utils";

/**
 * The forecast sources, each with what it's good for: first those worth picking at this place, the others after "Show
 * all". The chosen one is always among the first. `own`: our server has a fresh run for the place.
 */
export function SourcePicker({ id, lat, lon, chosen, own, onPick, onClose }: { id: string; lat: number; lon: number; chosen: ForecastSourceId; own: boolean; onPick: (id: ForecastSourceId) => void; onClose: () => void }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const us = in48(lat, lon);
  const there = FORECAST_SOURCES.filter((s) => s.id === chosen || (mayServe(s, lat, lon, us) && (s.id !== "own" || own)));
  const here = sourcesFor(lat, lon, us);
  const first = there.filter((s) => here.includes(s.id) || s.id === chosen);
  const rest = there.filter((s) => !first.includes(s));
  // "Show all" is gone once pressed: a keyboard goes on at the first row it brought.
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (all) next.current?.focus({ preventScroll: true });
  }, [all]);
  return (
    <div
      id={id}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
      className="mb-3 max-w-[34rem] border-y border-line">
      <ul aria-label={t("Forecast from")} className="divide-y divide-line">
        {[...first, ...(all ? rest : [])].map((s) => (
          <li key={s.id}>
            <button
              ref={s === rest[0] ? next : undefined}
              type="button"
              aria-current={s.id === chosen || undefined}
              onClick={() => onPick(s.id)}
              className="flex min-h-11 w-full items-start gap-2.5 py-2 text-left hover:bg-surface-2"
            >
              <Check className={cn("mt-0.5 size-4 shrink-0 text-accent", s.id !== chosen && "invisible")} aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">
                  {t(s.label)}
                  {s.id !== "auto" && s.id !== "own" && s.id !== "google" && (
                    <>
                      {" "}
                      <span className="ml-0.5 font-normal text-ink-2">{t(s.short)}</span>
                    </>
                  )}
                </span>
                <span className="block note">{t(us && "noteUs" in s ? s.noteUs : s.note)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rest.length > 0 && !all && (
        <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full border-t border-line py-2 pl-[1.625rem] text-left text-sm font-semibold text-accent hover:bg-surface-2">
          {t("Show all")}
        </button>
      )}
    </div>
  );
}
