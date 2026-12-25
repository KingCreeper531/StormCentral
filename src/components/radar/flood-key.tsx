"use client";

import { CircleAlert, ZoomIn } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { ZONE, type Look } from "@/lib/flood-zones/mask";
import { noHighRisk, type FloodView } from "@/lib/flood-zones/view";
import { getFloodView, hasZone, onFloodView } from "@/lib/flood-zones/view-state";
import { cn } from "@/lib/utils";
import type { RadarData } from "./use-radar-data";

type Drawn = Exclude<keyof typeof ZONE, "other">;

const HIGH = "High flood risk on FEMA's map, not today's flood";
/** The same for the phone's one line. */
const HIGH_SHORT = "High risk on FEMA's map, not today's flood";
const OUTSIDE = "Flash floods happen outside these zones too";
/** Where no high risk is in view. */
const ANYWHERE = "Flash floods can happen anywhere. This is FEMA's map, not today's flood";
const NAMES: readonly { zone: Exclude<Drawn, "high">; name: string; /** For the phone's one line. */ short: string }[] = [
  { zone: "levee", name: "Reduced risk behind a levee", short: "Behind a levee" },
  { zone: "unknown", name: "FEMA has not worked out the risk here", short: "Risk not worked out" },
  { zone: "none", name: "FEMA has no digital map here", short: "No digital map" },
];
const NO_HIGH = "No high-risk zone on FEMA's map in this view";

const FAR = "Flood zones aren't shown in the distance";

/** One repeat of the pattern across and half of one down; the small one is cut off at the right. */
const SWATCH = { width: 32, height: 16 };

/** A piece of the pattern itself, on ground like the map's. */
function Swatch({ zone, look, small = false }: { zone: Drawn; look: Look; small?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = small ? { width: 22, height: 14 } : SWATCH;
  useEffect(() => {
    let gone = false;
    void import("@/lib/flood-zones/draw").then(
      ({ LOOKS, patternCell, REPEAT }) => {
        const c = canvas.current;
        const g = c?.getContext("2d");
        if (gone || !c || !g) return;
        c.style.background = LOOKS[look].ground;
        g.putImageData(new ImageData(patternCell(ZONE[zone], look, 2), REPEAT * 2, REPEAT * 2), 0, 0);
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [zone, look]);
  return <canvas ref={canvas} width={width * 2} height={height * 2} style={{ width, height }} className="shrink-0 rounded-[2px] border border-line-strong" aria-hidden />;
}

function problem(view: FloodView): string | null {
  return view.failed === "all" ? "Flood zones didn't load. Trying again." : view.failed === "some" ? "Some flood zones didn't load. Trying again." : null;
}

/** What changed, for screen readers: said once the squares are in, not while they come. */
function spoken(view: FloodView, t: Translator): string {
  if (!view.close) return t("Zoom in to see FEMA's flood zones");
  if (view.loading && view.failed === "none") return "";
  const bad = problem(view);
  const said = bad ? [t(bad)] : [];
  if (view.failed !== "all") {
    if (hasZone(view, "high")) said.push(t(HIGH));
    if (noHighRisk(view)) said.push(t(NO_HIGH));
    for (const n of NAMES) if (hasZone(view, n.zone)) said.push(t(n.name));
    if (view.far) said.push(t(FAR));
  }
  return said.map((s) => s.replace(/\.$/, "")).join(". ");
}

function Problem({ view }: { view: FloodView }) {
  const t = useT();
  const bad = problem(view);
  return bad ? (
    <span className="flex items-start gap-1.5 text-ink">
      <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
      {t(bad)}
    </span>
  ) : null;
}

/**
 * What the flood patterns on the map mean, and what they don't. `card`: over the map on a computer. `line`: the words
 * that can't be missed, on a phone's map. `key`: the whole of it in the phone's Key.
 */
export function FloodKey({ data, variant = "card" }: { data: RadarData; variant?: "card" | "line" | "key" }) {
  const t = useT();
  const view = useSyncExternalStore(onFloodView, getFloodView, () => null);
  if (!data.layers.showFlood || !view) return null;
  const live = variant !== "key" && (
    <span role="status" className="sr-only">
      {spoken(view, t)}
    </span>
  );
  const zoomIn = (
    <span className="flex items-center gap-1.5">
      <ZoomIn className="size-3.5 shrink-0" aria-hidden />
      {t("Zoom in to see FEMA's flood zones")}
    </span>
  );
  const high = hasZone(view, "high");
  const others = NAMES.filter((n) => hasZone(view, n.zone));

  if (variant === "line") {
    return (
      <div>
        {live}
        {!view.close ? (
          zoomIn
        ) : (
          <>
            <Problem view={view} />
            {high && (
              <span className="flex items-center gap-1.5 text-ink">
                <Swatch zone="high" look={view.look} small />
                {t(HIGH_SHORT)}
              </span>
            )}
            {/* Whatever the map shows here, these two are never missing: that it isn't today's flood, and that floods go beyond it. */}
            {view.failed !== "all" && <span className="block text-ink">{t(high ? OUTSIDE : ANYWHERE)}</span>}
            {!high && view.loading && t("Loading flood zones")}
            {noHighRisk(view) && <span className="block">{t(NO_HIGH)}</span>}
            {others.length > 0 && (
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                {others.map((n) => (
                  <span key={n.zone} className="flex items-center gap-1.5">
                    <Swatch zone={n.zone} look={view.look} small />
                    {t(others.length > 1 || high ? n.short : n.name)}
                  </span>
                ))}
              </span>
            )}
            {view.far && <span className="block">{t(FAR)}</span>}
          </>
        )}
      </div>
    );
  }

  return (
    <div className={cn("overlay px-2.5 py-2 text-[0.6875rem] leading-[1.35] text-ink-2", variant === "card" && "w-64")}>
      {live}
      <p className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">{t("Flood zones")}</span>
        <a href="https://www.fema.gov/flood-maps/national-flood-hazard-layer" target="_blank" rel="noopener" className="shrink-0 text-[0.6875rem] text-ink-3 underline hover:text-ink">
          FEMA
        </a>
      </p>
      {!view.close ? (
        <p className="mt-1">{zoomIn}</p>
      ) : (
        <>
          <Problem view={view} />
          <ul className="mt-1.5 space-y-1.5">
            <li className="flex items-start gap-2 text-ink">
              {/* Always with its pattern: without, it would read as if it were about this place. */}
              <Swatch zone="high" look={view.look} />
              {t(HIGH)}
            </li>
            {others.map((n) => (
              <li key={n.zone} className="flex items-start gap-2">
                <Swatch zone={n.zone} look={view.look} />
                {t(n.name)}
              </li>
            ))}
          </ul>
          {view.loading ? <p className="mt-1.5 text-ink-3">{t("Loading flood zones")}</p> : noHighRisk(view) && <p className="mt-1.5">{t(NO_HIGH)}</p>}
          {view.far && <p className="mt-1.5">{t(FAR)}</p>}
          <p className="mt-1.5">{t(OUTSIDE)}</p>
        </>
      )}
    </div>
  );
}
