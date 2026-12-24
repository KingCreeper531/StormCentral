"use client";

import { Fragment, memo, useEffect, useMemo, useState } from "react";
import { useSize } from "@/hooks/use-height";
import { useTimePrefs } from "@/hooks/use-time-prefs";
import { airColors, AIR, airKind } from "@/lib/broadcast/kinds";
import { airFormat, COVERED_BELOW, layoutAir, type AirPartName } from "@/lib/broadcast/layout";
import { HEAD, TAG_H, TAG_LINES, TAG_PAD, TVS_LINES, TVS_SCALE, UPRIGHT } from "@/lib/broadcast/marks";
import { TOWN } from "@/lib/broadcast/map-layout";
import { airModel } from "@/lib/broadcast/model";
import { sampleInput, sampleMap, sampleMarks, type SampleKind } from "@/lib/broadcast/sample";
import { useT } from "@/lib/i18n/use-t";
import { triangle, TVS_PINK, TVS_SHAPE } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import { useBroadcastStore } from "@/store/broadcast-store";
import { AirGraphics } from "./air-graphics";
import { MARK_WIDTH, TINT } from "./air-marks-control";
import { useAirMeasure } from "./use-air-measure";

/** What a click on each part of the picture is called, for the buttons over it. */
const PART_NAME: Record<AirPartName, string> = {
  sign: "REPLAY and the date",
  warning: "Warning",
  own: "Your own words",
  station: "Station",
  place: "The place",
  counts: "Counts",
  ticker: "Ticker",
  radar: "Radar time",
  clock: "Clock",
  credit: "The map's credit",
};
const CLICKABLE = new Set<AirPartName>(["warning", "own", "station", "place", "counts", "ticker", "clock"]);

interface SampleProps {
  kind: SampleKind;
  tall?: boolean;
  dark: boolean;
  className?: string;
  /** Called with the part that was clicked; without it the picture is only looked at. */
  onPart?: (part: AirPartName) => void;
  label: string;
}

