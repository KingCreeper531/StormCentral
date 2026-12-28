"use client";

import { Snowflake } from "lucide-react";
import { useState } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import { useFormat } from "@/hooks/use-format";
import { aboveItsHours, someChance } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { skyName } from "@/lib/weather/hour-row";
import { dayFmtIn } from "@/lib/weather/view";
import { dailyTempRange, middayOf, todayIndex } from "@/lib/weather/day-view";
import { iconName } from "@/lib/weather/wmo";
import { DetailSlot, TAP, tapped, warm, type Tapped } from "../charts/detail-slot";
import { SkyIcon } from "./sky-icon";
import { useSnow, useSnowText } from "./snow-text";

const clampPct = (v: number) => Math.max(0, Math.min(100, v));

/** Low to high on the scale all ten days share; the ring is the temperature now. */
export function RangeBar({ from, width, now, className }: { from: number; width: number; now?: number | null; className?: string }) {
  return (
    <span aria-hidden className={cn("relative block h-[5px] rounded-[3px] bg-surface-3 forced-colors:border", className)}>
      <span className="absolute inset-y-0 rounded-[3px] bg-(--range) forced-colors:bg-[CanvasText]" style={{ left: `${from}%`, width: `${width}%` }} />
      {now != null && <span className="absolute top-1/2 size-[11px] -translate-1/2 rounded-full border-[3px] border-ink bg-surface-1" style={{ left: `${clampPct(now)}%` }} />}
    </span>
  );
}

/**
 * Ten days: in a row when there's room for all of them, in two rows of five
 * when there isn't, and one under the other in a phone or a column. A tap on a
 * day says more about it, right under its row.
 */
