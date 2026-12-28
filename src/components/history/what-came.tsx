"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useWhatCame } from "@/hooks/later-queries";
import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { formatters } from "@/lib/weather/units";
import { cameWords } from "@/lib/what-came";
import type { WarningKey } from "@/lib/what-came-key";
import { useAppStore } from "@/store/app-store";
import { rich } from "../daily/rich";
import { OutsideLink } from "../news/outside-link";
import { ErrorNote } from "../ui/misc";

const LINK = "text-accent underline underline-offset-2";
const RECORD = "https://www.ncei.noaa.gov/access/storm-events-database/";

/** What was reported inside a warning that's over, in a few sentences. It loads when it's first shown. */
export function WhatCameLines({ warning }: { warning: WarningKey }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const now = useNow();
  const { data, error } = useWhatCame(warning);
  const show = {
    hail: (mm: number) => (units.precip === "mm" ? `${Math.round(mm)}\u00a0mm` : `${(Math.round((mm / 25.4) * 100) / 100).toLocaleString(t.locale)}\u00a0in`),
    wind: (ms: number) => formatters(units).wind(ms),
    distance: (km: number) => formatters(units).distanceKm(km),
  };
  return (
    <div role="status" className="mt-1 max-w-[68ch] space-y-1 text-[0.8125rem] leading-relaxed text-ink">
      {data ? (
        <>
          {cameWords(data, t, show, now).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {data.page && (
            <p>
              <OutsideLink href={data.page} className={LINK}>{t("The National Weather Service's page about that day")}</OutsideLink>
            </p>
          )}
          <p>
            {rich(t("Reports are only the first word. Final ratings, and how many were hurt or died, are in {record}, some months later."), {
              record: <OutsideLink href={RECORD} className={LINK}>{t("NOAA's Storm Events Database")}</OutsideLink>,
            })}
          </p>
          <p className="note">{t("From storm reports to the National Weather Service inside the warning's first outline, from its start to its end. Their times are often estimated. A tornado counts where it was reported, often where it began: one that came in from outside may be missing.")}</p>
        </>
      ) : error ? (
        <ErrorNote error={error} what="the storm reports" />
      ) : (
        <p className="text-ink-2">{t("Loading…")}</p>
      )}
    </div>
  );
}

/** The same behind a button, for a list of warnings. `name` tells its button from the others. */
export function WhatCameOpener({ warning, name }: { warning: WarningKey; name: string }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("mt-0.5", !open && "print:hidden")}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-left text-xs text-accent hover:underline pointer-coarse:min-h-11 print:hidden">
        {t("What was reported inside it")}
        <span className="sr-only">: {name}</span>
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <div id={id}>{open && <WhatCameLines warning={warning} />}</div>
    </div>
  );
}
