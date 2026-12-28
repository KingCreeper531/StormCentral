"use client";

import { Thermometer } from "lucide-react";
import { useClimate, useRecentPrecip } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import type { ClimateTable } from "@/lib/climate";
import { isoDateIn, normalPrecipOver, normalPrecipToDate, slotOf } from "@/lib/climate-normals";
import { rainTotals } from "@/lib/rainfall";
import { cn } from "@/lib/utils";
import { dayFmtIn } from "@/lib/weather/view";
import { middayOf, todayIndex } from "@/lib/weather/day-view";
import { Skeleton } from "../ui/misc";
import { Chapter, Fact, FACTS, Folds, type PanelProps } from "./chapter";

function headline(diffC: number | null, unit: "F" | "C", t: Translator) {
  if (diffC == null) return null;
  const d = Math.abs(unit === "F" ? (diffC * 9) / 5 : diffC);
  if (d < 2) return t("Today is close to normal for the date");
  const unusual = d >= (unit === "F" ? 15 : 8);
  const template =
    diffC > 0
      ? unusual
        ? "Today is {d}° warmer than normal, well out of the ordinary"
        : "Today is {d}° warmer than normal"
      : unusual
        ? "Today is {d}° cooler than normal, well out of the ordinary"
        : "Today is {d}° cooler than normal";
  return t(template, { d: Math.round(d) });
}