export function TenDays({ f, now, stern, warned, className }: { f: Forecast; now: number; /** A warning leads the page: icons without the sun. */ stern?: boolean; /** See `wary` in stage.tsx. */ warned?: boolean; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const start = todayIndex(f, now);
  const days = f.daily.time.map((_, i) => i).slice(start, start + 10);
  // Days past a regional model's range have no temperatures: "—", and no part in the scale.
  const range = dailyTempRange(f, days);
  const min = range?.min ?? 0;
  const span = (range?.max ?? 0) - min || 1;
  const dayFmt = dayFmtIn(f.timezone, { weekday: "short" }, t.locale);
  const current = f.current.temp;
  const snow = useSnow(f, now);
  const snowText = useSnowText();
  /** The day that says more, by its midnight: the days move up when a new one begins. */
  const [open, setOpen] = useState<Tapped | null>(null);
  const [live, setLive] = useState<HTMLElement | null>(null);
  const at = days.findIndex((i) => f.daily.time[i] === open?.time);
  const shown = days[at];

  return (
    <div className={cn("@container", className)}>
      <ul {...warm} onKeyDown={(e) => e.key === "Escape" && setOpen(null)} className="grid grid-cols-[minmax(max-content,3.5rem)_auto_minmax(40px,auto)_minmax(32px,auto)_minmax(0,1fr)_minmax(34px,auto)] @max-[10rem]:grid-cols-[max-content_auto_max-content_max-content_0_max-content] gap-x-[6px] @[38rem]:gap-x-0 @[38rem]:grid-cols-5 @[79rem]:grid-cols-[repeat(var(--days),minmax(0,1fr))]" style={{ "--days": days.length } as React.CSSProperties}>
        {days.map((i, k) => {
          const lo = f.daily.tMin[i] ?? null;
          const hi = f.daily.tMax[i] ?? null;
          const known = lo != null && hi != null;
          const pop = f.daily.precipProbMax[i] ?? 0;
          return (
            <li
              key={i}
              className={cn(
                "group col-span-full grid min-w-0 grid-cols-subgrid border-t border-line text-[0.96875rem] @max-[10rem]:text-[0.875rem] first:border-t-0",
                "@[38rem]:col-span-1 @[38rem]:flex @[38rem]:border-l @[38rem]:text-[0.90625rem] @[38rem]:nth-[-n+5]:border-t-0 @[38rem]:nth-[5n+1]:border-l-0",
                "@[79rem]:border-t-0 @[79rem]:nth-6:border-l",
              )}
            >
              <button
                type="button"
                aria-expanded={shown === i}
                onClick={() => setOpen(shown === i ? null : tapped(f.daily.time[i]!))}
                className={cn(
                  "col-span-full grid min-h-11 min-w-0 grid-cols-subgrid items-center py-1 text-left",
                  "@[38rem]:flex @[38rem]:flex-1 @[38rem]:flex-wrap @[38rem]:gap-x-1.5 @[38rem]:content-start @[38rem]:px-[0.6875rem] @[38rem]:pt-4 @[38rem]:pb-5 @[38rem]:group-nth-[5n+1]:pl-0 @[38rem]:group-nth-[5n]:pr-0",
                  "@[79rem]:group-nth-5:pr-[0.6875rem] @[79rem]:group-nth-6:pl-[0.6875rem]",
                  TAP,
                )}
              >
                <span className="whitespace-nowrap font-semibold text-ink @[38rem]:order-1 @[38rem]:text-[0.9375rem]">{k === 0 ? t("Today") : dayFmt.format(middayOf(f.daily.time[i]!))}</span>
                <SkyIcon name={iconName(f.daily.code[i], true)} stern={stern} size={40} animated={false} label={t(skyName(f.daily.code[i]))} className="-ml-0.5 w-[min(2.25rem,10.5cqi)] shrink-0 max-w-none @[38rem]:order-3 @[38rem]:w-[2.25rem] @[38rem]:-mr-1 @[38rem]:ml-auto" />
                <span className="text-[0.84375rem] font-semibold text-(--rain-text) tabular @max-[10rem]:text-[0.75rem] @[38rem]:order-2 @[38rem]:text-[0.8125rem]">
                  {pop >= someChance(f) ? (
                    <>
                      {pop}%<span className="sr-only"> {t("chance of precipitation")}</span>
                    </>
                  ) : null}
                </span>
                <span aria-hidden className="hidden h-1 basis-full @[38rem]:order-4 @[38rem]:block" />
                <span className="text-right text-ink-2 tabular @[38rem]:order-5 @[38rem]:text-left">
                  <span className="sr-only">{t("Low")} </span>
                  {fmt.temp(lo)}
                </span>
                <RangeBar
                  className="min-w-0 @max-[14rem]:invisible @[38rem]:order-6 @[38rem]:flex-1"
                  from={known ? ((lo - min) / span) * 100 : 0}
                  width={known ? Math.max(4, ((hi - lo) / span) * 100) : 0}
                  now={k === 0 && current != null && range ? ((current - min) / span) * 100 : null}
                />
                <span className="text-right font-semibold text-ink tabular @[38rem]:order-7">
                  <span className="sr-only">{t("High")} </span>
                  {fmt.temp(hi)}
                </span>
                {snow
                  .filter((s) => s.day === i)
                  .map((s) => (
                    <span key="snow" className="col-span-full -mt-0.5 flex items-center gap-1.5 pb-1.5 text-[0.84375rem] leading-[1.125rem] font-semibold text-ink @[38rem]:order-8 @[38rem]:mt-1.5 @[38rem]:basis-full @[38rem]:pb-0 @[38rem]:text-[0.8125rem]">
                      <Snowflake className="size-3.5 shrink-0 text-(--rain-text)" aria-hidden />
                      {snowText(s)}
                    </span>
                  ))}
              </button>
            </li>
          );
        })}
        {shown != null && (
          // Last in the list, and by its row right under the day: the other days find their places around it.
          <li className="col-span-full min-h-[7rem] [grid-row:var(--r1)] border-t border-line @[38rem]:[grid-row:var(--r5)] @[79rem]:[grid-row:2]" style={{ "--r1": at + 2, "--r5": Math.floor(at / 5) + 2 } as React.CSSProperties}>
            <DetailSlot f={f} now={now} of="day" i={shown} live={live} tap={open!.tap} stern={stern} warned={warned} />
          </li>
        )}
      </ul>
      <p ref={setLive} aria-live="polite" className="sr-only" />
      {snow.some((s) => !s.named) && <p className="pt-1 pb-3 note">{t("Snow amounts are hard to forecast: most of the time it ends up in this range.")}</p>}
      {aboveItsHours(f, now) && <p className="pt-1 pb-3 note">{t("A day's chance is for any time that day, so it can be higher than any single hour's.")}</p>}
    </div>
  );
}
