"use client";

import { Sunrise, Sunset } from "lucide-react";
import type { Forecast } from "@/lib/api/open-meteo";
import { moonIllumination } from "@/lib/astro/moon";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { fmtIn, todayIndex } from "@/lib/weather/view";
import { MoonDisc } from "../ui/dials";
import { Chapter, Fact, type PanelProps } from "./chapter";

export function daylight(sunrise: number | null | undefined, sunset: number | null | undefined, t: Translator) {
  if (!sunrise || !sunset || sunset <= sunrise) return undefined;
  const mins = Math.round((sunset - sunrise) / 60);
  return t("{h} h {m} min of daylight", { h: Math.floor(mins / 60), m: mins % 60 });
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

const W = 324;
const R = 138;
const RY = 80;
const GROUND = 92;

/** The sun's way over the day, and where it is: solid behind it, dashed ahead, all dashed at night. */
function DayArc({ progress }: { progress: number | null }) {
  const p = progress == null || progress <= 0 || progress >= 1 ? null : progress;
  const a = p == null ? 0 : Math.PI * (1 - p);
  const [x, y] = [W / 2 + R * Math.cos(a), GROUND - RY * Math.sin(a)];
  const arc = { fill: "none", stroke: "var(--range)", strokeWidth: 2.8 } as const;
  return (
    <svg viewBox={`0 0 ${W} 104`} className="block h-auto w-full" aria-hidden>
      <line x1={8} x2={W - 8} y1={GROUND} y2={GROUND} stroke="var(--color-line)" strokeWidth={2} />
      <path d={`M${x},${y}A${R},${RY} 0 0 1 ${W / 2 + R},${GROUND}`} {...arc} strokeDasharray="5 5" {...(p == null && { d: `M${W / 2 - R},${GROUND}A${R},${RY} 0 0 1 ${W / 2 + R},${GROUND}` })} />
      {p != null && (
        <>
          <path d={`M${W / 2 - R},${GROUND}A${R},${RY} 0 0 1 ${x},${y}`} {...arc} />
          <circle cx={x} cy={y} r={8.5} fill="#f2b01e" stroke="var(--color-surface-1)" strokeWidth={2.5} />
        </>
      )}
    </svg>
  );
}

/** Sun path with sunrise and sunset, and the moon phase. */
export function SunMoonPanel({ f, now, className, fold }: PanelProps & { f: Forecast; now: number }) {
  const t = useT();
  const d = todayIndex(f, now);
  const timeFmt = fmtIn(f.timezone, { hour: "numeric", minute: "2-digit" }, t.locale);
  const sunrise = f.daily.sunrise[d];
  const sunset = f.daily.sunset[d];
  const s = now / 1000;
  const progress = sunrise && sunset ? (s - sunrise) / (sunset - sunrise) : null;
  const moon = moonIllumination(new Date(now));
  const phase = sentence(t(moon.name));
  const at = (x: number | null | undefined) => (x ? timeFmt.format(x * 1000) : "—");

  // The next of the two leads: in minutes when it's near.
  const rises = progress != null && progress < 0;
  const next = progress == null ? null : rises ? sunrise! : progress < 1 ? sunset! : (f.daily.sunrise[d + 1] ?? null);
  const up = rises || (progress ?? 0) >= 1;
  const min = next ? Math.max(1, Math.round((next - s) / 60)) : null;
  const soon = min != null && min < 100;
  const title =
    next == null ? t("Sun and moon") : soon ? t(up ? "Sunrise in {n} min" : "Sunset in {n} min", { n: min! }) : t(up ? "Sunrise {time}" : "Sunset {time}", { time: at(next) });

  return (
    <Chapter
      name={t("Sun and moon")}
      title={title}
      subtitle={daylight(sunrise, sunset, t)}
      className={className}
      fold={fold}
      icon={up ? Sunrise : Sunset}
      // What the heading doesn't say yet.
      line={
        next == null
          ? phase
          : up
            ? `${soon ? `${at(next)}, ${t("sunset {time}", { time: at(sunset) })}` : t("Sunset {time}", { time: at(sunset) })}. ${phase}`
            : `${soon ? `${at(next)}, ${t("sunrise {time}", { time: at(sunrise) })}` : t("Sunrise {time}", { time: at(sunrise) })}. ${phase}`
      }
    >
      <div className="@container">
        <div className="grid gap-x-10 @min-[36rem]:grid-cols-2 @min-[36rem]:items-center">
          <div className="max-w-[25rem]">
            <DayArc progress={progress} />
            {/* The arc's ends are over the two times. */}
            <div className="mt-1 flex justify-between gap-4">
              <Fact label={t("Sunrise")} value={at(sunrise)} />
              <Fact label={t("Sunset")} value={at(sunset)} className="text-right" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3.5 border-t border-line pt-3.5 @min-[36rem]:mt-0 @min-[36rem]:border-t-0 @min-[36rem]:pt-0">
            <MoonDisc fraction={moon.fraction} waxing={moon.waxing} size={34} />
            <div className="text-[0.84375rem] leading-[1.1875rem] text-ink-2">
              <p className="text-[0.90625rem] font-semibold text-ink">{phase}</p>
              <p>{t("{pct}% illuminated", { pct: Math.round(moon.fraction * 100) })}</p>
            </div>
          </div>
        </div>
      </div>
    </Chapter>
  );
}
