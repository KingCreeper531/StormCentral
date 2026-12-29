"use client";

import { ChevronRight, ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { US_HAZARDS } from "@/hooks/queries";
import { useHazards } from "@/hooks/radar-queries";
import { useOutlook } from "@/hooks/use-outlook";
import { useFormat } from "@/hooks/use-format";
import type { OutlookResponse, WeatherAlert } from "@/lib/api/types";
import { inForce, officialFor, spcRisk } from "@/lib/auto-outlook/compare";
import type { AutoArea, AutoOutlook } from "@/lib/auto-outlook/types";
import { outlookWords } from "@/lib/auto-outlook/words";
import { inEffect } from "@/lib/alerts";
import { hazardsIncomplete } from "@/lib/hazards-incomplete";
import { nameAlone } from "@/lib/i18n/name-alone";
import { useT } from "@/lib/i18n/use-t";
import { isPast } from "@/lib/feeds/true-time";
import type { PlaceZone } from "@/lib/clock";
import { cn } from "@/lib/utils";
import { issuedIn, endIn } from "@/lib/weather/view";
import { useLasting } from "@/hooks/use-lasting";
import type { AutoOutlookState } from "@/hooks/use-auto-outlook";
import { AUTO_OUTLOOK_COLOR } from "../map/layers/auto-outlook-layer";
import { IconButton } from "../ui/button";
import Link from "../ui/link";
import { PanelBoundary } from "../ui/panel-boundary";
import { HazardSwatch } from "./alert-list";

/** The hazards of the US products alone: another country's service being down says nothing about warnings here. */
function usOnly(h: ReturnType<typeof useHazards>): ReturnType<typeof useHazards> {
  const us = (s: string) => (US_HAZARDS as readonly string[]).includes(s);
  return { ...h, data: h.data && { ...h.data, failed: h.data.failed.filter(us) }, sources: h.sources.slice(0, US_HAZARDS.length) };
}

const SPC_DISCUSSIONS = "https://www.spc.noaa.gov/products/md/";
const NWS = "https://www.weather.gov/";
const SPC_OUTLOOK = "https://www.spc.noaa.gov/products/outlook/day1otlk.html";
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

/** Who wrote it: the first line, whatever comes after. */
function Author() {
  const t = useT();
  return <p className="text-sm leading-6 font-medium text-ink">{t("Written by Storm Central's computer, not by the Storm Prediction Center. An unofficial experiment, not a warning.")}</p>;
}

/** What the National Weather Service and its Storm Prediction Center have for the same place. */
function Official({ areas, alerts, alertsFailed, onAlert, now, timeZone }: Pick<DetailProps, "alerts" | "alertsFailed" | "onAlert" | "now" | "timeZone"> & { areas: readonly AutoArea[] }) {
  const t = useT();
  // The discussions and watches, also when the map doesn't draw them.
  const hazards = usOnly(useHazards(true, true, false));
  const official = useMemo(() => inEffect(officialFor(areas, [...alerts, ...(hazards.data?.alerts ?? [])]), now), [areas, alerts, hazards.data, now]);
  // The first load takes a few seconds: until then it says so, and after that that something is missing.
  const slow = useLasting(hazards.waiting, 10_000);
  const failed = alertsFailed || slow || (!hazards.waiting && hazardsIncomplete(hazards, now));
  const spc = useOutlook(true);
  const outlook = spc.data as (OutlookResponse & { expires?: string | null }) | undefined;
  // An outlook that's over says nothing about now.
  const risk = useMemo(() => (outlook?.expires && !isPast(Date.parse(outlook.expires), now) ? spcRisk(areas[0]!, outlook.features) : null), [outlook, areas, now]);
  const opens = (a: WeatherAlert) => !!onAlert && alerts.some((x) => x.id === a.id);
  return (
    <section>
      <h4 className="text-[0.8125rem] font-semibold text-ink">{t("Official for this area")}</h4>
      {failed ? (
        <p role="status" className="mt-1 text-sm leading-6 text-ink">
          {t("Official products couldn't be loaded.")} <OfficialLink href={NWS}>{t("Warnings on weather.gov")}</OfficialLink>
        </p>
      ) : (
        hazards.waiting && (
          <p role="status" className="mt-1 text-sm leading-6 text-ink-3">
            {t("Loading official products")}
          </p>
        )
      )}
      {official.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {official.slice(0, NAMED).map((a) => (
            <li key={a.id} className="flex items-baseline gap-2 text-sm leading-6">
              <HazardSwatch color={a.color} />
              {opens(a) ? (
                <button type="button" onClick={() => onAlert!(a)} className="min-h-6 text-left text-accent hover:underline pointer-coarse:min-h-11">
                  {nameAlone(a, t)}
                </button>
              ) : (
                <span className="text-ink">{nameAlone(a, t)}</span>
              )}
              <span className="text-ink-3 tabular">{t("until {when}", { when: endIn(timeZone, a.ends ?? a.expires, now, t) })}</span>
            </li>
          ))}
          {official.length > NAMED && <li className="text-sm leading-6 text-ink-3">{t("and {n} more on the map", { n: official.length - NAMED })}</li>}
        </ul>
      )}
      <div className="mt-1 flex flex-col items-start gap-0.5 text-sm leading-6">
        <OfficialLink href={SPC_OUTLOOK}>{t("Storm Prediction Center's outlook for today")}</OfficialLink>
        {risk?.name ? (
          <p className="text-ink">{t(risk.share > 0.9 ? "{risk} (level {n} of 5) in this area" : "{risk} (level {n} of 5) in part of this area", { risk: t(risk.name), n: risk.level })}.</p>
        ) : risk ? (
          // Under a warning or a watch, "no level here" would be the wrong thing to read.
          !inForce(official) && !failed && !hazards.waiting && <p className="text-ink">{t("The Storm Prediction Center's outlook has no severe level here. Ours differs.")}</p>
        ) : (
          (spc.isError || outlook) && <p className="text-ink">{t("The Storm Prediction Center's outlook couldn't be loaded.")}</p>
        )}
        <OfficialLink href={SPC_DISCUSSIONS}>{t("Discussions of the Storm Prediction Center")}</OfficialLink>
      </div>
    </section>
  );
}

