"use client";

import { endsAt } from "@/lib/alerting/told";
import { memo } from "react";
import { useFormat } from "@/hooks/use-format";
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

/** The warnings near the place, or every one in the country, as squares or as a list. */
export const WarningsTab = memo(function WarningsTab({ data: d, selectedId, onFocus }: { data: RadarData; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const fmt = useFormat();
  const { radar, setRadar, now, warningZone, archived } = d;
  const { national, warnings: outlined, noOutline, lacking, nationalFailed, warningsFailed, warningsLoading, warningsOld, hazardsFailed, partial, error, ranked, reportsFor, allAsked, canada } = d.alerts;
  const warnings = [...outlined, ...noOutline, ...(canada?.storms ?? [])];
  const squares = radar.warningsView === "squares";
  const all = radar.warningsScope === "all";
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
  const noneNearby = archive ?? missing ?? (partial ? t("Watches and county-wide alerts couldn't be loaded.") : example ? t("No storm warnings within {distance} of {place}", within) : allAsked ? t("No storm warnings within {distance}", within) : t("No US storm warnings within {distance}", within));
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
              { value: "all", label: canada ? (national.data ? t("US and Canada ({n})", { n: warnings.length }) : t("US and Canada")) : national.data ? t("All US ({n})", { n: warnings.length }) : t("All US") },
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
      {hazardsFailed && !warningsFailed && (
        <p role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
          {t("Some watches, advisories or other countries' warnings couldn't be loaded, so the map may be missing them. Trying again automatically.")}
        </p>
      )}
      {/* The line before says the same. */}
      {missing && !hazardsFailed && !warningsFailed && (squares ? items.length : ranked.length) > 0 && (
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
          (squares ? (
            <WarningSquares
              items={items}
              reportsFor={reportsFor}
              selectedId={selectedId}
              onSelect={onFocus}
              now={now}
              timeZone={warningZone}
              emptyTitle={archived ? t("No warnings in effect then") : all ? (archive ?? missing ?? t(canada?.known ? "No storm warnings in the US or Canada" : "No storm warnings in the US")) : noneNearby}
            />
          ) : (
            <AlertList items={ranked} selectedId={selectedId} onSelect={onFocus} now={now} timeZone={warningZone} emptyTitle={archived ? t("No warnings in effect then") : noneNearby} />
          ))}
      </div>
      {(squares ? items.length : ranked.length) > 0 && (
        <p className="label border-t border-line px-4 py-3 md:px-6">
          {t(
            !squares
              ? "Within {distance} of {place}"
              : all && canada
                ? "Every active storm warning of the NWS and Environment Canada. Reports are NWS local storm reports from the last {n} hours, from the US side only."
              : all
                ? "Every active NWS warning. Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers)."
                : "Within {distance} of {place}. Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers).",
            within,
          )}
        </p>
      )}
    </>
  );
});
