"use client";

import { whyNone } from "@/lib/none";
import { memo } from "react";
import { useIn48 } from "@/hooks/use-in48";
import { haversineKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { inTyphoonWaters } from "@/lib/radar/beyond";
import { ErrorNote } from "../ui/misc";
import type { Selection, SelectionKind } from "./radar-selection";
import { StormCellList, StormReportsList } from "./storm-detail";
import { TropicalList } from "./tropical-list";
import type { RadarData } from "./use-radar-data";
import { WebcamList } from "./webcam-detail";

function Section({ title, pending, error, what, children }: { title: string; pending: boolean; error: unknown; what: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="border-b border-line last:border-b-0">
      <h3 className="px-4 pt-3.5 pb-1 text-[0.8125rem] font-semibold text-ink">{t(title, { n: LSR_HOURS })}</h3>
      {error ? (
        <div className="px-4 pb-3">
          <ErrorNote error={error} what={what} />
        </div>
      ) : pending ? (
        <p role="status" className="px-4 pb-3 text-xs text-ink-3">
          {t("Loading")}
        </p>
      ) : (
        children
      )}
    </section>
  );
}

/** Some two days away for most of them (620 miles). */
const NEAR_CYCLONE_KM = 1000;

/** Cameras, tropical cyclones, the radar's storm cells (or only the detected rotations) and every NWS storm report: whichever layers are on. */
export const StormsTab = memo(function StormsTab({ data: d, selection, onFocus }: { data: RadarData; selection: Selection | null; onFocus: (kind: SelectionKind, id: string, lon: number, lat: number) => void }) {
  const { layers, radar, now, timeZone, loc } = d;
  const west = inTyphoonWaters(loc);
  const outside = useIn48(loc) === false;
  const picked = (kind: SelectionKind) => (selection?.kind === kind ? selection.id : null);
  // The storms overhead first: "No active tropical cyclones" at the top read as "no storm". One out near the place leads.
  const near = d.storms.some((s) => haversineKm(s, loc) <= NEAR_CYCLONE_KM);
  const cyclones = layers.showTropical && (
    <Section title="Tropical cyclones" pending={!d.storms.length && (west ? !d.none.typhoons && !d.typhoons.isError : !d.none.tropical)} error={west ? null : whyNone(d.tropical)} what="the NHC storms">
      <TropicalList
        storms={d.storms}
        west={west}
        unread={d.unreadTyphoons}
        guamFailed={d.typhoons.isError && !d.none.typhoons}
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
        <Section title="Live cameras nearby" pending={d.webcams.isPending} error={whyNone(d.webcams)} what="the live cameras">
          <WebcamList cams={d.camList} location={loc} selectedId={picked("cam")} onSelect={(c) => onFocus("cam", c.id, c.lon, c.lat)} />
        </Section>
      )}
      {near && cyclones}
      {(layers.showCells || layers.showTvs) && (
        <Section title={layers.showCells ? "Radar storm cells" : "Radar-detected rotation"} pending={d.cells.isPending} error={whyNone(d.cells)} what="the NEXRAD storm cells">
          <StormCellList known={d.none.cells} cells={d.cellList} rotationsOnly={!layers.showCells} abroad={d.abroad || outside} now={now} timeZone={d.timeZone} location={loc} selectedId={picked("cell")} onSelect={(c) => onFocus("cell", c.id, c.lon, c.lat)} />
        </Section>
      )}
      {!near && cyclones}
      {radar.showStormReports && (
        <Section title="Storm reports, last {n} h" pending={d.lsr.isPending || d.lsr.isPlaceholderData} error={whyNone(d.lsr)} what="the NWS storm reports">
          <StormReportsList known={d.none.lsr} reports={d.lsrList} hours={LSR_HOURS} now={now} timeZone={timeZone} location={loc} selectedId={picked("lsr")} onSelect={(r) => onFocus("lsr", r.id, r.lon, r.lat)} />
        </Section>
      )}
    </div>
  );
});
