"use client";

import { memo, useMemo } from "react";
import { useForecast, useIncomingStorms } from "@/hooks/queries";
import { useAirportsHeard } from "@/hooks/use-airports-now";
import { useIn48 } from "@/hooks/use-in48";
import { trueTime } from "@/lib/feeds/true-time";
import { thundery } from "@/lib/only-rain";
import { haversineKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { warnedAt } from "@/lib/storm-course";
import { inTyphoonWaters } from "@/lib/radar/beyond";
import type { Selection, SelectionKind } from "./radar-selection";
import { StormCellList, StormReportsList } from "./storm-detail";
import { TropicalList } from "./tropical-list";
import type { RadarData } from "./use-radar-data";
import { Waits, whyNoAnswer } from "./waits";
import { WebcamList } from "./webcam-detail";

type Asked = React.ComponentProps<typeof Waits>["query"];

function Section({ title, pending, query, error = query.error, what, children }: { title: string; pending: boolean; query: Asked; error?: unknown; what: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="border-b border-line last:border-b-0">
      <h3 className="px-4 pt-3.5 pb-1 text-[0.8125rem] font-semibold text-ink">{t(title, { n: LSR_HOURS })}</h3>
      {/* The same note before, during and after a new try. */}
      {error || pending ? <Waits query={query} what={what} /> : children}
    </section>
  );
}

const CELLS = "the NEXRAD storm cells";
const REPORTS = "the NWS storm reports";
/** Some two days away for most of them (620 miles). */
const NEAR_CYCLONE_KM = 1000;

/** Cameras, tropical cyclones, the radar's storm cells (or only the detected rotations) and every NWS storm report: whichever layers are on. */
export const StormsTab = memo(function StormsTab({ data: d, selection, onFocus }: { data: RadarData; selection: Selection | null; onFocus: (kind: SelectionKind, id: string, lon: number, lat: number) => void }) {
  const { layers, radar, now, timeZone, loc } = d;
  const west = inTyphoonWaters(loc);
  const outside = useIn48(loc) === false;
  // Asked for by the storm tracking on this page, where it hangs on that (hooks/use-opening).
  const told = useIncomingStorms(false);
  const forecast = useForecast().data;
  const airports = useAirportsHeard(loc);
  const tame = !thundery(forecast, airports, loc, now) && now - trueTime(told.dataUpdatedAt) <= 3 * 60_000 ? told.data : undefined;
  const echoes = useMemo(() => tame?.storms.filter((s) => s.echo).flatMap((s) => [s.id, ...(s.also ?? [])]), [tame]);
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  // The storms overhead first: "No active tropical cyclones" at the top read as "no storm". One out near the place leads.
  const near = d.storms.some((s) => haversineKm(s, loc) <= NEAR_CYCLONE_KM);
  const guamFailed = !d.none.typhoons && !!whyNoAnswer(d.typhoons);
  const cyclones = layers.showTropical && (
    <Section title="Tropical cyclones" pending={!d.storms.length && (west ? !d.none.typhoons && !guamFailed : !d.none.tropical)} query={west ? d.typhoons : d.tropical} error={west ? null : d.tropical.error} what="the NHC storms">
      <TropicalList
        storms={d.storms}
        west={west}
        unread={d.unreadTyphoons}
        guamFailed={guamFailed}
        now={now}
        warned={!d.abroad}
        timeZone={timeZone}
        selectedId={picked("storm")}
        onSelect={(id) => {
          const storm = d.storms.find((x) => x.id === id);
          if (storm) onFocus("storm", id, storm.lon, storm.lat);
        }}
      />
    </Section>
  );
  return (
    <div className="md:px-2">
      {layers.showCams && (
        <Section title="Live cameras nearby" pending={d.webcams.isPending} query={d.webcams} what="the live cameras">
          <WebcamList cams={d.camList} location={loc} selectedId={picked("cam")} onSelect={(c) => onFocus("cam", c.id, c.lon, c.lat)} />
        </Section>
      )}
      {near && cyclones}
      {(layers.showCells || layers.showTvs) && (
        <Section title={layers.showCells ? "Radar storm cells" : "Radar-detected rotation"} pending={d.cells.isPending} query={d.cells} what={CELLS}>
          <StormCellList warned={warnedAt(d.alerts.ranked, !(d.alerts.warningsFailed || d.alerts.warningsLoading))} waits={!d.none.cells && <Waits query={d.cells} what={CELLS} />} cells={d.cellList} known={d.allCells} warnings={d.alerts.holding} rotationsOnly={!layers.showCells} rain={!!tame?.overRain} echoes={echoes} abroad={d.abroad || outside} now={now} timeZone={d.timeZone} location={loc} selectedId={picked("cell")} onSelect={(c) => onFocus("cell", c.id, c.lon, c.lat)} />
        </Section>
      )}
      {!near && cyclones}
      {radar.showStormReports && (
        <Section title="Storm reports, last {n} h" pending={d.lsr.isPending || d.lsr.isPlaceholderData} query={d.lsr} what={REPORTS}>
          <StormReportsList waits={!d.none.lsr && <Waits query={d.lsr} what={REPORTS} />} reports={d.lsrList} hours={LSR_HOURS} now={now} timeZone={timeZone} location={loc} selectedId={picked("lsr")} onSelect={(r) => onFocus("lsr", r.id, r.lon, r.lat)} />
        </Section>
      )}
    </div>
  );
});
