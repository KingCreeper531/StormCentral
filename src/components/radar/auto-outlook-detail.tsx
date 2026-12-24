"use client";

import { ChevronRight, ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useHazards, useOutlook } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { OutlookResponse, WeatherAlert } from "@/lib/api/types";
import { officialFor, spcRisk } from "@/lib/auto-outlook/official";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import { outlookWords } from "@/lib/auto-outlook/words";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { untilIn } from "@/lib/weather/view";
import { AUTO_OUTLOOK_COLOR } from "../map/layers/auto-outlook-layer";
import { IconButton } from "../ui/button";
import { HazardSwatch } from "./alert-list";

const SPC_DISCUSSIONS = "https://www.spc.noaa.gov/products/md/";
const SPC_OUTLOOK = "https://www.spc.noaa.gov/products/outlook/day1otlk.html";
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** How many official products are named; the rest are on the map. */
const NAMED = 4;

function OfficialLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline pointer-coarse:min-h-11">
      {children}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}

function Part({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h4 className="text-[0.8125rem] font-semibold text-ink">{title}</h4>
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
  const spc = useOutlook(true).data as (OutlookResponse & { expires?: string | null }) | undefined;
  // An outlook that's over says nothing about now.
  const risk = useMemo(() => (spc && Date.parse(spc.expires ?? "") > now ? spcRisk(area, spc.features) : null), [spc, area, now]);
  const words = useMemo(() => outlookWords(area, outlook, { t, fmt, zone: timeZone, now }), [area, outlook, t, fmt, timeZone, now]);
  const opens = (a: WeatherAlert) => !!onAlert && alerts.some((x) => x.id === a.id);
  // Opened from a list further down, a phone's sheet stays scrolled: who wrote this has to be read first.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 }), [area.id]);
  return (
    <div ref={box} className={cn("min-w-0 space-y-4", className)}>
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
      <p className="text-sm leading-6 font-medium text-ink">{t("Written by Storm Central's computer, not by the Storm Prediction Center. An unofficial experiment, not a warning.")}</p>
      <section>
        <h4 className="text-[0.8125rem] font-semibold text-ink">{t("Official for this area")}</h4>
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
        <div className="mt-1 flex flex-col items-start gap-0.5 text-sm leading-6">
          <OfficialLink href={SPC_OUTLOOK}>{t("Storm Prediction Center's outlook for today")}</OfficialLink>
          {risk && (
            <p className="text-ink">
              {risk.name ? t(risk.share > 0.9 ? "{risk} (level {n} of 5) in this area" : "{risk} (level {n} of 5) in part of this area", { risk: t(risk.name), n: risk.level }) : sentence(t("no severe risk in this area"))}.
            </p>
          )}
          {risk && risk.share < 0.5 && <p className="text-ink">{t("Ours disagrees: the Storm Prediction Center has no severe risk for most of this area today. The official outlook counts.")}</p>}
          <OfficialLink href={SPC_DISCUSSIONS}>{t("Discussions of the Storm Prediction Center")}</OfficialLink>
        </div>
      </section>
      <div className="space-y-2 text-sm leading-6 text-ink-2">
        {words.doubt && <p className="font-medium text-ink">{words.doubt}</p>}
        <p>{words.lead}</p>
        <p>{words.place}</p>
      </div>
      <Part title={t("Right now")} lines={words.now} />
      <Part title={t("What speaks against it")} lines={words.against} />
      <details className="group border-t border-line pt-2">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 text-[0.8125rem] font-semibold text-ink pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
          {t("Details for weather fans")}
        </summary>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm leading-6 text-ink-2">
          {words.details.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="label mt-2">{words.source}</p>
      </details>
    </div>
  );
}
