"use client";

import { CircleAlert } from "lucide-react";
import { Fragment, memo } from "react";
import { useT } from "@/lib/i18n/use-t";
import { satelliteLabel } from "@/lib/radar/satellite";
import { cn } from "@/lib/utils";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { Button } from "../ui/button";
import { ArchiveStrip } from "./archive-picker";
import { useLoop } from "./loop-context";
import { FloodKey } from "./flood-key";
import { GroundNote } from "./ground-note";
import { ModelFieldBar } from "./model-field-bar";
import { OutlookLegend } from "./outlook-legend";
import { ScanNote } from "./scan-note";
import { SnowLegend } from "./snow-legend";
import type { RadarData } from "./use-radar-data";
import { WaveLegend } from "./wave-legend";

/** A translated template with React nodes in its `{placeholders}` (styled text inside a sentence). */
function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((s, i) => (i % 2 ? <Fragment key={i}>{parts[s] ?? `{${s}}`}</Fragment> : s));
}

/** The outlook's and the snow map's own legends, while those layers are on. */
export function LayerLegends({ data: d }: { data: RadarData }) {
  const { layers, radar, archived, outlook } = d;
  return (
    <>
      {layers.showOutlook && (outlook.data?.features.length ?? 0) > 0 && <OutlookLegend kind={radar.outlookKind} features={outlook.data?.features ?? []} />}
      {!archived && radar.snow !== "off" && <SnowLegend map={radar.snow} threshold={radar.snowThreshold} />}
    </>
  );
}

/** What the loop can't show, and which satellite picture is on. These follow the loop. */
function LoopNotes({ data: d }: { data: RadarData }) {
  const t = useT();
  const { loop, satImage } = useLoop();
  const { product, layers, timeZone, setRadar } = d;
  const { site, isSite, productCode } = product;
  const sat = layers.satellite !== "off" && satImage ? satelliteLabel(satImage.band, satImage.slotMs, timeZone, satImage.sat, t) : null;
  return (
    <>
      {sat && <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular">{sat}</p>}
      {loop.unavailable ? (
        <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-xs text-ink-2">
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          <span>{loop.unavailable === "offline" ? t("No connection: the radar pictures can't be loaded.") : t("The radar pictures couldn't be loaded. Trying again automatically.")}</span>
        </p>
      ) : loop.error ? (
        <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-xs text-ink-2">
          <CircleAlert className="mt-px size-3.5 shrink-0 text-nogo" aria-hidden />
          <span>
            {rich(t("Radar index unavailable for {product}. Try another product or site."), {
              product: (
                <span className="font-mono">
                  {site?.icao ?? t("mosaic")} {productCode}
                </span>
              ),
            })}
          </span>
        </p>
      ) : isSite && site && !loop.isLoading && loop.frames.length === 0 ? (
        <p role="status" className="overlay flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-xs text-ink-2">
          <span className="flex min-w-0 items-start gap-2">
            <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
            <span>{rich(t("No recent scans from {site}. The radar may be down for maintenance."), { site: <span className="font-mono">{site.icao}</span> })}</span>
          </span>
          <Button size="sm" onClick={() => setRadar({ source: "mosaic", family: "reflectivity" })}>
            {t("Show national mosaic")}
          </Button>
        </p>
      ) : null}
    </>
  );
}

/**
 * What belongs to layers that are on, stacked at the foot of the map: legends, the wave and model forecasts' own hour
 * sliders, the archive's date with its steps, and what couldn't be shown.
 */
export const MapNotes = memo(function MapNotes({ data: d, legends, onPickDate, className }: { data: RadarData; /** The outlook's and snow's legends here (phones have them in the Key). */ legends: boolean; onPickDate: () => void; className?: string }) {
  const { layers, timeZone, waves, model } = d;
  return (
    <div
      {...MAP_OVERLAY}
      data-chrome
      className={cn("on-frame map-cards pointer-events-none flex min-w-0 flex-col items-start gap-2 empty:hidden [&>*]:pointer-events-auto [&>*]:max-w-full [&>.overlay]:rounded-[9px]", className)}
    >
      {legends && <LayerLegends data={d} />}
      {legends ? (
        <>
          <FloodKey data={d} />
          <GroundNote data={d} />
          <ScanNote data={d} />
        </>
      ) : (
        // A phone's map is small: one box, a line each, and with large text the flood zones' words stay on top.
        <div className="overlay max-h-[24svh] overflow-y-auto px-2 py-1 text-[0.6875rem] leading-[1.35] text-ink-2 tabular empty:hidden">
          <FloodKey data={d} variant="line" />
          <ScanNote data={d} brief />
          <GroundNote data={d} brief />
        </div>
      )}
      <LoopNotes data={d} />
      {layers.showWaves && <WaveLegend grid={waves.data} hour={d.waveHour} onHour={d.setWaveHour} pending={waves.isLoading} error={waves.error} timeZone={timeZone} />}
      {layers.modelField !== "off" && <ModelFieldBar field={layers.modelField} model={model} timeZone={timeZone} />}
      <ArchiveStrip timeZone={timeZone} onPick={onPickDate} className="w-full max-w-sm" />
    </div>
  );
});