/** Departure of each day's forecast high from normal, as up/down bars. */
function DepartureStrip({ f, c, now }: { f: Forecast; c: ClimateTable; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const di = todayIndex(f, now);
  const dayFmt = dayFmtIn(f.timezone, { weekday: "short" }, t.locale);
  const days = [];
  for (let i = di; i < Math.min(f.daily.time.length, di + 7); i++) {
    const time = middayOf(f.daily.time[i]!);
    const hi = f.daily.tMax[i];
    const normal = c.hi[slotOf(isoDateIn(time, f.timezone))];
    days.push({ t: time, diff: hi != null && normal != null ? hi - normal : null, today: i === di });
  }
  const up = Math.max(0, ...days.map((d) => d.diff ?? 0));
  const down = Math.max(0, ...days.map((d) => -(d.diff ?? 0)));
  const span = Math.max(4, up + down);
  return (
    <ol className="mt-5 flex flex-wrap gap-y-3 text-[0.8125rem] leading-[1.125rem]" aria-label={t("Forecast highs compared with normal, next 7 days")}>
      {days.map((d) => {
        const h = d.diff == null ? 0 : Math.max(0.03, Math.abs(d.diff) / span);
        return (
          <li key={d.t} className="flex min-w-min flex-1 flex-col items-center text-center">
            {/* Over the line: warmer than normal; under it: cooler. The line is where the days need it. */}
            <div className="relative h-14 w-full" aria-hidden>
              <span className="absolute inset-x-0 h-px bg-line-strong" style={{ top: `${(up / span) * 100}%` }} />
              {d.diff != null && (
                <span
                  className={cn("absolute left-1/2 w-[1.625rem] -translate-x-1/2 rounded-[2px]", d.diff >= 0 ? "bg-(--warm)" : "bg-(--rain)")}
                  style={d.diff >= 0 ? { bottom: `${(1 - up / span) * 100}%`, height: `${h * 100}%` } : { top: `${(up / span) * 100}%`, height: `${h * 100}%` }}
                />
              )}
            </div>
            <span className={cn("mt-1.5 max-w-full truncate", d.today ? "text-ink" : "text-ink-2")}>{d.today ? t("Today") : dayFmt.format(d.t)}</span>
            <span className="font-semibold text-ink tabular">{fmt.tempDelta(d.diff)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * How today compares with the climate: departure from normal, the records
 * for the date, this month's rain against normal and the week ahead.
 */
export function ClimatePanel({ f, now, className, fold }: PanelProps & { f: Forecast; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const unit = fmt.units.temp;
  const q = useClimate();
  const recent = useRecentPrecip();
  const c = q.data;
  if (q.isError && !c) return null;
  if (!c)
    return (
      <Chapter name={t("Compared with normal")} aria-busy="true" className={className} fold={fold} icon={Thermometer} line={t("Loading…")}>
        <div className="grid grid-cols-2 gap-4 @min-[26rem]:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
        <Skeleton className="mt-5 h-24" />
      </Chapter>
    );

  const di = todayIndex(f, now);
  const iso = isoDateIn(now, f.timezone);
  const s = slotOf(iso);
  const hi = f.daily.tMax[di] ?? null;
  const lo = f.daily.tMin[di] ?? null;
  const nHi = c.hi[s] ?? null;
  const nLo = c.lo[s] ?? null;
  const rHi = c.recHi[s] ?? null;
  const rLo = c.recLo[s] ?? null;
  const diff = hi != null && nHi != null ? hi - nHi : null;
  const nearHi = hi != null && rHi != null && hi >= rHi - 1;
  const nearLo = lo != null && rLo != null && lo <= rLo + 1;
  const dateLabel = dayFmtIn(f.timezone, { month: "long", day: "numeric" }, t.locale).format(now);

  const totals = recent.data ? rainTotals(recent.data, now) : null;
  const normalMonth = normalPrecipToDate(c, iso);
  const normal30 = normalPrecipOver(c, iso, 30);
  const pct = (v: number | null | undefined, n: number | null | undefined) => (v != null && n != null && n > 0.5 ? Math.round((v / n) * 100) : null);
  const monthPct = pct(totals?.monthToDate, normalMonth?.toDate);
  const d30Pct = pct(totals?.last30d, normal30);
  const monthName = dayFmtIn(f.timezone, { month: "long" }, t.locale).format(now);
  // A station can have records and no normals, as in Cancún.
  const hasNormals = c.hi.some((v) => v != null) || c.lo.some((v) => v != null);
  const norm = (value: string) => (hasNormals ? t("Normal {value}", { value }) : undefined);
  const words = headline(diff, unit, t);
  /** "April rain 0.50 in, 19% of normal." */
  const amount = (label: string, mm: number | null | undefined, p: number | null) => `${label} ${fmt.precip(mm)}${p != null ? `, ${t("{pct}% of normal", { pct: p })}` : ""}.`;

  return (
    <Chapter
      name={t("Compared with normal")}
      title={words ?? undefined}
      subtitle={dateLabel}
      className={className}
      fold={fold}
      icon={Thermometer}
      line={hi != null && nHi != null ? t("High {temp}, normal {normal} for {date}", { temp: fmt.temp(hi), normal: fmt.temp(nHi), date: dateLabel }) : t("Normals unavailable for today")}
    >
      {!words && <p className="mb-3 text-[0.90625rem] text-ink-2">{t("Normals unavailable for today")}</p>}
      {(nearHi || nearLo) && (
        <p className="mb-3 flex items-center gap-2 text-[0.90625rem] leading-5 font-semibold text-ink">
          <span aria-hidden className="size-2.5 shrink-0 rounded-[2px] bg-caution" />
          {t(
            nearHi
              ? hi! >= rHi!
                ? "Forecast high beats the record for the date"
                : "Forecast high is near the record"
              : lo! <= rLo!
                ? "Forecast low beats the record for the date"
                : "Forecast low is near the record",
          )}
        </p>
      )}
      <div className="@container">
        <div className={cn(FACTS, "@min-[22rem]:*:basis-[calc(25%-0.8rem)]")}>
          <Fact label={t("High")} value={fmt.temp(hi)} sub={norm(fmt.temp(nHi))} />
          <Fact label={t("Low")} value={fmt.temp(lo)} sub={norm(fmt.temp(nLo))} />
          <Fact label={t("Record high")} value={fmt.temp(rHi)} sub={c.recHiYear[s] ?? undefined} />
          <Fact label={t("Record low")} value={fmt.temp(rLo)} sub={c.recLoYear[s] ?? undefined} />
        </div>
      </div>

      {hasNormals && <DepartureStrip f={f} c={c} now={now} />}

      {totals && normalMonth && (
        <p className="note mt-3">
          {amount(t("{month} rain", { month: monthName }), totals.monthToDate, monthPct)} {amount(t("Last 30 days"), totals.last30d, d30Pct)}
        </p>
      )}
      <Folds
        className="mt-3"
        items={[
          {
            id: "normals",
            label: hasNormals ? t("Normals and source") : t("Source"),
            body: (
              <div className="note space-y-1.5">
                {normalMonth && (
                  <p>
                    {t("Normal rain in {month}: {toDate} by today, {total} for the month.", { month: monthName, toDate: fmt.precip(normalMonth.toDate), total: fmt.precip(normalMonth.month) })}{" "}
                    {t("Normal for the last 30 days: {amount}.", { amount: fmt.precip(normal30) })}
                  </p>
                )}
                <p>
                  {t(
                    !hasNormals
                      ? c.distanceKm >= 15
                        ? "Records since {since} for {station} ({distance} away), from NOAA ACIS. It has no normals."
                        : "Records since {since} for {station}, from NOAA ACIS. It has no normals."
                      : c.distanceKm >= 15
                      ? "Official {from}–{to} normals and records since {since} for {station} ({distance} away), from NOAA ACIS."
                      : "Official {from}–{to} normals and records since {since} for {station}, from NOAA ACIS.",
                    { from: c.normalYears[0], to: c.normalYears[1], since: c.recordYears[0], station: c.station, distance: fmt.distanceKm(c.distanceKm) },
                  )}
                </p>
              </div>
            ),
          },
        ]}
      />
    </Chapter>
  );
}
