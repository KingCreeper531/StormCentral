"use client";

import { AttributionControl, type Map as MlMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { useT } from "@/lib/i18n/use-t";
import { calmSigns } from "@/lib/radar/calm";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { FAMILIES, familiesAvailable, legendGradient } from "@/lib/radar/products";
import { legendOf } from "@/lib/radar/safe-colors";
import { TVS_KEY } from "@/lib/tvs-marks";
import { TVS_KEY_SMALL } from "@/lib/tvs-words";
import { cn } from "@/lib/utils";
import { useOwnMap } from "@/store/own-map-store";
import { useStorm3d } from "@/store/storm-3d-store";
import { LayerPart } from "../map/layers/layer-part";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { EstimateArrowIcon, TvsIcon } from "../map/layers/mark-icons";
import { TvsSign } from "../map/layers/tvs-sign";
import { ReportMarkIcon } from "../map/layers/report-mark-icon";
import { SignsInKey } from "../map/layers/signs";
import { mapAlive } from "../map/map-context";
import { IconButton } from "../ui/button";
import { PanelBoundary } from "../ui/panel-boundary";
import { ProductSwitch, ScaleWords, useCaption, useLegendColors } from "./legend-card";
import { Sign } from "./key-sign";
import { useLoop } from "./loop-context";
import { MarksInKey } from "./marks-in-key";
import { ColorHint } from "./on-demand";
import { ownMapCaption } from "./own-map-line";
import { OwnMapNote } from "./own-map-parts";
import { PlaceCreditsButton } from "./place-credits";
import { sentenceCase } from "./radar-legend";
import type { RadarData } from "./use-radar-data";

/** The map's credits in full, from the map itself, so they always name what is on it. */
function Credits({ map }: { map: MlMap | null }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!map || !host.current) return;
    const control = new AttributionControl({ compact: false });
    const credits = control.onAdd(map);
    host.current.append(credits);
    return () => {
      // The map may be gone already (a theme switch builds a new one): then its line still has to go.
      if (mapAlive(map)) control.onRemove();
      credits.remove();
    };
  }, [map]);
  return (
    <div
      ref={host}
      className="text-xs leading-[1.125rem] text-ink-2 [&_.maplibregl-ctrl-attrib]:bg-transparent! [&_.maplibregl-ctrl-attrib]:p-0! [&_.maplibregl-ctrl-attrib-inner]:text-ink-2! [&_a]:text-ink! [&_a]:underline"
    />
  );
}

const livingKey = () => import("../map/layers/living-layer").then((m) => m.LivingKey);
const worldKey = () => import("../map/layers/world-key").then((m) => m.WorldKey);

