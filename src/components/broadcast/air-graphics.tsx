"use client";

import { memo } from "react";
import type { AirLayout, AirShape } from "@/lib/broadcast/layout";
import { SHIELD, SHIELD_LINE } from "@/lib/broadcast/paint";
import { cn } from "@/lib/utils";
import { useBroadcastStore } from "@/store/broadcast-store";

/** The app's own mark, where the station has no logo. */
export const APP_LOGO = "/icon.svg";

/** The station's logo, or the app's icon. */
export function StationLogo({ className }: { className?: string }) {
  const logo = useBroadcastStore((s) => s.logo);
  // eslint-disable-next-line @next/next/no-img-element -- a data: URL or the static icon; next/image adds nothing here.
  return <img src={logo ?? APP_LOGO} alt="" className={className} />;
}

function Shape({ s, logo }: { s: AirShape; logo: string }) {
  if (s.t === "rect") return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill} opacity={s.alpha} />;
  if (s.t === "logo") return <image href={logo} x={s.x} y={s.y} width={s.size} height={s.size} />;
  if (s.t === "shield")
    return <path d={SHIELD} transform={`translate(${s.x} ${s.y}) scale(${s.size / 24})`} fill="none" stroke={s.fill} strokeWidth={SHIELD_LINE} strokeLinejoin="round" strokeLinecap="round" />;
  if (s.t === "text")
    return (
      <text
        x={s.x}
        y={s.y}
        fontSize={s.size}
        fontWeight={s.weight}
        letterSpacing={s.spacing || undefined}
        fill={s.fill}
        opacity={s.alpha}
        {...(s.halo && { stroke: s.halo.color, strokeWidth: s.halo.width, strokeLinejoin: "round", paintOrder: "stroke" })}
      >
        {s.text}
      </text>
    );
  return null;
}

/** The ticker that scrolls, over the rest: a layer of its own that moves without drawing anything again. Two runs after each other, so it never ends in a gap. */
function Running({ s, layout, logo }: { s: Extract<AirShape, { t: "scroll" }>; layout: AirLayout; logo: string }) {
  const runs = Math.max(2, Math.ceil(s.w / Math.max(1, s.run)) + 1);
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  return (
    <div className="absolute overflow-hidden" style={{ left: pct(s.x, layout.W), top: pct(s.y, layout.H), width: pct(s.w, layout.W), height: pct(s.h, layout.H) }}>
      <div className="air-run h-full" style={{ width: pct(s.run * runs, s.w), "--run": `${-100 / runs}%`, "--d": `${s.seconds}s` } as React.CSSProperties}>
        <svg viewBox={`0 0 ${s.run * runs} ${s.h}`} className="block h-full w-full">
          {Array.from({ length: runs }, (_, i) => (
            <g key={i} transform={`translate(${i * s.run} 0)`}>
              <Shapes shapes={s.shapes} logo={logo} />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

const Shapes = memo(function Shapes({ shapes, logo }: { shapes: readonly AirShape[]; logo: string }) {
  const out: React.ReactNode[] = [];
  for (let i = 0; i < shapes.length; ) {
    const g = shapes[i]!.g;
    let j = i;
    while (j < shapes.length && shapes[j]!.g === g) j++;
    const part = shapes.slice(i, j).map((s, n) => <Shape key={n} s={s} logo={logo} />);
    // A new warning, or the ticker's next one, comes up softly.
    if (g) out.push(<g key={g} className="air-in">{part}</g>);
    else out.push(<g key={i}>{part}</g>);
    i = j;
  }
  return out;
});

/**
 * The on-air picture as SVG, at any size: over the map, and as large or as
 * small as a preview wants it. What it says is in model.ts, where it stands
 * in layout.ts.
 */
export function AirGraphics({ layout, logo, className }: { layout: AirLayout; /** Left out: the station's. */ logo?: string; className?: string }) {
  const own = useBroadcastStore((s) => s.logo);
  const src = logo ?? own ?? APP_LOGO;
  return (
    <div className={cn("relative", className)} aria-hidden>
      <svg viewBox={`0 0 ${layout.W} ${layout.H}`} preserveAspectRatio="xMinYMin meet" className="absolute inset-0 h-full w-full">
        <Shapes shapes={layout.shapes} logo={src} />
      </svg>
      {layout.shapes.map((s, i) => s.t === "scroll" && <Running key={i} s={s} layout={layout} logo={src} />)}
    </div>
  );
}