function Text({ area, outlook, now, timeZone }: { area: AutoArea; outlook: AutoOutlook; now: number; timeZone: PlaceZone }) {
  const t = useT();
  const fmt = useFormat();
  const words = useMemo(() => outlookWords(area, outlook, { t, fmt, zone: timeZone, now }), [area, outlook, t, fmt, timeZone, now]);
  return (
    <>
      <div className="space-y-2 text-sm leading-6 text-ink-2">
        <p>{words.lead}</p>
        <p>{words.size}</p>
        <p>{words.place}</p>
      </div>
      <Link href="/outlook-record" className="inline-flex items-center text-sm text-accent hover:underline pointer-coarse:min-h-11">
        {t("How good has it been?")}
      </Link>
      {words.measured.length > 0 && <Part title={t("When this was written")} lines={words.measured} />}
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
      <p className="label">{t("Updated {time}", { time: issuedIn(timeZone, outlook.made, now, t) })}</p>
    </>
  );
}

interface DetailProps {
  /** What was picked: it stays the same while the area goes from one hourly file to the next. */
  openId: string;
  /** Null once nothing drawn covers it any more. */
  area: AutoArea | null;
  /** Every outline it has had since it was opened, the newest first. */
  had: readonly AutoArea[];
  state: AutoOutlookState;
  /** Every official product that can be opened here. */
  alerts: WeatherAlert[];
  /** The official warnings couldn't be loaded. */
  alertsFailed: boolean;
  onAlert?: (a: WeatherAlert) => void;
  now: number;
  timeZone: PlaceZone;
  onClose?: () => void;
  hideTitle?: boolean;
  className?: string;
}

/**
 * One area of the automatic storm outlook in words. What's official about the same place stands above ours. An open text
 * follows its area from file to file; once it's gone or can't be had, it says so and keeps what's official. Unstyled container, like `AlertDetail`.
 */
export function AutoOutlookDetail({ openId, area, had, state, alerts, alertsFailed, onAlert, now, timeZone, onClose, hideTitle = false, className }: DetailProps) {
  const t = useT();
  // Opened from a list further down, a phone's sheet stays scrolled: who wrote this has to be read first.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Nothing is returned: newer browsers' scrollTo gives a promise, which React would take for a clean-up and call.
    box.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 });
  }, [openId]);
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
      <Author />
      {/* What's official stays, whatever becomes of ours. */}
      {had[0] && <Official areas={had} alerts={alerts} alertsFailed={alertsFailed} onAlert={onAlert} now={now} timeZone={timeZone} />}
      {area && state.status === "ready" ? (
        <PanelBoundary name="auto-outlook-text" resetKey={area.id} fallback={() => <p className="text-sm leading-6 text-ink">{t("Not available right now.")}</p>}>
          <Text area={area} outlook={state.outlook} now={now} timeZone={timeZone} />
        </PanelBoundary>
      ) : (
        <p role="status" className="text-sm leading-6 text-ink">
          {t(state.status === "ready" ? "The newest outlook draws no area here. That doesn't mean the danger is over: severe storms can still happen." : "Not available right now.")}
        </p>
      )}
      {!had[0] && <OfficialLink href={SPC_DISCUSSIONS}>{t("Discussions of the Storm Prediction Center")}</OfficialLink>}
    </div>
  );
}