/** The scale's numbers and unit, how fresh the radar is, what the marks mean, and the map's credits. */
export function KeyPanel({ data, map, onClose, phone = false, calm = false, extra, className, style }: { data: RadarData; map: MlMap | null; onClose: () => void; phone?: boolean; /** The map shows only what a red warning leaves on it. */ calm?: boolean; /** The outlook's and the snow map's legends, on phones. */ extra?: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  const t = useT();
  const { loop } = useLoop();
  const { product, now } = data;
  const box = useRef<HTMLElement>(null);
  usePanelFocus(box, "key");
  const def = FAMILIES[product.family];
  const stops = legendOf(product.family, useLegendColors());
  const newest = loop.liveCount > 0 ? loop.frames[loop.liveCount - 1]?.time : undefined;
  const age = newest ? Math.max(0, Math.round((now - newest) / 60_000)) : null;
  const scan = useCaption(product, now, data.timeZone);
  // The key names our own map too when that's the one on the screen, and not one storm in 3D.
  const ours = ownMapCaption(useOwnMap(), now, t);
  const caption = (!useStorm3d((s) => s.says) && ours) || scan;
  const from = loop.foreign ? caption : loop.sourceLabel ? `NOAA ${loop.sourceLabel}` : product.site ? `${product.site.icao} ${product.productCode}` : loop.product;
  return (
    <section ref={box} tabIndex={-1} {...MAP_OVERLAY} data-chrome aria-label={t("Key and credits")} className={cn("on-frame map-card pointer-events-auto flex min-h-0 flex-col overflow-hidden outline-none", className)} style={style}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line py-1 pr-1.5 pl-3.5">
        <h3 className="text-sm font-semibold text-ink">{t("Key and credits")}</h3>
        <IconButton size="sm" label={t("Close")} onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-3.5 pt-3 pb-3.5 text-[0.8125rem] leading-[1.125rem] text-ink-2">
        {phone && (
          <div className="rounded-[9px] border border-line">
            <ProductSwitch product={product} archived={data.archived} onChange={data.setRadar} className="border-b-0" />
          </div>
        )}
        <div>
          <p className="flex items-baseline justify-between gap-3 font-semibold text-ink">
            {sentenceCase(t(def.label))}
            {product.family !== "hc" && !loop.ownColors && <span className="font-normal text-ink-2">{def.unit}</span>}
          </p>
          {product.family === "hc" || loop.ownColors ? (
            <ScaleWords family={product.family} className="mt-2" />
          ) : (
            <>
              <div aria-hidden className="mt-2 h-2.5 rounded-[2px]" style={{ background: legendGradient(stops) }} />
              <div className="mt-1 flex justify-between tabular">
                {[0, 0.25, 0.5, 0.75, 1].map((p) => {
                  const min = stops[0]!.value;
                  const max = stops.at(-1)!.value;
                  return <span key={p}>{Math.round((min + p * (max - min)) * (max <= 2 ? 100 : 1)) / (max <= 2 ? 100 : 1)}</span>;
                })}
              </div>
            </>
          )}
          {phone && <ColorHint data={data} inKey />}
          <p className="mt-2 text-ink">{caption}</p>
          <p className="mt-0.5 tabular">
            {data.archived || age == null || loop.foreign ? from : age < 1 ? t("{source}, updated now", { source: from }) : t("{source}, updated {n} min ago", { source: from, n: age })}
          </p>
          {data.radar.ownMap && !OWN_MAP_HIDDEN && !product.isSite && !data.archived && (
            <p className="mt-0.5">
              <OwnMapNote />
            </p>
          )}
          {!data.archived && !familiesAvailable(product.available).includes("cc") && <p className="mt-0.5">{t("Correlation (debris) and differential (drop shape) are in Professional mode. Turn it on in Settings, General.")}</p>}
          {!product.isSite && !product.farOff && !data.archived && <p className="mt-0.5">{t("Velocity shows one radar alone: {site}, {place}.", { site: product.productSite.icao, place: product.productSite.place })}</p>}
        </div>
        <ul className="space-y-2 border-t border-line pt-3">
          <Sign mark={<span className="h-3 w-6 rounded-[2px] border-2 border-ink" />}>{t("Solid outline: an official warning")}</Sign>
          <Sign mark={<span className="h-3 w-6 rounded-[2px] border-4 border-double border-ink" />}>{t("Double outline: a tornado warning")}</Sign>
          <Sign mark={<span className="h-3 w-6 rounded-[2px] border-2 border-ink ring-3 ring-ink/35" />}>{t("Outline in a broad band: an order from the authorities, such as to leave or to stay inside")}</Sign>
          <Sign mark={<EstimateArrowIcon size={26} />}>{t("Dashed: our estimate. Follow official warnings")}</Sign>
          {data.layers.showTvs && (
            <>
              <Sign mark={<TvsIcon kind="TVS" size={20} />}>{t(TVS_KEY.TVS)}</Sign>
              <Sign mark={<TvsSign kind="TVS" pale size={20} />}>{t(TVS_KEY_SMALL)}</Sign>
              <Sign mark={<TvsIcon kind="ETVS" size={20} />}>{t(TVS_KEY.ETVS)}</Sign>
            </>
          )}
          {data.layers.showStormReports && <Sign mark={<ReportMarkIcon report="hail" size={20} />}>{t("Square: a National Weather Service report")}</Sign>}
          <MarksInKey map={map} reports={data.lsrList} cells={data.cellList} />
          {data.layers.showReports && <Sign mark={<ReportMarkIcon post="hail" size={20} />}>{t("Disc: a spotter's post")}</Sign>}
        </ul>
        <SignsInKey kinds={calm ? calmSigns(data.layers.placeSigns) : data.layers.placeSigns} />
        <LayerPart load={livingKey} on={data.living} props={{}} />
        <PanelBoundary name="world-key">
          <LayerPart load={worldKey} on={data.radar.worldAlerts && !data.archived} props={{ bbox: data.bbox ?? null }} />
        </PanelBoundary>
        {extra}
        <div className="border-t border-line pt-3">
          <h4 className="mb-1 font-semibold text-ink">{t("Map credits")}</h4>
          <Credits map={map} />
          <PlaceCreditsButton className="mt-2 text-xs text-ink" />
        </div>
      </div>
    </section>
  );
}