/** A finished picture in the station's own look, over a still of a real map (lib/broadcast/sample.ts). */
export const SamplePicture = memo(function SamplePicture({ kind, tall = false, dark, className, onPart, label }: SampleProps) {
  const t = useT();
  const times = useTimePrefs();
  const [sizeRef, size] = useSize<HTMLDivElement>();
  const { name, tagline, accent, logo, live, parts, look } = useBroadcastStore();
  const rotation = useBroadcastStore((s) => s.signs.showTvs);
  const { measure, family } = useAirMeasure();
  const [now] = useState(() => Date.now());
  const { layout, marks } = useMemo(() => {
    const format = tall ? airFormat(1080, 1920) : airFormat(1920, 1080);
    const model = airModel(sampleInput(kind, { t, times, dark, station: { name, tagline, accent, logo }, parts, look, live, now }));
    const layout = layoutAir(model, format, measure, look.boxAt === "top" ? "top" : "bottom");
    return { layout, marks: sampleMarks(kind, { t, layout, tall, lead: parts.lower, path: parts.path, rotation, measure }) };
  }, [kind, tall, t, times, dark, name, tagline, accent, logo, parts, look, live, now, rotation, measure]);
  const { W, H } = layout;
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  const map = sampleMap(kind, tall, dark);
  // The other colors are ready when they're picked.
  useEffect(() => {
    new Image().src = sampleMap(kind, tall, !dark);
  }, [kind, tall, dark]);
  return (
    <figure ref={sizeRef} aria-label={label} className={cn("relative isolate m-0 overflow-hidden rounded-[var(--radius-control)] bg-black", tall ? "aspect-[9/16]" : "aspect-video", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a still of the map from public/, already small */}
      <img src={map} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden style={{ fontFamily: family }}>
        <Marks marks={marks} dark={dark} size={tall ? UPRIGHT : 1} />
        {tall && (
          <>
            <rect x={0} y={H * (1 - COVERED_BELOW)} width={W} height={H * COVERED_BELOW} fill="#04070d" opacity={0.72} />
            <line x1={0} x2={W} y1={H * (1 - COVERED_BELOW)} y2={H * (1 - COVERED_BELOW)} stroke="#ffffff" strokeWidth={4} strokeDasharray="18 12" />
          </>
        )}
      </svg>
      {size.width > 0 && <AirGraphics layout={layout} className="absolute inset-0 size-full" />}
      {tall && (
        <p className="absolute inset-x-[6%] bottom-0 grid place-items-center text-center text-balance text-[clamp(10px,3.4cqw,15px)] leading-tight font-semibold text-white" style={{ height: pct(COVERED_BELOW, 1) }}>
          {t("Shorts and TikTok cover this part")}
        </p>
      )}
      {onPart &&
        layout.parts
          .filter((p) => CLICKABLE.has(p.part))
          .map((p) => (
            <button
              key={p.part}
              type="button"
              aria-label={t("Change: {part}", { part: t(PART_NAME[p.part]) })}
              title={t("Change: {part}", { part: t(PART_NAME[p.part]) })}
              onClick={() => onPart(p.part)}
              className="absolute cursor-pointer rounded-[2px] outline-offset-0 hover:shadow-[0_0_0_2px_#ffffff,0_0_0_4px_var(--color-accent)] focus-visible:shadow-[0_0_0_2px_#ffffff,0_0_0_4px_var(--color-accent)]"
              style={{ left: pct(p.box.x, W), top: pct(p.box.y, H), width: pct(p.box.w, W), height: pct(p.box.h, H) }}
            />
          ))}
    </figure>
  );
});

type SampleMarks = ReturnType<typeof sampleMarks>;

const TRIANGLE = triangle().map((p) => `${p.x},${p.y}`).join(" ");

/** The outlines, the towns, the estimate and the rotation triangle, as air-marks-control.ts draws them into a real map. */
const Marks = memo(function Marks({ marks: { outlines, names, estimate: e, rotations }, dark, size }: { marks: SampleMarks; dark: boolean; /** An upright picture has the triangle a little larger. */ size: number }) {
  const ink = dark ? "#ffffff" : AIR.dark;
  const halo = dark ? "#04070d" : "#ffffff";
  const rim = dark ? AIR.dark : "#ffffff";
  const area = (ring: readonly (readonly [number, number])[]) => `M${ring.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
  return (
    <>
      {outlines.map(({ alert, ring, lead }) => {
        const c = airColors(alert);
        const d = area(ring);
        const kind = airKind(alert);
        return (
          <g key={alert.id} fill="none" strokeLinejoin="round">
            {lead ? (
              <>
                <path d={d} fill={kind ? TINT[kind] : c.line} opacity={dark ? 0.34 : 0.15} />
                <path d={d} stroke="#ffffff" strokeWidth={MARK_WIDTH.leadWhite} />
                <path d={d} stroke={AIR.dark} strokeWidth={MARK_WIDTH.leadDark} />
                <path d={d} stroke={c.line} strokeWidth={MARK_WIDTH.lead} />
              </>
            ) : (
              <>
                <path d={d} stroke={c.edge} strokeWidth={MARK_WIDTH.otherEdge} />
                <path d={d} stroke={c.line} strokeWidth={MARK_WIDTH.other} />
              </>
            )}
          </g>
        );
      })}
      {e && (
        <>
          <path d={`M${e.tag.mid.join(" ")}L${e.tag.hook.join(" ")}`} stroke={AIR.dark} strokeWidth={MARK_WIDTH.hookEdge} />
          <path d={`M${e.tag.mid.join(" ")}L${e.tag.hook.join(" ")}`} stroke={AIR.estimate} strokeWidth={MARK_WIDTH.hook} />
          <path d={`M${e.from.join(" ")}L${e.end.join(" ")}`} stroke={AIR.dark} strokeWidth={MARK_WIDTH.shaftEdge} />
          <path d={`M${e.from.join(" ")}L${e.end.join(" ")}`} stroke={AIR.estimate} strokeWidth={MARK_WIDTH.shaft} strokeDasharray="19 11" />
          {e.dot && <circle cx={e.from[0]} cy={e.from[1]} r={16} fill={AIR.estimate} stroke={AIR.dark} strokeWidth={5} />}
          <path d={`M0 0L${HEAD.half} ${HEAD.long}L${-HEAD.half} ${HEAD.long}Z`} transform={`translate(${e.tip.join(" ")}) rotate(${e.angle})`} fill={AIR.estimate} stroke={AIR.dark} strokeWidth={5} strokeLinejoin="round" paintOrder="stroke" />
        </>
      )}
      {names.toReversed().map((n) => {
        const { font, dot } = n.main ? TOWN.main : TOWN.other;
        const [x, y] = n.at;
        return (
          <g key={n.text}>
            <circle cx={x} cy={y} r={dot} fill={ink} stroke={rim} strokeWidth={n.main ? 5 : 4} />
            <text x={x + n.off[0]} y={y + n.off[1] + font * 0.34} fontSize={font} fontWeight={n.main ? 720 : 600} letterSpacing={-0.4} textAnchor="middle" fill={ink} stroke={halo} strokeWidth={n.main ? 11 : 9} strokeLinejoin="round" paintOrder="stroke">
              {n.text}
            </text>
          </g>
        );
      })}
      {e && (
        <g transform={`translate(${e.tag.x} ${e.tag.y}) scale(${e.tag.h / TAG_H})`}>
          <rect width={(e.tag.w * TAG_H) / e.tag.h} height={TAG_H} rx={6} fill={AIR.navy} stroke={AIR.estimate} strokeWidth={4} strokeDasharray="13 8" />
          {TAG_LINES.map((l, i) => (
            <text key={i} x={TAG_PAD} y={l.baseline} fontSize={l.size} fontWeight={l.weight} letterSpacing={l.spacing} fill={i ? AIR.estimate : "#ffffff"}>
              {e.texts[i]}
            </text>
          ))}
        </g>
      )}
      {rotations.map((r) => (
        <Fragment key={r.id}>
          <g transform={`translate(${r.at[0] + r.off[0]} ${r.at[1] + r.off[1]}) scale(${TVS_SCALE * size})`} strokeLinejoin="round">
            <polygon points={TRIANGLE} stroke="#ffffff" strokeWidth={2 * TVS_SHAPE.light} />
            <polygon points={TRIANGLE} fill={TVS_PINK} stroke={AIR.dark} strokeWidth={2 * TVS_SHAPE.dark} paintOrder="stroke" />
          </g>
          {r.label?.lines.map((line, i) => {
            const l = TVS_LINES[i]!;
            const { x, y, w, align } = r.label!;
            return (
              <text key={line} x={align === "left" ? x : align === "right" ? x + w : x + w / 2} y={y + l.baseline * size} fontSize={l.size * size} fontWeight={l.weight} letterSpacing={l.spacing} textAnchor={align === "left" ? "start" : align === "right" ? "end" : "middle"} fill={ink} stroke={halo} strokeWidth={9} strokeLinejoin="round" paintOrder="stroke">
                {line}
              </text>
            );
          })}
        </Fragment>
      ))}
    </>
  );
});
