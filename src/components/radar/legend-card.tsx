"use client";

import type { PlaceZone } from "@/lib/clock";
import type { Map as MlMap } from "maplibre-gl";
import { Info, X } from "lucide-react";
import { memo, useEffect, useRef } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useSafeColors } from "@/hooks/use-safe-colors";
import type { Translator } from "@/lib/i18n/core";
import { usePanelFocus } from "@/hooks/use-panel-focus";
import { useT } from "@/lib/i18n/use-t";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { FAMILIES, familiesAvailable, legendGradient, type ProductFamily } from "@/lib/radar/products";
import { scaleOf } from "@/lib/radar/picture-colors";
import { legendOf, type LegendColors } from "@/lib/radar/safe-colors";
import { TVS_KEY } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import { isStriped } from "@/lib/radar/frames";
import { useOwnMap } from "@/store/own-map-store";
import { EstimateArrowIcon, TvsIcon } from "../map/layers/mark-icons";
import { ReportMarkIcon } from "../map/layers/report-mark-icon";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { mapAlive } from "../map/map-context";
import { IconButton } from "../ui/button";
import { onRovingKey } from "../ui/roving";
import { calmSigns } from "@/lib/radar/calm";
import { SignsInKey } from "../map/layers/signs";
import { LayerPart } from "../map/layers/layer-part";
import { PlaceCreditsButton } from "./place-credits";
import { useLoop } from "./loop-context";
import { ColorHint } from "./on-demand";
import { ownMapCaption } from "./own-map";
import { OwnMapNote } from "./own-map-parts";
import { HC_CLASSES, sentenceCase } from "./radar-legend";
import { agoLabel } from "./time-bar";
import type { RadarData } from "./use-radar-data";

/**
 * What the colours mean, in words, from the stop each word starts at: for rain 35, 50 and 65 dBZ, as in the sentence under the map (STEPS in lib/radar/reading.ts). (Hydrometeor classes have names of their own.)
 * "Light" alone is the light theme's name to the translations: they go by "Light rain".
 */
const WORDS: Record<Exclude<ProductFamily, "hc">, readonly (readonly [number, string, string?])[]> = {
  reflectivity: [[0, "Light", "Light rain"], [6, "Moderate"], [9, "Heavy"], [12, "Hail likely"]],
  velocity: [[0, "Toward the radar"], [6, "Away from it"]],
  srv: [[0, "Toward the radar"], [4, "Away from it"]],
  cc: [[0, "Debris, clutter"], [2, "Mixed, hail"], [4, "Rain, snow"]],
  zdr: [[0, "Round"], [3, "Flat"], [6, "Very flat"]],
};

/** The colours of the picture on screen: only the archive's oldest years have the bright ones. */
function useLegendColors(): LegendColors {
  const { loop } = useLoop();
  const safe = useSafeColors();
  return safe ? "safe" : scaleOf(loop.frames[loop.index]?.tileUrl ?? "") === "classic" ? "classic" : "noaa";
}

/** Germany's, Finland's, the Netherlands' and Japan's pictures: a wrong scale would be worse than none. */
const OWN_COLORS = "This radar has the other country's own colors. Our scale doesn't fit them.";

/** The scale in words, for the picture on screen. */
export function ScaleWords({ family, className }: { family: ProductFamily; className?: string }) {
  const t = useT();
  const { loop } = useLoop();
  const colors = useLegendColors();
  if (loop.ownColors) return <p className={cn("text-[0.8125rem] leading-[1.125rem] text-ink", className)}>{t(OWN_COLORS)}</p>;
  return <Scale family={family} colors={colors} className={className} />;
}

/** The product's colours in equal steps, with what they mean under them. */
const Scale = memo(function Scale({ family, colors, className }: { family: ProductFamily; colors: LegendColors; className?: string }) {
  const t = useT();
  const stops = legendOf(family, colors);
  // These pictures have a colour of their own for every half dBZ, so each step goes over into the next; the others come in steps.
  const runs = family === "reflectivity" && colors !== "classic";
  const name = sentenceCase(t(FAMILIES[family].label));
  if (family === "hc") {
    return (
      <ul aria-label={name} className={cn("flex flex-wrap gap-x-2.5 gap-y-1 text-[0.8125rem] leading-[1.0625rem] font-medium text-ink", className)}>
        {stops.map((s, i) => (
          <li key={s.value} className="flex items-center gap-1.5" title={t(HC_CLASSES[i]!.name)}>
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: s.color }} aria-hidden />
            <span aria-hidden>{HC_CLASSES[i]!.code}</span>
            <span className="sr-only">{t(HC_CLASSES[i]!.name)}</span>
          </li>
        ))}
      </ul>
    );
  }
  const words = WORDS[family];
  return (
    <div className={cn("@container", className)}>
      <span className="sr-only">{name}</span>
      <div aria-hidden className="flex h-[var(--scale-h,10px)]">
        {stops.map((s, i) => (
          <span key={s.value} className={cn("flex-1", i > 0 && words.some(([at]) => at === i) && "border-l-2 border-[var(--color-canvas)]")} style={{ background: runs && stops[i + 1] ? `linear-gradient(90deg,${s.color},${stops[i + 1]!.color})` : s.color }} />
        ))}
      </div>
      {/* Each word starts under its first colour, or a little on where the word before needs the room; enlarged text goes on to a second line. */}
      <div className="mt-[3px] flex flex-wrap text-[min(0.8125rem,18px,4.25cqi)] leading-[1.25] font-[550] text-ink">
        {words.map(([at, w, translated], i) => (
          <span key={at} className={cn("basis-0 whitespace-nowrap", at > 0 && "pl-px", i < words.length - 1 && "pr-1")} style={{ flexGrow: (words[i + 1]?.[0] ?? stops.length) - at }}>
            {t.lang === "en" ? w : t(translated ?? w)}
          </span>
        ))}
      </div>
    </div>
  );
});

