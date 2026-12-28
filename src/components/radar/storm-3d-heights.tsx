"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import type { Storm3dLayer } from "../map/layers/storm-3d-layer";

const FT = 0.3048;
/** Where airliners cruise: 35,000 ft, a height many have looked out from. */
export const CRUISE_M = 35_000 * FT;
/** A mark every so many meters: 10,000 ft or 3 km. */
export const stepOf = (unit: string) => (unit === "ft" ? 10_000 * FT : 3_000);
/** The scale goes over the airliners even beside a low storm: that shows how low it is. */
export const scaleTop = (topM: number, step: number) => Math.ceil(Math.max(topM, CRUISE_M + 500) / step) * step;
/** It stands beside the storm, so many meters from its edge. */
export const BESIDE_M = 2_500;
/** So much room its words take on its left. */
const WORDS_PX = 66;

const PLANE = "M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z";

/**
 * A quiet scale of heights beside the storm, at its true size on the ground's own scale: it always stands on the left as
 * one looks. In words the card says the same (storm-3d: InWords), so a screen reader leaves this out.
 */
export function Heights({ map, layer, topM, reachM, dark }: { map: MlMap; layer: Storm3dLayer; topM: number; reachM: number; dark: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const svg = useRef<SVGSVGElement>(null);
  const step = stepOf(fmt.units.height);
  const top = scaleTop(topM, step);
  const marks = Array.from({ length: Math.round(top / step) }, (_, i) => (i + 1) * step);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const draw = () => {
      const b = (map.getBearing() * Math.PI) / 180;
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      // Nearer to the storm's middle where its words would lie past the edge: a phone's map is narrow.
      let d = reachM + BESIDE_M;
      const at = (up: number) => layer.spot(-d * Math.cos(b), -d * Math.sin(b), up);
      while (d > reachM * 0.4 && Math.min(at(0)?.x ?? 0, at(top)?.x ?? 0) < WORDS_PX) d *= 0.95;
      const [foot, head] = [at(0), at(top)];
      // From right above it's a point, and far off to the side nobody could read it.
      const on = !!foot && !!head && foot.y - head.y > 60 && foot.x > WORDS_PX - 20 && foot.x < w + 40 && foot.y > 0 && head.y < h;
      el.style.display = on ? "" : "none";
      if (!on) return;
      const post = el.querySelector("line")!;
      for (const [k, v] of Object.entries({ x1: foot.x, y1: foot.y, x2: head.x, y2: head.y })) post.setAttribute(k, v.toFixed(1));
      for (const g of el.querySelectorAll<SVGGElement>("[data-m]")) {
        const p = at(Number(g.dataset.m));
        if (p) g.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      }
    };
    draw();
    map.on("render", draw);
    return () => void map.off("render", draw);
  }, [map, layer, reachM, top]);
  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 z-[5] size-full overflow-hidden" style={{ display: "none", "--h-line": dark ? "#f2f5fa" : "#1b2230", "--h-halo": dark ? "#05070c" : "#ffffff" } as React.CSSProperties}>
      <line stroke="var(--h-line)" strokeOpacity={0.55} strokeWidth={1.25} />
      {marks.map((m) => (
        <g key={m} data-m={m}>
          <line x1={-5} x2={5} stroke="var(--h-line)" strokeOpacity={0.75} strokeWidth={1.25} />
          <text x={-9} dy="0.35em" textAnchor="end" className="tabular" style={{ font: "600 11px var(--font-sans)", fill: "var(--h-line)", paintOrder: "stroke", stroke: "var(--h-halo)", strokeWidth: 3, strokeOpacity: 0.7 }}>
            {fmt.height(m)}
          </text>
        </g>
      ))}
      <g data-m={CRUISE_M}>
        <line x1={0} x2={26} stroke="var(--h-line)" strokeOpacity={0.55} strokeWidth={1.25} strokeDasharray="3 3" />
        <path d={PLANE} transform="translate(28 -8) scale(0.68)" fill="var(--h-line)" stroke="var(--h-halo)" strokeWidth={1.5} strokeOpacity={0.7} style={{ paintOrder: "stroke" }} />
        <text x={48} dy="0.35em" style={{ font: "500 11px var(--font-sans)", fill: "var(--h-line)", paintOrder: "stroke", stroke: "var(--h-halo)", strokeWidth: 3, strokeOpacity: 0.7 }}>
          {t("Airliners")}
        </text>
      </g>
    </svg>
  );
}
