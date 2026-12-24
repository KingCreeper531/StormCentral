"use client";

import type { Forecast } from "@/lib/api/open-meteo";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { snowIn } from "@/lib/snow";
import { SLOT_MS, WET_MM } from "@/lib/weather/rain-outlook";
import { fmtIn } from "@/lib/weather/view";

/** Three hours. */
const SLOTS = 12;
/** Two: enough when the rain is over within the first, with wider bars and room for the words beside them. */
const FEWER = 8;

/** The 15-minute figures from now on: when each one starts, and how much falls in it. Each value is for the 15 minutes before its time. */
export function rainSlots(f: Forecast, now: number): { from: number; mm: number | null }[] {
  const m = f.minutely15;
  const start = m ? m.time.findIndex((s) => s * 1000 > now) : -1;
  if (!m || start < 0) return [];
  return m.time.slice(start, start + SLOTS).map((s, i) => ({ from: s * 1000 - SLOT_MS, mm: m.precip[start + i] ?? null }));
}

/** Which bars get their figure: the largest first, and none that would touch one already there. */
function figures(bars: readonly number[], room: number): Set<number> {
  const out = new Set<number>();
  const order = bars.map((h, i) => ({ h, i })).filter((b) => b.h > 0).sort((a, b) => b.h - a.h);
  for (const { h, i } of order) if (![i - 1, i + 1].some((n) => out.has(n) && Math.abs(bars[n]! - h) < room)) out.add(i);
  return out;
}

/** "7:30", without AM and PM: the heading above has it, and there's no room under a half hour. */
function shortClock(fmt: Intl.DateTimeFormat, at: number): string {
  const parts = fmt.formatToParts(at);
  return parts
    .filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && /[:.h]/.test(p.value)))
    .map((p) => p.value)
    .join("")
    .trim();
}

/**
 * Rain (or snow, as water) every 15 minutes for three hours, on a real clock:
 * the bars stand between the quarter hours they are for. `aside` is what goes
 * where nothing falls: "Over by 8:30 PM". `over`: that says when it ends for
 * good, so a rain that is over within the hour needs no third one.
 */
export function RainChart({ f, now, aside, over, className }: { f: Forecast; now: number; aside?: string | null; over?: boolean; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const all = rainSlots(f, now);
  if (!all.length) return null;
  const slots = over && all.slice(FEWER / 2).every((s) => (s.mm ?? 0) < WET_MM) ? all.slice(0, FEWER) : all;
  const clock = fmtIn(f.timezone, { hour: "numeric", minute: "2-digit" }, t.locale);
  const wet = slots.map((s) => (s.mm ?? 0) >= WET_MM);
  // A drizzle stays low: the tallest bar only fills the chart from 1 mm in 15 minutes on.
  const top = Math.max(1, ...slots.map((s) => s.mm ?? 0));
  const heights = slots.map((s, i) => (wet[i] ? Math.max(0.03, s.mm! / top) : 0));
  const label = figures(heights, 0.13);
  /** With very large text only every second one has room. */
  const big = figures(heights, 0.34);
  /** Bars narrower than their figures: one stands only where no taller bar beside it is in its way, and the clock names every hour. */
  const tight = slots.length > FEWER ? "@max-[25em]:hidden" : "@max-[17em]:hidden";
  const clear = (i: number) => Math.max(heights[i - 1] ?? 0, heights[i + 1] ?? 0) <= heights[i]!;
  const inches = fmt.units.precip === "in";
  const unit = snowIn(f, slots[0]!.from, slots.at(-1)!.from + SLOT_MS)
    ? inches ? t("Inches of water every 15 min") : t("mm of water every 15 min")
    : inches ? t("Inches every 15 min") : t("mm every 15 min");
  const first = wet.indexOf(true);
  const last = wet.lastIndexOf(true);
  const any = first >= 0;
  /** Where the words go: after the last bar, before the first, or under the chart. */
  const after = slots.length - 1 - last;
  const side = !any ? "all" : after >= slots.length / 2 ? "after" : first >= slots.length / 2 ? "before" : null;
  const words = (
    <>
      {aside && <b className="block font-semibold text-ink">{aside}</b>}
      <span>{any ? unit : slots.some((s) => s.mm == null) ? t("No data for part of these 3 hours") : t("Nothing measurable in these 3 hours")}</span>
    </>
  );

  return (
    <div className={cn("@container flex flex-col text-[0.8125rem] leading-[1.1875rem] text-ink-2", className)}>
      <div className="relative min-h-0 grow border-b border-ink-2">
        <ol className="flex h-full items-end pt-5" aria-label={t("Precipitation over the next three hours")}>
          {slots.map((s, i) => {
            const text = `${clock.format(s.from)}: ${fmt.precip(s.mm)}`;
            return (
              <li key={s.from} title={text} className="relative h-full min-w-0 flex-1 px-[1.5px]">
                <span className="sr-only">{text}</span>
                <span aria-hidden className="absolute inset-x-[1.5px] bottom-0 rounded-t-[2px] bg-(--rain)" style={{ height: `${heights[i]! * 100}%` }} />
                {label.has(i) && (
                  <span aria-hidden className={cn("absolute left-1/2 -translate-x-1/2 pb-0.5 font-semibold tracking-[-0.04em] text-ink tabular", !clear(i) ? tight : !big.has(i) && "@max-[15.5em]:hidden")} style={{ bottom: `${heights[i]! * 100}%` }}>
                    {fmt.precip(s.mm, false)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {side && (
          <p
            className={cn("pointer-events-none absolute bottom-1.5 text-pretty", side === "all" && "inset-x-0")}
            style={side === "after" ? { left: `calc(${((last + 1) / slots.length) * 100}% + 0.75rem)`, right: 0 } : side === "before" ? { left: 0, width: `calc(${(first / slots.length) * 100}% - 0.5rem)` } : undefined}
          >
            {words}
          </p>
        )}
      </div>
      <div aria-hidden className="flex">
        {slots.map((s, i) => {
          const half = new Date(s.from).getMinutes() % 30 === 0;
          const odd = Math.floor((s.from - slots[0]!.from) / (2 * SLOT_MS)) % 2 === 1;
          return (
            <span key={s.from} className="relative h-6 min-w-0 flex-1">
              {half && (
                <>
                  <span className="absolute top-0 left-0 h-1.5 w-px bg-ink-2" />
                  <span className={cn("absolute top-1.5 left-0 whitespace-nowrap tabular", i > 0 && "-translate-x-1/2", odd && tight)}>{shortClock(clock, s.from)}</span>
                </>
              )}
            </span>
          );
        })}
      </div>
      {!side && <p className="mt-1 [&>b]:mr-1.5 [&>b]:inline">{words}</p>}
    </div>
  );
}
