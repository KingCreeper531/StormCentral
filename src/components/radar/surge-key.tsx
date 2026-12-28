"use client";

import { CircleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useFormat } from "@/hooks/use-format";
import { useSurge } from "@/hooks/use-surge";
import { useT } from "@/lib/i18n/use-t";
import { css, inView, maybeTooFar, reachOf, SURGE, SURGE_MIN_ZOOM, tooFar } from "@/lib/surge/model";
import { onSurgeFailed, surgeFailed } from "@/lib/surge/shown";
import { isCoastalFlood, isSurge, type SurgeMap } from "@/lib/surge/when";
import { inMeters } from "@/lib/surge/words";
import { cn } from "@/lib/utils";
import { issuedIn } from "@/lib/weather/view";
import type { RadarData } from "./use-radar-data";

const HEIGHTS = [
  { is: SURGE.to3, name: "Up to 3 feet", short: "to 3 ft", meters: "to {a} m", from: 3, to: 3 },
  { is: SURGE.to6, name: "3 to 6 feet", short: "3–6", meters: "{a}–{b} m", from: 3, to: 6 },
  { is: SURGE.to9, name: "6 to 9 feet", short: "6–9", meters: "{a}–{b} m", from: 6, to: 9 },
  { is: SURGE.over9, name: "More than 9 feet", short: "over 9 ft", meters: "over {a} m", from: 9, to: 9 },
] as const;

function Swatch({ is }: { is: (typeof HEIGHTS)[number]["is"] | typeof SURGE.levee }) {
  return <span className="size-3 shrink-0 rounded-[2px] border border-line-strong" style={{ background: css(is) }} aria-hidden />;
}

/** What the surge map's colors mean, whether it's a forecast, and what it leaves out. `line`: a phone's map; `key`: the whole of it in the phone's Key. */
export function SurgeKey({ data: d, kind, variant = "card" }: { data: RadarData; kind: SurgeMap; variant?: "card" | "line" | "key" }) {
  const t = useT();
  const { units } = useFormat();
  const { source, storms, at, loading, failed } = useSurge(kind);
  const missing = useSyncExternalStore(onSurgeFailed, surgeFailed, () => 0);
  const live = kind === "auto";
  const line = variant === "line";
  if (loading) return null;
  // A hurricane at another coast is none of this view's business; that a forecast is missing concerns who is warned.
  const warned = d.alerts.ranked.some((r) => r.inside && isSurge(r.alert.event));
  /** There is a map, but not of the place that is warned: maybe only another storm's. */
  const missed = live && !!source && warned && reachOf(storms, d.loc, "") === "none";
  if (source ? !missed && d.bbox && !inView(source, d.bbox) : !warned) return null;
  const metric = units.height === "m";
  const meters = (h: (typeof HEIGHTS)[number]) => t(h.meters, { a: inMeters(h.from, t.locale), b: inMeters(h.to, t.locale) });
  const title = live ? t("Storm surge forecast") : t("If a category {n} hits", { n: kind });
  const problem = failed
    ? t("The storm surge forecast couldn't be loaded. Trying again.")
    : live && !source
      ? t("The National Hurricane Center has no map yet of how high the water may get here. Go by the warning.")
      : missed
        ? t("No map yet for {place}. Go by the warning.", { place: d.placeName })
        : missing
        ? t("Part of the storm surge map didn't load. Trying again.")
        : // A winter storm floods the coast without a hurricane: its water isn't on this map, and is far lower.
          !live && d.alerts.ranked.some((r) => r.inside && isCoastalFlood(r.alert.event))
          ? t("This map isn't about the coastal flooding you are warned of now. Your alert says what is expected.")
          : null;
  const what = live
    ? at && t("How high the sea may stand above the ground, forecast from {time}. There is a 1 in 10 chance of higher water.", { time: issuedIn(d.timeZone, at, d.now, t) })
    : t("Not a forecast and not now: the highest the sea can get at each place in any hurricane of that strength.");
  const notDry = t("No color doesn't mean dry: less than 1 foot of water, rain floods and waves aren't on this map.");
  const wrong = problem && (
    <span className="flex items-start gap-1.5 text-ink">
      <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
      {problem}
    </span>
  );
  const zoom = d.zoom() ?? SURGE_MIN_ZOOM;
  const far =
    zoom < SURGE_MIN_ZOOM || (!!source && !!d.bbox && tooFar(source, d.bbox, zoom))
      ? t("Zoom in to see it.")
      : !!source && !!d.bbox && maybeTooFar(source, d.bbox, zoom) && t("Zoom in: from far out, parts of this map may be missing.");
  if (line)
    return (
      <div role="status">
        {wrong}
        {source && (
          <>
            <span className="block font-medium text-ink">{live ? t("Storm surge above ground") : t("If a category {n} hits, not now", { n: kind })}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {HEIGHTS.map((h) => (
                <span key={h.is} className="flex items-center gap-1">
                  <Swatch is={h.is} />
                  {metric ? meters(h) : t(h.short)}
                </span>
              ))}
            </span>
            <span className="block">{far || t("No color doesn't mean dry")}</span>
          </>
        )}
      </div>
    );
  return (
    <div className={cn("overlay px-2.5 py-2 text-[0.6875rem] leading-[1.35] text-ink-2", variant === "card" && "w-64")}>
      <p className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">{title}</span>
        <a href="https://www.nhc.noaa.gov/surge/" target="_blank" rel="noopener" className="shrink-0 text-[0.6875rem] text-ink-3 underline hover:text-ink">
          NHC
        </a>
      </p>
      {wrong && (
        <p role="status" className="mt-1">
          {wrong}
        </p>
      )}
      {source && (
        <>
          <p className="mt-1">{what}</p>
          {far && <p className="mt-1 text-ink">{far}</p>}
          <ul className={cn("mt-1.5 grid gap-x-2 gap-y-1 text-ink", !metric && "grid-cols-2")}>
            {HEIGHTS.map((h) => (
              <li key={h.is} className="flex items-center gap-1.5">
                <Swatch is={h.is} />
                {t(h.name)}
                {metric && ` (${meters(h)})`}
              </li>
            ))}
            <li className="col-span-full flex items-center gap-1.5">
              <Swatch is={SURGE.levee} />
              {t("Behind a levee: height not worked out")}
            </li>
          </ul>
          <p className="mt-1.5">{notDry}</p>
        </>
      )}
    </div>
  );
}
