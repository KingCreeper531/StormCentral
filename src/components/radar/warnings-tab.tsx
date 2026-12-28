"use client";

import { useQuery } from "@tanstack/react-query";
import { endsAt } from "@/lib/alerting/told";
import { memo, useMemo } from "react";
import { useFormat } from "@/hooks/use-format";
import { useQuiet } from "@/hooks/use-soon";
import type { WeatherAlert } from "@/lib/api/types";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { byDanger } from "@/lib/warning-advice";
import { useAppStore } from "@/store/app-store";
import { ErrorNote } from "../ui/misc";
import { Segmented } from "../ui/segmented";
import { AlertList } from "./alert-list";
import type { RadarData } from "./use-radar-data";
import { WarningSquares } from "./warning-squares";

/** Every kind of warning in the country, and how many: not with the page's first code, but before anybody asks. */
export const allWarningsCode = { queryKey: ["code", "all-warnings"], queryFn: () => import("./all-warnings"), refetchInterval: ({ state }: { state: { status: string } }) => (state.status === "error" ? 10_000 : false), staleTime: Infinity, gcTime: Infinity };

/** The warnings near the place, or every one in the country, as squares or as a list. */
export const WarningsTab = memo(function WarningsTab({ data: d, selectedId, onFocus }: { data: RadarData; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const fmt = useFormat();
  const { radar, setRadar, now, warningZone, archived } = d;
  const { national, warnings: outlined, noOutline, lacking, nationalFailed, warningsFailed, warningsLoading, warningsOld, hazardsFailed, partial, error, ranked, reportsFor, allAsked, canada } = d.alerts;
  const squares = radar.warningsView === "squares";
  const all = radar.warningsScope === "all";
  const quiet = useQuiet();
  const { data: code, isError: noCode } = useQuery({ ...allWarningsCode, enabled: squares && !archived && (all || quiet) });
  // Of a past day the archive has only the storms' warnings: there these are all there is.
  const every = useMemo(() => (code && !archived ? code.everything(d.alerts, now) : null), [code, archived, d.alerts, now]);
  const whole = squares && all && !archived;
  const warnings = every?.squares ?? [...outlined, ...noOutline, ...(canada?.storms ?? [])];
  // Only a number that is all of them.
  const n = every ? every.count : archived && national.data ? warnings.length : null;
  const items = all ? [...warnings].sort((x, y) => byDanger(x, y) || (endsAt(x) - endsAt(y) || 0)) : ranked.map((r) => r.alert);
  // Nothing to list yet, or nothing known. Every US warning needs only the national list; the nearby ones also this place's own.
  const pending = squares && all ? !items.length && (nationalFailed || !national.data || warningsOld) : !ranked.length && (warningsFailed || warningsLoading);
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
  const none = archived ? t("No tornado, severe thunderstorm or flash flood warnings then") : noneNearby;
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
              { value: "all", label: canada ? (n != null ? t("US and Canada ({n})", { n }) : t("US and Canada")) : n != null ? t("All US ({n})", { n }) : t("All US") },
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
      {mapLacks && (
        <p role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
          {t("Some watches, advisories and other kinds of warnings couldn't be loaded, so the map may be missing them. Trying again automatically.")}
        </p>
      )}
      {/* The line before says the same. */}
      {missing && !mapLacks && !warningsFailed && (squares ? items.length : ranked.length) > 0 && (
        <p role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
          {missing}
        </p>
      )}
      {archive && (squares ? items.length : ranked.length) > 0 && (
        <p role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
          {archive}
        </p>
      )}
      <div className="md:px-2">
        {!pending &&
          (!squares ? (
            <AlertList items={ranked} selectedId={selectedId} onSelect={onFocus} now={now} timeZone={warningZone} emptyTitle={none} />
          ) : (
            (!whole || items.length > 0) && <WarningSquares items={items} reportsFor={reportsFor} selectedId={selectedId} onSelect={onFocus} now={now} timeZone={warningZone} emptyTitle={none} />
          ))}
      </div>
      {whole &&
        (code && every ? (
          <code.AllWarnings data={d} all={every} instead={archive ?? missing} silent={pending} selectedId={selectedId} onFocus={onFocus} />
        ) : (
          <p role="status" className="label px-4 py-3 md:px-6">
            {noCode ? t("The other kinds of warnings couldn't be loaded. Trying again automatically.") : t("Loading the other kinds of warnings")}
          </p>
        ))}
      {!whole && (squares ? items.length : ranked.length) > 0 && (
        <p className="label border-t border-line px-4 py-3 md:px-6">
          {t(
            !squares
              ? "Within {distance} of {place}"
              : all
                ? "Every storm-based NWS warning in effect then. Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers)."
                : "Within {distance} of {place}. Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers).",
            within,
          )}
        </p>
      )}
    </>
  );
});