const SWITCH: readonly { family: ProductFamily; name: string; what: string }[] = [
  { family: "reflectivity", name: "Reflectivity", what: "Rain and hail" },
  { family: "velocity", name: "Velocity", what: "Wind" },
  { family: "cc", name: "Correlation", what: "Debris" },
  { family: "zdr", name: "Differential", what: "Drop shape" },
];

/**
 * The four products people use most. Choosing one does what choosing it in Layers does: the national mosaic only has
 * reflectivity, so the other three switch to one radar alone (the one picked before, else the nearest), and say which
 * under their name. One that can't be chosen says why there instead.
 */
export const ProductSwitch = memo(function ProductSwitch({ product, archived, onChange, className }: { product: RadarData["product"]; archived: boolean; onChange: RadarData["setRadar"]; className?: string }) {
  const t = useT();
  const { family, isSite, productSite, farOff, unseen, available } = product;
  const has = familiesAvailable(available);
  const items = family === "hc" ? [...SWITCH, { family: "hc" as const, name: "Type", what: "What it is" }] : SWITCH;
  return (
    <div role="radiogroup" aria-label={t("Radar product")} onKeyDown={(e) => onRovingKey(e, "radio")} className={cn("@container flex flex-wrap border-b border-line in-data-[corners=pill]:p-1", className)}>
      {items.map((x) => {
        // Storm-relative velocity is chosen in Layers; it's the same reading, so it shows here too.
        const srv = x.family === "velocity" && family === "srv";
        const on = x.family === family || srv;
        const moves = !isSite && x.family !== "reflectivity";
        const can = x.family === "reflectivity" || (!archived && !(farOff && x.family === "velocity") && has.includes(x.family));
        const site = t("{site} radar alone", { site: productSite.icao });
        // This page's radar pictures come ready-made, in reflectivity and velocity; Professional mode opens the radars' own files.
        const why = can ? null : archived ? t("Not in the archive") : x.family === "velocity" && farOff ? t(unseen ? "No radar here" : "Not here") : x.family === "velocity" ? t("Not from {site}", { site: productSite.icao }) : t("In Pro mode");
        return (
          <button
            key={x.family}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={!can}
            title={moves && can ? site : why && !archived && x.family !== "velocity" ? t("Professional mode has this product. Turn it on in Settings, General.") : undefined}
            onClick={() => onChange(isSite || x.family === "reflectivity" ? { family: x.family } : { source: "site", family: x.family })}
            className={cn(
              "min-h-[50px] min-w-0 grow basis-auto px-1.5 py-1.5 @max-[359px]:px-0.5 @max-[359px]:text-[min(0.78125rem,15px)] text-center text-[min(0.875rem,17px)] leading-[1.286] font-semibold whitespace-nowrap text-ink transition-colors first:rounded-tl-[8px] last:rounded-tr-[8px] hover:bg-surface-3/60 disabled:opacity-45 disabled:hover:bg-transparent",
              on && "bg-(--map-card-on) font-[650] hover:bg-(--map-card-on) forced-colors:underline",
            )}
          >
            <span className="block truncate">{t(x.name)}</span>
            <small className={cn("block truncate text-[min(0.78125rem,15px)] leading-4 font-normal", on ? "text-ink" : "text-ink-2")}>
              {srv ? t("Storm-relative") : (why ?? t(x.what))}
              {moves && can && <span className="hidden @min-[400px]:inline">, {productSite.icao}</span>}
              {moves && can && <span className="sr-only @min-[400px]:hidden">, {site}</span>}
            </small>
          </button>
        );
      })}
    </div>
  );
});

/** The radar a frame came from, by its real name. */
export function radarSource(product: RadarData["product"], loop: Pick<RadarLoop, "sourceLabel" | "usingFallback" | "foreign" | "canada">, t: Translator): string {
  if (product.site) return `${product.site.icao}, ${product.site.place}`;
  if (loop.foreign) return t("Other countries' radar");
  if (loop.sourceLabel && loop.canada) return t("NOAA {source} mosaic, with Environment and Climate Change Canada's radars", { source: loop.sourceLabel });
  if (loop.sourceLabel) return t("NOAA {source} mosaic", { source: loop.sourceLabel });
  return loop.usingFallback ? t("National mosaic, rolling") : t("National mosaic");
}

