"use client";

import { useQuery } from "@tanstack/react-query";
import { memo, useMemo, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useQuiet } from "@/hooks/use-soon";
import type { WeatherAlert } from "@/lib/api/types";
import { byDangerThenEnd, isEvent } from "@/lib/broadcast/warnings";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { useAppStore } from "@/store/app-store";
import { ErrorNote } from "../ui/misc";
import { Segmented } from "../ui/segmented";
import { AlertList } from "./alert-list";
import type { RadarData } from "./use-radar-data";
import { WarningSquares } from "./warning-squares";

/**
 * Every kind of warning in the country, and how many: not with the page's first code, but before anybody asks. Asked for
 * until it's here; without a connection that hasn't come, and isn't waited for in silence.
 */
export const allWarningsCode = { queryKey: ["code", "all-warnings"], queryFn: () => import("./all-warnings"), networkMode: "always" as const, retry: true, staleTime: Infinity, gcTime: Infinity };

/** Longer than any tap takes. */
const HOLD_MS = 2000;

/** The warnings near the place, or every one in the country, as squares or as a list. */
export const WarningsTab = memo(function WarningsTab({ data, selectedId, onFocus }: { data: RadarData; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const fmt = useFormat();
  // What is under a finger doesn't change: squares and rows stay as they are from the press until its click has come.
  const [held, hold] = useState<{ d: RadarData } | null>(null);
  const { d } = held ?? { d: data };
  const press = () => {
    const now = { d };
    hold(now);
    // Unless another press holds them by then.
    setTimeout(() => hold((held) => (held === now ? null : held)), HOLD_MS);
  };
  // The two switches answer at once.
  const { radar, setRadar } = data;
  const { now, warningZone, archived } = d;
  const { national, holding, noOutline, lacking, nationalFailed, warningsFailed, warningsLoading, warningsOld, hazardsFailed, partial, error, ranked, reportsFor, allAsked, canada, listed } = d.alerts;
  const squares = radar.warningsView === "squares";
  const all = radar.warningsScope === "all";
  const quiet = useQuiet();
  // Asking again after a failure is no news: the words stay.
  const { data: code, failureCount: noCode } = useQuery({ ...allWarningsCode, enabled: squares && !archived && (all || quiet) });
  // Of a past day the archive has only the storms' warnings: there these are all there is.
  const every = useMemo(() => (code && !archived ? code.everything(d.alerts, now, t) : null), [code, archived, d.alerts, now, t]);
  // The whole country's, as squares; and all of its kinds.
  const country = squares && all;
  const whole = country && !archived;
  const warnings = every?.squares ?? [...holding, ...noOutline, ...(canada?.storms ?? [])].sort(byDangerThenEnd);
  // Only a number that is all of them.
  const n = every ? every.count : archived && national.data ? warnings.length : null;
  const items = country ? warnings : ranked.map((r) => r.alert);
  // Something else can have a square too, a tsunami: of the storms' that says nothing.
  const none = whole && every ? !every.storms : !items.length;
  // Nothing to list yet, or nothing known. Every US warning needs only the national list; the nearby ones also this place's own.
  const pending = none && (country ? nationalFailed || !national.data || warningsOld : warningsFailed || warningsLoading);
  const within = { distance: fmt.distanceKm(d.radiusKm), place: d.placeName, n: LSR_HOURS };
  // An archive stands in for the NWS's list (AlertsResponse.from): it can't say that there are none.
  const archive = !archived && national.data?.from ? t("From the Iowa State University archive, the weather service isn't answering") : null;
  // Not "none": a watch or a county-wide alert may be missing.
  const example = useAppStore((s) => isExample(s.location));
  // A storm's warning without its outline, or a message that can't be read: "none" would be untrue.
  const missing = lacking ? t("The map may be missing some warnings.") : null;
  const noneNearby = archive ?? missing ?? (partial ? t("Watches and county-wide alerts couldn't be loaded.") : example ? t("No tornado, severe thunderstorm or flash flood warnings within {distance} of {place}", within) : allAsked ? t("No tornado, severe thunderstorm or flash flood warnings within {distance}", within) : t("No US tornado, severe thunderstorm or flash flood warnings within {distance}", within));
  // The list of all says itself what it lacks: another list that fails, the outlooks' say, is none of its warnings.
  const mapLacks = hazardsFailed && !warningsFailed && !(whole && every);
  const words = archived ? t("No tornado, severe thunderstorm or flash flood warnings then") : noneNearby;
  // Only the storms' own list can tell that there are none, and only while the map has none that it lacks.
  const noneInAll = archive ?? missing ?? (every ? every.none : listed.some((a) => isEvent(a.event)) ? null : t("No tornado, severe thunderstorm or flash flood warnings in the US right now."));
  const where = t(country ? "Every storm-based NWS warning in effect then" : "Within {distance} of {place}", within);
  const notes = [
    mapLacks && t("Some watches, advisories and other kinds of warnings couldn't be loaded, so the map may be missing them. Trying again automatically."),
    // The line before says the same.
    !none && !mapLacks && !warningsFailed && missing,
    !none && archive,
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3 md:px-5">
        <Segmented
          ariaLabel={t("Warnings view")}
          size="sm"
          value={radar.warningsView}
          onChange={(warningsView) => setRadar({ warningsView })}
          options={[
            { value: "squares", label: t("Squares") },
            { value: "list", label: t("List") },
          ]}
        />
        {squares && (
          <Segmented
            ariaLabel={t("Which warnings")}
            size="sm"
            value={radar.warningsScope}
            onChange={(warningsScope) => setRadar({ warningsScope })}
            options={[
              { value: "nearby", label: t("Nearby") },
              { value: "all", label: t(canada ? "US and Canada" : "All US") + (n != null ? ` (${n})` : "") },
            ]}
          />
        )}
      </div>
      {(national.isLoading || (pending && (warningsLoading || warningsOld))) && !warningsFailed && (
        <p role="status" className="label px-4 pt-3 pb-1 md:px-6">
          {t("Loading NWS warnings")}
        </p>
      )}
      {warningsFailed && (
        <div className="px-4 pt-3 pb-1 md:px-6">
          <ErrorNote error={error} what="the NWS warnings" />
        </div>
      )}
      {notes.map(
        (note) =>
          note && (
            <p key={note} role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
              {note}
            </p>
          ),
      )}
      {whole && none && !pending && noneInAll && (
        <p role="status" className="px-4 pt-3 text-[0.8125rem] leading-5 text-ink-2 md:px-6">
          {noneInAll}
        </p>
      )}
      <div className="md:px-2" onPointerDown={press}>
        {!squares
          ? !pending && <AlertList items={ranked} selectedId={selectedId} onSelect={onFocus} now={now} timeZone={warningZone} emptyTitle={words} />
          : (whole ? items.length > 0 : !pending) && <WarningSquares items={items} reportsFor={reportsFor} selectedId={selectedId} onSelect={onFocus} now={now} timeZone={warningZone} emptyTitle={words} />}
      </div>
      {whole &&
        (code && every ? (
          <div onPointerDown={press}>
            <code.AllWarnings data={d} all={every} selectedId={selectedId} onFocus={onFocus} />
          </div>
        ) : (
          <p role="status" className="label px-4 py-3 md:px-6">
            {noCode ? t("The other kinds of warnings couldn't be loaded. Trying again automatically.") : t("Loading the other kinds of warnings")}
          </p>
        ))}
      {!whole && !none && (
        <p className="label border-t border-line px-4 py-3 md:px-6">
          {squares ? `${where}. ${t("Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers).", within)}` : where}
        </p>
      )}
    </>
  );
});
