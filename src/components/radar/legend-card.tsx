"use client";

import type { PlaceZone } from "@/lib/clock";
import { INTL_RADARS } from "@/lib/radar/intl";
import { Info } from "lucide-react";
import { memo } from "react";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { useSafeColors } from "@/hooks/use-safe-colors";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { FAMILIES, familiesAvailable, type ProductFamily } from "@/lib/radar/products";
import { scaleOf } from "@/lib/radar/picture-colors";
import { legendOf, type LegendColors } from "@/lib/radar/safe-colors";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import { isStriped } from "@/lib/radar/frames";
import { useOwnMap } from "@/store/own-map-store";
import { useStorm3d } from "@/store/storm-3d-store";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { onRovingKey } from "../ui/roving";
import { useLoop } from "./loop-context";
import { OwnMapCaption } from "./own-map-parts";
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
export function useLegendColors(): LegendColors {
  const { loop } = useLoop();
  const safe = useSafeColors();
  return safe ? "safe" : scaleOf(loop.frames[loop.index]?.tileUrl ?? "") === "classic" ? "classic" : "noaa";
}

/** Japan's pictures: a wrong scale would be worse than none. */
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
export function radarSource(product: RadarData["product"], loop: Pick<RadarLoop, "sourceLabel" | "usingFallback" | "foreign" | "canada" | "own">, t: Translator): string {
  if (product.site) return `${product.site.icao}, ${product.site.place}`;
  if (loop.own) return t("Radar from {agency}", { agency: INTL_RADARS[loop.own].agency });
  if (loop.foreign) return t("Other countries' radar");
  if (loop.sourceLabel && loop.canada) return t("NOAA {source} mosaic, with Environment and Climate Change Canada's radars", { source: loop.sourceLabel });
  if (loop.sourceLabel) return t("NOAA {source} mosaic", { source: loop.sourceLabel });
  return loop.usingFallback ? t("National mosaic, rolling") : t("National mosaic");
}

/** One line under the scale: which radar, and when it looked. Changes with the frame. */
export function useCaption(product: RadarData["product"], now: number, timeZone: PlaceZone): string {
  const t = useT();
  const { loop } = useLoop();
  const f = loop.frames[loop.index];
  // A storm in 3D is one radar's, and hides the flat map.
  const storm = useStorm3d((s) => s.says);
  if (storm) return storm;
  const from = radarSource(product, loop, t);
  if (!f) return from;
  // The loop's time is NOAA's.
  if (loop.own) return from;
  if (f.nowcast) return t(isStriped(f) ? "Our estimate, {when}. Striped: unknown" : "Our estimate, {when}. Not observed", { when: agoLabel(f.time, now, t).toLowerCase() });
  if (f.forecast) return t("HRRR forecast, {when}. Not observed", { when: agoLabel(f.time, now, t).toLowerCase() });
  return t("{source}. Scan from {time}", { source: from, time: `${f.approximate ? "~" : ""}${clockIn(timeZone, f.time, t.locale)}` });
}

function Caption({ data }: { data: RadarData }) {
  const text = useCaption(data.product, data.now, data.timeZone);
  const storm = useStorm3d((s) => s.says);
  const own = useOwnMap((s) => s.state === "shown" && s.times.length > 0) && !storm;
  return (
    // Always two lines high (of 1.3 em): a scan's words take two and an estimate's one, and a card that grew and shrank with every round
    // of the loop would move the map under it.
    <span className="flex min-h-[2.6em] min-w-0 flex-[1_1_10em] items-center tabular" title={own ? undefined : text}>
      <span className="line-clamp-2">{own ? <OwnMapCaption now={data.now} /> : text}</span>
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
