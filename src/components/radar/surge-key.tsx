"use client";

import { CircleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useSurge } from "@/hooks/use-surge";
import { useT } from "@/lib/i18n/use-t";
import { css, inView, SURGE, SURGE_MIN_ZOOM } from "@/lib/surge/model";
import { onSurgeFailed, surgeFailed } from "@/lib/surge/shown";
import { isSurge, type SurgeMap } from "@/lib/surge/when";
import { cn } from "@/lib/utils";
import { issuedIn } from "@/lib/weather/view";
import type { RadarData } from "./use-radar-data";

const HEIGHTS = [
  { is: SURGE.to3, name: "Up to 3 feet", short: "to 3 ft" },
  { is: SURGE.to6, name: "3 to 6 feet", short: "3–6" },
  { is: SURGE.to9, name: "6 to 9 feet", short: "6–9" },
  { is: SURGE.over9, name: "More than 9 feet", short: "over 9 ft" },
] as const;

function Swatch({ is }: { is: (typeof HEIGHTS)[number]["is"] | typeof SURGE.levee }) {
  return <span className="size-3 shrink-0 rounded-[2px] border border-line-strong" style={{ background: css(is) }} aria-hidden />;
}

/** What the surge map's colors mean, whether it's a forecast, and what it leaves out. `line`: a phone's map; `key`: the whole of it in the phone's Key. */
export function SurgeKey({ data: d, kind, variant = "card" }: { data: RadarData; kind: SurgeMap; variant?: "card" | "line" | "key" }) {
  const t = useT();
  const { source, at, loading, failed } = useSurge(kind);
  const missing = useSyncExternalStore(onSurgeFailed, surgeFailed, () => 0);
  const live = kind === "auto";
  const line = variant === "line";
  if (loading) return null;
  // A hurricane at another coast is none of this view's business; that a forecast is missing concerns who is warned.
  if (source ? d.bbox && !inView(source, d.bbox) : !d.alerts.ranked.some((r) => r.inside && isSurge(r.alert.event))) return null;
  const title = live ? t("Storm surge forecast") : t("If a category {n} hits", { n: kind });
  const problem = failed
    ? t("The storm surge forecast couldn't be loaded. Trying again.")
    : live && !source
      ? t("The National Hurricane Center has no map yet of how high the water may get. Go by the warning.")
      : missing
        ? t("Part of the storm surge map didn't load. Trying again.")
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
  const far = (d.zoom() ?? SURGE_MIN_ZOOM) < SURGE_MIN_ZOOM && t("Zoom in to see it.");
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
                  {t(h.short)}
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
          <ul className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 text-ink">
            {HEIGHTS.map((h) => (
              <li key={h.is} className="flex items-center gap-1.5">
                <Swatch is={h.is} />
                {t(h.name)}
              </li>
            ))}
            <li className="col-span-2 flex items-center gap-1.5">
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
