"use client";

import { ExternalLink, X } from "lucide-react";
import { useMemo } from "react";
import { useHazards } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { WeatherAlert } from "@/lib/api/types";
import { officialFor } from "@/lib/auto-outlook/official";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import { outlookWords } from "@/lib/auto-outlook/words";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { untilIn } from "@/lib/weather/view";
import { AUTO_OUTLOOK_COLOR } from "../map/layers/auto-outlook-layer";
import { IconButton } from "../ui/button";
import { HazardSwatch } from "./alert-list";

/** SPC's own page of discussions, for when none of them is about this area. */
const SPC_PAGE = "https://www.spc.noaa.gov/products/md/";
/** How many official products are named; the rest are on the map. */
const NAMED = 4;

function Part({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h4 className="text-[13px] font-semibold text-ink">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-4 text-sm leading-6 text-ink-2">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

/** One area of the automatic storm outlook in words. What's official about the same place stands above ours. Unstyled container, like `AlertDetail`. */
export function AutoOutlookDetail({
  area,
  outlook,
  alerts,
  onAlert,
  now,
  timeZone,
  onClose,
  hideTitle = false,
  className,
}: {
  area: AutoArea;
  outlook: AutoOutlook;
  /** Every official product that can be opened here. */
  alerts: WeatherAlert[];
  onAlert?: (a: WeatherAlert) => void;
  now: number;
  timeZone: string | undefined;
  onClose?: () => void;
  hideTitle?: boolean;
  className?: string;
}) {
  const t = useT();
  const fmt = useFormat();
  // The discussions and watches, also when the map doesn't draw them.
  const hazards = useHazards(true);
  const official = useMemo(() => officialFor(area, [...alerts, ...(hazards.data?.alerts ?? [])]), [area, alerts, hazards.data]);
  const words = useMemo(() => outlookWords(area, outlook, { t, fmt, zone: timeZone, now }), [area, outlook, t, fmt, timeZone, now]);
  const opens = (a: WeatherAlert) => !!onAlert && alerts.some((x) => x.id === a.id);
  return (
    <div className={cn("min-w-0 space-y-4", className)}>
      {!hideTitle && (
        <div className="flex items-start gap-3">
          <HazardSwatch color={AUTO_OUTLOOK_COLOR} className="mt-2" />
          <h3 className="min-w-0 flex-1 text-base leading-6 font-semibold text-ink">{t("Automatic storm outlook")}</h3>
          {onClose && (
            <IconButton label={t("Close outlook")} size="sm" onClick={onClose} className="-mt-1 -mr-2">
              <X className="size-4" aria-hidden />
            </IconButton>
          )}
        </div>
      )}
      <p className="text-sm leading-6 font-medium text-ink">{t("Automatic and unofficial: a computer wrote this from weather data. It's an experiment, not a warning, and not from the National Weather Service.")}</p>
      <section>
        <h4 className="text-[13px] font-semibold text-ink">{t("Official for this area")}</h4>
        {official.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {official.slice(0, NAMED).map((a) => (
              <li key={a.id} className="flex items-baseline gap-2 text-sm leading-6">
                <HazardSwatch color={a.color} />
                {opens(a) ? (
                  <button type="button" onClick={() => onAlert!(a)} className="min-h-6 text-left text-accent hover:underline pointer-coarse:min-h-11">
                    {eventName(t.lang, a.event)}
                  </button>
                ) : (
                  <span className="text-ink">{eventName(t.lang, a.event)}</span>
                )}
                <span className="text-ink-3 tabular">{t("until {when}", { when: untilIn(timeZone, a.ends ?? a.expires, now, t) })}</span>
              </li>
            ))}
            {official.length > NAMED && <li className="text-sm leading-6 text-ink-3">{t("and {n} more on the map", { n: official.length - NAMED })}</li>}
          </ul>
        )}
        <a href={SPC_PAGE} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-accent hover:underline pointer-coarse:min-h-11">
          {t("Discussions of the Storm Prediction Center")}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </section>
      <p className="text-sm leading-6 text-ink-2">{words.lead}</p>
      <Part title={t("How sure")} lines={[words.sure, ...words.record]} />
      <Part title={t("Why")} lines={words.why} />
      <Part title={t("What speaks against it")} lines={words.against} />
      <Part title={t("Right now")} lines={words.now} />
      <p className="label">{words.source}</p>
    </div>
  );
}
