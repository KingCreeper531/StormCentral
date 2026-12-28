"use client";

import { memo } from "react";
import { placeOf } from "@/lib/auto-outlook/words";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive-events";
import { issuedIn } from "@/lib/weather/view";
import { untilThere } from "@/lib/until-there";
import { later } from "../ui/later";
import { Toggle } from "../ui/toggle";
import { useStormPathStore } from "@/store/storm-path-store";
import { PanelBoundary } from "../ui/panel-boundary";
import { MapStyleControls } from "../map/map-style-controls";
import { ArchivePicker } from "./archive-picker";
import { NextHour } from "./next-hour-parts";
import { RadarControls } from "./radar-controls";
import type { SelectionKind } from "./radar-selection";
import type { RadarData } from "./use-radar-data";

// Its code and files come with the switch.
const PastInView = later(untilThere(() => import("./past-in-view").then((m) => m.PastInView)));

type Focus = (kind: SelectionKind, id: string, lon: number, lat: number) => void;

/** The automatic outlook's areas by name, each a way to its text. */
function AutoAreas({ data: d, onFocus }: { data: RadarData; onFocus: Focus }) {
  const t = useT();
  const { status, outlook, areas } = d.autoOutlook;
  if (status === "off") return null;
  // It comes a moment after the switch. Told then, in a region that was there before it.
  const told = status === "loading" ? "" : status !== "ready" ? t("Not available right now.") : areas.length ? t.plural(areas.length, "{n} area drawn", "{n} areas drawn") : t("No area drawn right now. Severe storms can still happen.");
  const said = (
    <p role="status" className={told && !areas.length ? "mt-1.5 text-sm leading-6 text-ink" : "sr-only"}>
      {told}
    </p>
  );
  if (!areas.length) return said;
  return (
    <>
    {said}
    <p className="label mt-1.5">{t("Updated {time}", { time: issuedIn(d.timeZone, outlook!.made, d.now, t) })}</p>
    <ul className="mt-1 space-y-1">
      {areas.map((a) => {
        const middle = (i: 0 | 1) => a.ring.reduce((sum, p) => sum + p[i], 0) / a.ring.length;
        const place = placeOf(a, t);
        return (
          <li key={a.id}>
            <button type="button" onClick={() => onFocus("auto-outlook", a.id, middle(0), middle(1))} className="text-left text-[0.8125rem] leading-5 text-accent hover:underline pointer-coarse:min-h-11">
              {place.charAt(0).toUpperCase() + place.slice(1)}
            </button>
          </li>
        );
      })}
    </ul>
    </>
  );
}

/** The radar's layers and the map style: the Layers tab, and Broadcast mode's layers menu. */
export const LayerControls = memo(function LayerControls({ data: d, onAir = false, onFocus }: { data: RadarData; /** Broadcast mode's map. */ onAir?: boolean; onFocus?: Focus }) {
  const t = useT();
  return (
    <>
      <RadarControls settings={d.radar} onChange={d.setRadar} site={d.product.site} available={d.product.available} location={d.loc} archived={d.archived} onAir={onAir} nextHour={<PanelBoundary name="next-hour-part"><NextHour as="part" data={d} /></PanelBoundary>} autoAreas={onFocus && <PanelBoundary name="auto-outlook-list"><AutoAreas data={d} onFocus={onFocus} /></PanelBoundary>} />
      <section className="mt-5 space-y-4 border-t border-line pt-4">
        <h3 className="text-[0.8125rem] font-semibold text-ink">{t("Map style")}</h3>
        <MapStyleControls zoom={d.zoom} onAir={onAir} />
      </section>
    </>
  );
});

/** Everything the map can show, how it looks, and a past date to look back at. */
export function LayersTab({ data: d, onEvent, onFocus }: { data: RadarData; onEvent: (e: ArchiveEvent) => void; onFocus: Focus }) {
  const t = useT();
  const past = useStormPathStore((s) => s.past);
  return (
    <div className="p-4 md:px-6">
      {d.archived && d.radar.source === "site" && <p className="mb-4 text-xs text-ink-3">{t("Looking back shows the national mosaic. Professional mode has each radar's own scans.")}</p>}
      <LayerControls data={d} onFocus={onFocus} />
      <section className="mt-5 space-y-4 border-t border-line pt-4">
        <h3 className="text-[0.8125rem] font-semibold text-ink">{t("Radar archive")}</h3>
        <ArchivePicker timeZone={d.timeZone} onEvent={onEvent} />
        <div>
          <Toggle label={t("Past tornadoes")} checked={past} onChange={useStormPathStore.getState().setPast} />
          <p className="label">{t("Where tornadoes went since 2008, as thin brown lines close in. Not today's. Dashed: only the start and end are known.")}</p>
          {past && <PanelBoundary name="past-in-view"><PastInView data={d} /></PanelBoundary>}
        </div>
      </section>
    </div>
  );
}
