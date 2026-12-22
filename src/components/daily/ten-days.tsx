"use client";

import type { Forecast } from "@/lib/api/open-meteo";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { dailyTempRange, dayFmtIn, todayIndex } from "@/lib/weather/view";
import { describeCode, iconName } from "@/lib/weather/wmo";
import { WeatherIcon } from "../ui/weather-icon";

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
 * when there isn't, and one under the other in a phone or a column.
 */
export function TenDays({ f, now, className }: { f: Forecast; now: number; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const start = todayIndex(f, now);
  const days = f.daily.time.map((_, i) => i).slice(start, start + 10);
  // Days past a regional model's range have no temperatures: "—", and no part in the scale.
  const range = dailyTempRange(f, days);
  const min = range?.min ?? 0;
  const span = (range?.max ?? 0) - min || 1;
  const dayFmt = dayFmtIn(f.timezone, { weekday: "short" }, t.locale);
  const longFmt = dayFmtIn(f.timezone, { weekday: "long", month: "long", day: "numeric" }, t.locale);
  const current = f.current.temp;

  return (
    <div className={cn("@container", className)}>
      <ul className="grid grid-cols-1 @[40rem]:grid-cols-5 @[79rem]:grid-cols-10">
        {days.map((i, k) => {
          const lo = f.daily.tMin[i] ?? null;
          const hi = f.daily.tMax[i] ?? null;
          const known = lo != null && hi != null;
          const pop = f.daily.precipProbMax[i] ?? 0;
          return (
            <li
              key={i}
              title={longFmt.format(f.daily.time[i]! * 1000)}
              className={cn(
                "grid min-h-11 min-w-0 grid-cols-[minmax(3.25rem,auto)_2.25rem_2.5rem_minmax(2rem,auto)_minmax(0,1fr)_2.125rem] items-center gap-x-1.5 border-t border-line py-1 text-[0.96875rem] first:border-t-0",
                "@[40rem]:flex @[40rem]:flex-wrap @[40rem]:content-start @[40rem]:border-l @[40rem]:px-[0.6875rem] @[40rem]:pt-4 @[40rem]:pb-5 @[40rem]:text-[0.90625rem] @[40rem]:nth-[-n+5]:border-t-0 @[40rem]:nth-[5n+1]:border-l-0 @[40rem]:nth-[5n+1]:pl-0 @[40rem]:nth-[5n]:pr-0",
                "@[79rem]:border-t-0 @[79rem]:nth-[5n+1]:border-l @[79rem]:nth-[5n+1]:pl-[0.6875rem] @[79rem]:nth-[5n]:pr-[0.6875rem] @[79rem]:first:border-l-0 @[79rem]:first:pl-0 @[79rem]:last:pr-0",
              )}
            >
              <span className="truncate text-[0.96875rem] font-semibold text-ink @[40rem]:order-1 @[40rem]:text-[0.9375rem]">{k === 0 ? t("Today") : dayFmt.format(f.daily.time[i]! * 1000)}</span>
              <WeatherIcon name={iconName(f.daily.code[i], true)} size={40} fluid animated={false} label={t(describeCode(f.daily.code[i]).label)} className="-ml-0.5 w-[2.25rem] @[40rem]:order-3 @[40rem]:-mr-1 @[40rem]:ml-auto" />
              <span className="text-[0.84375rem] font-semibold text-(--rain) tabular @[40rem]:order-2 @[40rem]:text-[0.8125rem]">
                {pop >= 20 ? (
                  <>
                    {pop}%<span className="sr-only"> {t("chance of precipitation")}</span>
                  </>
                ) : null}
              </span>
              <span aria-hidden className="hidden h-1 basis-full @[40rem]:order-4 @[40rem]:block" />
              <span className="text-right text-ink-2 tabular @[40rem]:order-5 @[40rem]:text-left">
                <span className="sr-only">{t("Low")} </span>
                {fmt.temp(lo)}
              </span>
              <RangeBar
                className="min-w-0 @[40rem]:order-6 @[40rem]:flex-1"
                from={known ? ((lo - min) / span) * 100 : 0}
                width={known ? Math.max(4, ((hi - lo) / span) * 100) : 0}
                now={k === 0 && current != null && range ? ((current - min) / span) * 100 : null}
              />
              <span className="text-right font-semibold text-ink tabular @[40rem]:order-7">
                <span className="sr-only">{t("High")} </span>
                {fmt.temp(hi)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
