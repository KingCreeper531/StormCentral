"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useRecentWarnings } from "@/hooks/later-queries";
import { withClock } from "@/lib/clock";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { WhatCameOpener } from "../history/what-came";
import { ErrorNote } from "../ui/misc";

function List({ lat, lon }: { lat: number; lon: number }) {
  const t = useT();
  const { data, error } = useRecentWarnings({ lat, lon });
  // The place's own time zone isn't known here: the device's, by its name.
  const time = (iso: string) => new Intl.DateTimeFormat(t.locale, withClock({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })).format(Date.parse(iso));
  if (error && !data) return <ErrorNote error={error} what="the past warnings" />;
  if (!data) return <p role="status" className="note">{t("Loading…")}</p>;
  if (!data.warnings.length) return <p role="status" className="note">{data.covered ? t("No tornado, severe thunderstorm or flash flood warning that covered this place ended in the last 7 days.") : t("No US warning is listed for this place in the last 7 days. Only the US National Weather Service's warnings are listed here.")}</p>;
  return (
    <ul className="divide-y divide-line">
      {data.warnings.map((w) => {
        const name = eventName(t.lang, w.name);
        return (
          <li key={`${w.key.wfo}-${w.key.kind}-${w.key.number}`} className="py-1.5">
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className={cn("font-medium", w.key.kind === "TO" ? "text-nogo" : "text-ink")}>{name}</span>
              <span className="note tabular">{time(w.issued)}</span>
            </p>
            <WhatCameOpener warning={w.key} name={t("{warning}, {time}", { warning: name, time: time(w.issued) })} />
          </li>
        );
      })}
    </ul>
  );
}

/** The storm warnings of the last week at a saved place, behind a button. Nothing is asked for until it's pressed. */
export function RecentWarnings({ place }: { place: { name: string; lat: number; lon: number } }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="basis-full pl-6">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-left text-xs text-accent hover:underline pointer-coarse:min-h-11">
        {t("Warnings of the last 7 days")}
        <span className="sr-only">: {place.name}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <div id={id}>{open && <List lat={place.lat} lon={place.lon} />}</div>
    </div>
  );
}