/** One line under the scale: which radar, and when it looked. Changes with the frame. */
function useCaption(product: RadarData["product"], now: number, timeZone: PlaceZone): string {
  const t = useT();
  const { loop } = useLoop();
  const own = useOwnMap();
  const f = loop.frames[loop.index];
  const ours = ownMapCaption(own, now, t);
  if (ours) return ours;
  const from = radarSource(product, loop, t);
  if (!f) return from;
  if (f.nowcast) return t(isStriped(f) ? "Our estimate, {when}. Striped: unknown" : "Our estimate, {when}. Not observed", { when: agoLabel(f.time, now, t).toLowerCase() });
  if (f.forecast) return t("HRRR forecast, {when}. Not observed", { when: agoLabel(f.time, now, t).toLowerCase() });
  return t("{source}. Scan from {time}", { source: from, time: `${f.approximate ? "~" : ""}${clockIn(timeZone, f.time, t.locale)}` });
}

function Caption({ data }: { data: RadarData }) {
  const text = useCaption(data.product, data.now, data.timeZone);
  return (
    // Always two lines high (of 1.3 em): a scan's words take two and an estimate's one, and a card that grew and shrank with every round
    // of the loop would move the map under it.
    <span className="flex min-h-[2.6em] min-w-0 flex-[1_1_10em] items-center tabular" title={text}>
      <span className="line-clamp-2">{text}</span>
    </span>
  );
}

/** Desktop: the product switch, the scale in words and the source, over the top left of the map. */
export function LegendCard({ data, keyOpen, onKey, className }: { data: RadarData; keyOpen: boolean; onKey: () => void; className?: string }) {
  const t = useT();
  return (
    <section {...MAP_OVERLAY} data-chrome aria-label={t("Radar legend")} className={cn("on-frame map-card pointer-events-auto w-[max(436px,min(27.25rem,540px))] max-w-full min-w-0", className)}>
      <ProductSwitch product={data.product} archived={data.archived} onChange={data.setRadar} />
      <div className="px-3.5 pt-[13px] pb-[7px]">
        <ScaleWords family={data.product.family} />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[min(0.8125rem,18px)] leading-[1.3] text-ink-2">
          <Caption data={data} />
          <KeyButton open={keyOpen} onClick={onKey} className="-mr-2 inline-flex min-h-7 shrink-0 items-center gap-[7px] rounded-[var(--radius-control)] px-2 text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink aria-expanded:bg-surface-3 aria-expanded:text-ink pointer-coarse:-my-1.5 pointer-coarse:min-h-11">
            <Info className="size-4 shrink-0" aria-hidden />
            {t("Key and credits")}
          </KeyButton>
        </div>
      </div>
    </section>
  );
}

export function KeyButton({ open, onClick, className, children }: { open: boolean; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button type="button" data-key-button aria-expanded={open} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

/** The map's credits in full, from the map itself, so they always name what is on it. */
function Credits({ map }: { map: MlMap | null }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!map || !host.current) return;
    const el = host.current;
    let gone = false;
    let leave = () => {};
    // There's a map, so its library is here already.
    void import("maplibre-gl").then(({ AttributionControl }) => {
      if (gone || !mapAlive(map)) return;
      const control = new AttributionControl({ compact: false });
      const credits = control.onAdd(map);
      el.append(credits);
      leave = () => {
        // The map may be gone already (a theme switch builds a new one): then its line still has to go.
        if (mapAlive(map)) control.onRemove();
        credits.remove();
      };
    });
    return () => {
      gone = true;
      leave();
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
  const caption = useCaption(product, now, data.timeZone);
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
          <Sign mark={<EstimateArrowIcon size={26} />}>{t("Dashed: our estimate. Follow official warnings")}</Sign>
          {data.layers.showTvs && (
            <>
              <Sign mark={<TvsIcon kind="TVS" size={20} />}>{t(TVS_KEY.TVS)}</Sign>
              <Sign mark={<TvsIcon kind="ETVS" size={20} />}>{t(TVS_KEY.ETVS)}</Sign>
            </>
          )}
          {data.layers.showStormReports && <Sign mark={<ReportMarkIcon report="hail" size={20} />}>{t("Square: a National Weather Service report")}</Sign>}
          {data.layers.showReports && <Sign mark={<ReportMarkIcon post="hail" size={20} />}>{t("Disc: a spotter's post")}</Sign>}
        </ul>
        <SignsInKey kinds={calm ? calmSigns(data.layers.placeSigns) : data.layers.placeSigns} />
        <LayerPart load={livingKey} on={data.living} props={{}} />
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

function Sign({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="grid w-7 shrink-0 place-items-center text-ink" aria-hidden>
        {mark}
      </span>
      {children}
    </li>
  );
}
