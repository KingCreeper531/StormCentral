"use client";

import { CircleAlert } from "lucide-react";
import { Fragment, memo } from "react";
import { useIntlTimes } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { areaAt, lower48InView, MOSAIC_AREAS } from "@/lib/radar/areas";
import { INTL_RADARS, intlMinutes, intlRadarsInView, isIntlRadarId } from "@/lib/radar/intl";
import { satelliteLabel } from "@/lib/radar/satellite";
import { cn } from "@/lib/utils";
import { untilIn } from "@/lib/weather/view";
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

/** Where the map has no radar, or not all of it: an empty map mustn't pass for dry weather. */
function CoverageNote({ data: d }: { data: RadarData }) {
  const t = useT();
  const { loop } = useLoop();
  const { loc, bbox, placeName } = d;
  const at = [loc.lon, loc.lat, loc.lon, loc.lat] as const;
  const inView = !!bbox && loc.lon >= bbox.west && loc.lon <= bbox.east && loc.lat >= bbox.south && loc.lat <= bbox.north;
  const blind = loop.area && inView && areaAt(loc) === null && !(d.layers.intlRadar && intlRadarsInView(at).length > 0);
  const list = (names: string[]) => new Intl.ListFormat(t.locale).format(names.map((n) => t(n)));
  const names = (ids: readonly (keyof typeof MOSAIC_AREAS)[]) => list(ids.map((id) => MOSAIC_AREAS[id].name));
  // Only other countries' radar here, and none of it is in.
  const abroad = loop.foreign && bbox ? intlRadarsInView([bbox.west, bbox.south, bbox.east, bbox.north]) : [];
  const lists = useIntlTimes(abroad.map((r) => r.id), intlMinutes(loop.drawn.frames.map((f) => (f.forecast ? Number.NaN : f.time))));
  const abroadFailed = abroad.length > 0 && lists.every((q) => q.isError || (q.isSuccess && !q.data.times.length));
  const ahead = loop.frames[loop.index];
  // The model ends near the border; our estimate goes as far as NOAA's radar.
  const inCanada = !ahead?.nowcast && loop.area === "conus" && inView && !lower48InView(at);
  // Our estimate has all but those it couldn't work out; the model has the lower 48 only.
  const left = ahead?.nowcast ? loop.without : ahead?.forecast ? [...loop.beside.map((b) => b.id), ...(inCanada ? ["eccc"] : [])] : [];
  const others = left.flatMap((id) => (id in MOSAIC_AREAS ? [MOSAIC_AREAS[id as keyof typeof MOSAIC_AREAS].name] : isIntlRadarId(id) ? [INTL_RADARS[id].country] : []));
  const text =
    loop.unavailable === "nowhere"
      ? t("No radar sees this part of the map.")
      : loop.unavailable === "no-archive"
        ? t("The radar archive has the lower 48 states only.")
        : blind
          ? t("No radar sees {place}.", { place: placeName })
          : abroadFailed
            ? t("The radar for {places} couldn't be loaded.", { places: list(abroad.map((r) => r.country)) })
          : loop.missing.length
            ? t("The radar for {places} couldn't be loaded.", { places: names(loop.missing) })
            : others.length
              ? t("The forecast on the map leaves out {places}.", { places: list(others) })
              : ahead?.forecast && !ahead.nowcast && loop.pastNoaa
                ? t("Past the edge of NOAA's radar the map has no forecast.")
                : null;
  return (
    text && (
      <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-xs text-ink-2">
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
        <span>{text}</span>
      </p>
    )
  );
}

/** With the automatic outlook on and no area on the map: whether it has none or can't be had are two different things. */
function AutoOutlookNote({ data: d, led }: { data: RadarData; led: boolean }) {
  const t = useT();
  const { status, areas } = d.autoOutlook;
  // Never over a warning: then only Layers says it, under the switch.
  if (led || d.alerts.ranked.length > 0 || areas.length || (status !== "ready" && status !== "unavailable")) return null;
  return (
    <p role="status" className="overlay px-3 py-2 text-sm text-ink">
      {t(status === "ready" ? "Automatic storm outlook: no area drawn right now. Severe storms can still happen." : "Automatic storm outlook: not available right now.")}
    </p>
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
      <CoverageNote data={d} />
      {loop.offline && loop.liveCount > 0 && (
        <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-xs text-ink-2">
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          <span>{t("No connection, last radar from {time}. Elsewhere the map may stay empty.", { time: untilIn(timeZone, loop.frames[loop.liveCount - 1]!.time, d.now, t) }).replace("..", ".")}</span>
        </p>
      )}
      {loop.unavailable === "offline" || loop.unavailable === "failed" ? (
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
export const MapNotes = memo(function MapNotes({ data: d, legends, led, onPickDate, className }: { data: RadarData; /** An official warning leads the page. */ led: boolean; /** The outlook's and snow's legends here (phones have them in the Key). */ legends: boolean; onPickDate: () => void; className?: string }) {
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
      <AutoOutlookNote data={d} led={led} />
      {layers.showWaves && <WaveLegend grid={waves.data} hour={d.waveHour} onHour={d.setWaveHour} pending={waves.isLoading} error={waves.error} timeZone={timeZone} />}
      {layers.modelField !== "off" && <ModelFieldBar field={layers.modelField} model={model} timeZone={timeZone} />}
      <ArchiveStrip timeZone={timeZone} onPick={onPickDate} className="w-full max-w-sm" />
    </div>
  );
});
