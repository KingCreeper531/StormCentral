"use client";

import { memo } from "react";
import { useT } from "@/lib/i18n/use-t";
import type { ArchiveEvent } from "@/lib/radar/archive";
import { MapStyleControls } from "../map/map-style-controls";
import { ArchivePicker } from "./archive-picker";
import { RadarControls } from "./radar-controls";
import type { RadarData } from "./use-radar-data";

/** The radar's layers and the map style: the Layers tab, and Broadcast mode's layers menu. */
export const LayerControls = memo(function LayerControls({ data: d, onAir = false }: { data: RadarData; /** Broadcast mode's map. */ onAir?: boolean }) {
  const t = useT();
  return (
    <>
      <RadarControls settings={d.radar} onChange={d.setRadar} site={d.product.site} available={d.product.available} location={d.loc} archived={d.archived} onAir={onAir} />
      <section className="mt-5 space-y-4 border-t border-line pt-4">
        <h3 className="text-[0.8125rem] font-semibold text-ink">{t("Map style")}</h3>
        <MapStyleControls zoom={d.zoom} onAir={onAir} />
      </section>
    </>
  );
});

/** Everything the map can show, how it looks, and a past date to look back at. */
export function LayersTab({ data: d, onEvent }: { data: RadarData; onEvent: (e: ArchiveEvent) => void }) {
  const t = useT();
  return (
    <div className="p-4 md:px-6">
      {d.archived && d.radar.source === "site" && <p className="mb-4 text-xs text-ink-3">{t("Looking back shows the national mosaic. Professional mode has each radar's own scans.")}</p>}
      <LayerControls data={d} />
      <section className="mt-5 space-y-4 border-t border-line pt-4">
        <h3 className="text-[0.8125rem] font-semibold text-ink">{t("Radar archive")}</h3>
        <ArchivePicker timeZone={d.timeZone} onEvent={onEvent} />
      </section>
    </div>
  );
}
