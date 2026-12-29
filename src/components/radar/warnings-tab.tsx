"use client";

import { useQuery } from "@tanstack/react-query";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useQuiet } from "@/hooks/use-soon";
import type { WeatherAlert } from "@/lib/api/types";
import { byDangerThenEnd, isEvent } from "@/lib/broadcast/warnings";
import { placeLine, type Where } from "@/lib/first-place";
import { isExample } from "@/lib/first-visit";
import { alertName } from "@/lib/i18n/alert-name";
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
const LET_GO = ["click", "pointercancel", "scroll"];

/**
 * What can be tapped stays where it is while a finger is on it: `held` is what was there at the press, until its click,
 * until the finger scrolls, and never longer than two seconds. A press in that time doesn't lengthen it, or somebody who
 * goes on tapping would see no new warning. What stands above it (`data-words`) says what is known now, in the room it had.
 */
function useHeld<T>() {
  const page = useRef<HTMLDivElement>(null);
  const [held, hold] = useState<T | null>(null);
  useLayoutEffect(() => {
    if (!held) return;
    const words = page.current!.querySelectorAll<HTMLElement>("[data-words]");
    words.forEach((el) => (el.style.cssText = `height:${el.offsetHeight}px;overflow:hidden`));
    const letGo = () => hold(null);
    const timer = setTimeout(letGo, HOLD_MS);
    // The click only once the row has had it; a list's scrolling isn't heard here in any other way.
    LET_GO.forEach((name) => addEventListener(name, letGo, name !== "click"));
    return () => {
      clearTimeout(timer);
      LET_GO.forEach((name) => removeEventListener(name, letGo, name !== "click"));
      words.forEach((el) => (el.style.cssText = ""));
    };
  }, [held]);
  return { page, held, hold };
}

/** The warnings near the place, or every one in the country, as squares or as a list. */
export const WarningsTab = memo(function WarningsTab({ data: d, selectedId, onFocus }: { data: RadarData; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const fmt = useFormat();
  const { radar, setRadar, now, warningZone, archived } = d;
  const { national, holding, noOutline, lacking, nationalFailed, warningsFailed, warningsLoading, warningsOld, hazardsFailed, partial, error, ranked, allAsked, checked, allChecked, canada, listed } = d.alerts;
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
    none && !pending && !archive && (country ? allChecked : checked),
  ];
  // Which of a storm's counties is the nearest: only asked for where one is near and has several.
  const { data: nearest } = useQuery({
    queryKey: ["nearest-county"],
    queryFn: () => import("@/lib/map/nearest-county").then((m) => m.loadNearestCounty()),
    enabled: ranked.some((r) => !r.inside && /, [A-Z]{2};/.test(r.alert.areaDesc)),
    staleTime: Infinity,
  });
  const lies: Where = (a) => {
    const at = ranked.find((r) => r.alert.id === a.id);
    return [placeLine(a, d.loc, at, nearest, t), at && !at.inside && (nearest?.(a.areaDesc, d.loc) || !a.areaDesc.includes(";")) && t("{distance} away", { distance: fmt.distanceKm(at.distanceKm) })];
  };
  const { page, held, hold } = useHeld<{ d: RadarData; items: WeatherAlert[]; every: typeof every }>();
  const here = held ?? { d, items, every };
  // Its square waits for the finger. That there is one doesn't.
  const fresh = held && !none && warnings.find((a) => !held.items.some(({ id }) => id === a.id));
  const sentence = whole && (none ? !pending && noneInAll : fresh && `${alertName(t.lang, fresh)}: ${lies(fresh)[0]}`);
  return (
    <div ref={page} onPointerDown={(e) => !held && (e.target as Element).closest("li") && hold(here)}>
      <div data-words>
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
        {sentence && (
          <p role="status" className="px-4 pt-3 text-[0.8125rem] leading-5 text-ink-2 md:px-6">
            {sentence}
          </p>
        )}
      </div>
      <div className="md:px-2">
        {!squares
          ? (held || !pending) && <AlertList items={here.d.alerts.ranked} selectedId={selectedId} onSelect={onFocus} now={here.d.now} timeZone={warningZone} emptyTitle={words} where={lies} />
          : (whole ? here.items.length > 0 : held || !pending) && <WarningSquares items={here.items} reportsFor={here.d.alerts.reportsFor} selectedId={selectedId} onSelect={onFocus} now={here.d.now} timeZone={warningZone} emptyTitle={words} where={lies} />}
      </div>
      {whole &&
        (code && every ? (
          <code.AllWarnings data={d} all={every} here={here} selectedId={selectedId} onFocus={onFocus} />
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
    </div>
  );
});
