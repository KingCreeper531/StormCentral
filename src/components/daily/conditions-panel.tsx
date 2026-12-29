"use client";

import { useContext } from "react";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import { useFormat } from "@/hooks/use-format";
import { isCanadianZone, isMexicanZone } from "@/lib/canada";
import { NO_CHANCE } from "@/lib/day-chance";
import { compassPoint } from "@/lib/geo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { usAqiCategory } from "@/lib/science/air";
import { tendencyAt } from "@/lib/science/pressure";
import { snowIn, snowsNow } from "@/lib/snow";
import { cn } from "@/lib/utils";
import { isLittle, rainToCome } from "@/lib/weather/rain-to-come";
import { currentHourIndex, dayFmtIn } from "@/lib/weather/view";
import { middayOf, todayIndex } from "@/lib/weather/day-view";
import { WindCompass } from "../ui/dials";
import { Fact, FACTS, Unit } from "./chapter";
import { Doubt } from "./doubt";
import { SECTION_TITLE } from "../ui/section-title";

/** WHO / EPA UV index categories with their standard colours (data colouring). */
const UV_SCALE: { max: number; label: string; color: string }[] = [
  { max: 3, label: "Low", color: "#4eb400" },
  { max: 6, label: "Moderate", color: "#f7e400" },
  { max: 8, label: "High", color: "#f85900" },
  { max: 11, label: "Very high", color: "#d8001d" },
  { max: Number.POSITIVE_INFINITY, label: "Extreme", color: "#6b49c8" },
];

/** By the whole number that is shown beside it, as the index is defined: 7.6 reads 8, very high. */
function uvCategory(uv: number) {
  const n = Math.round(uv);
  return UV_SCALE.find((c) => n < c.max) ?? UV_SCALE[UV_SCALE.length - 1]!;
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** UV category in the display language: the lowercase level ids ("very high") read as sentence case. */
const uvLabel = (label: string, t: Translator) => sentence(t(label.toLowerCase()));

const Swatch = ({ color }: { color: string }) => <span className="mr-1.5 inline-block size-2 rounded-[2px] align-[0.05em]" style={{ background: color }} aria-hidden />;

/** The largest gust in what's left of the day. */
function peakGust(f: Forecast, now: number): number | null {
  const end = (f.daily.time[todayIndex(f, now) + 1] ?? Infinity) * 1000;
  const left = f.hourly.time.flatMap((s, i) => (s * 1000 > now && s * 1000 <= end ? [f.hourly.gust10[i]] : [])).filter((v): v is number => v != null);
  return left.length ? Math.max(...left, f.current.windGust ?? 0) : null;
}

/** Conditions now: the wind on its dial, then one figure beside the other as wide as there is room, else in two columns. */
export function ConditionsPanel({ f, air, now, feels, strip, className }: {
  f: Forecast;
  air: AirQuality | undefined;
  now: number;
  /** Add "Feels like": the page doesn't say it anywhere else. */
  feels?: boolean;
  /** Across the whole page, where the row needs no heading of its own. */
  strip?: boolean;
  className?: string;
}) {
  const t = useT();
  const fmt = useFormat();
  const i = currentHourIndex(f, now);
  const d = todayIndex(f, now);
  const c = f.current;
  const tendency = tendencyAt(f.hourly.pressureMsl, i);
  const uv = f.hourly.uv[i] ?? null;
  const uvMax = f.daily.uvMax[d];
  const ai = air ? air.hourly.time.findIndex((s) => s * 1000 > now - 3_600_000) : -1;
  const aqi = ai >= 0 ? air!.hourly.usAqi[ai] : null;
  const cat = usAqiCategory(aqi);
  const scale = t(isCanadianZone(f.timezone) || isMexicanZone(f.timezone) ? "US scale, 0 to 500" : "US AQI");
  const longCat = !!cat && cat.label.length > 10;
  const from = c.windDir != null ? t(compassPoint(c.windDir)) : null;
  const peak = peakGust(f, now);
  const gusts = c.windGust == null ? null : fmt.wind(c.windGust);
  const toCome = rainToCome(f, now);
  const total = f.daily.precipSum[d];
  const chance = f.daily.precipProbMax[d];
  // Environment Canada says how likely, not how much.
  const onlyChance = toCome == null && total == null && chance != null;
  /** Under a warning that the forecast may have missed: the chance without the amount. */
  const unsaid = useContext(Doubt) != null && (onlyChance || isLittle(toCome ?? total));
  const nextDay = f.daily.time[d + 1];
  const later = f.daily.precipSum[d + 1];
  /** With a small chance too, only what tomorrow brings is left to say. */
  const onlyNext = unsaid && (chance ?? 0) < 50;
  // "0.40 in" of melted snow reads like less than half an inch of snow. Said once: with today's figure, or with tomorrow's when only that one is snow.
  const snowy = snowsNow(f) || (nextDay != null && snowIn(f, now, nextDay * 1000));
  const nextSnows = nextDay != null && snowIn(f, nextDay * 1000, (f.daily.time[d + 2] ?? nextDay + 86_400) * 1000);
  /** An amount, "as water" when it's snow; not beside a nothing. */
  const amount = (mm: number | null | undefined, snows: boolean, unit = true) => `${fmt.precip(mm, unit)}${snows && fmt.precip(mm, false) !== fmt.precip(0, false) ? ` ${t("as water")}` : ""}`;
  const snowNext = !snowy && nextSnows;
  const tomorrow = nextDay != null && later != null && !(unsaid && isLittle(later)) ? `${amount(later, snowNext, false)} ${dayFmtIn(f.timezone, { weekday: "short" }, t.locale).format(middayOf(nextDay))}` : null;
  const frozen = f.hourly.time.some((s, k) => s * 1000 > now && nextDay != null && s <= nextDay && (f.hourly.temp[k] ?? 99) <= 2);
  const cell = "@min-[66rem]:border-l @min-[66rem]:border-line @min-[66rem]:px-3.5";
  const dew = f.hourly.dewPoint[i] == null ? null : t("Dew point {temp}", { temp: fmt.temp(f.hourly.dewPoint[i]) });
  const visibility = f.hourly.visibility[i];

  return (
    <section aria-label={t("Conditions")} className={cn("page-section md:pt-6! md:pb-[1.625rem]!", className)}>
      <h2 className={cn(SECTION_TITLE, "mb-3 md:mb-4", strip && "xl:sr-only")}>{t("Conditions now")}</h2>
      <div className="@container">
        <div className={cn(FACTS, "gap-y-4 @min-[34rem]:*:basis-[calc(25%-0.8rem)] @min-[66rem]:gap-x-0 @min-[66rem]:*:basis-[12.3%]")}>
          <div className="flex items-center gap-4 basis-full! @min-[34rem]:basis-[calc(50%-0.55rem)]! @min-[66rem]:basis-[25.9%]! @min-[66rem]:pr-3.5">
            <WindCompass plain dirDeg={c.windDir} size={84} label={from ? t("Wind from {dir}", { dir: from }) : t("Wind direction unknown")} />
            <Fact
              label={from ? t("Wind from {dir}", { dir: from }) : t("Wind")}
              value={fmt.wind(c.windSpeed)}
              sub={gusts == null ? undefined : peak != null && fmt.wind(peak) !== gusts ? t("Gusts {now} now, peak {peak} today", { now: fmt.wind(c.windGust, false), peak: fmt.wind(peak, false) }) : t("Gusts {wind}", { wind: gusts })}
            />
          </div>
          <Fact className={cell} label={t("Humidity")} value={fmt.percent(c.rh)} sub={
              feels && c.feelsLike != null ? (
                <>
                  {dew && <span className="inline-block">{dew},</span>} <span className="inline-block">{t("feels like {temp}", { temp: fmt.temp(c.feelsLike) })}</span>
                </>
              ) : (
                (dew ?? undefined)
              )
            } />
          <Fact
            className={cell}
            label={t("Pressure")}
            value={<Unit>{fmt.pressure(c.pressureMsl)}</Unit>}
            sub={tendency ? `${sentence(t(tendency.term))}, ${t("{delta} in 3 h", { delta: fmt.pressureDelta(tendency.delta3h) })}` : undefined}
          />
          {(uv != null || uvMax != null) && <Fact
            className={cell}
            label={t("UV index")}
            value={uv != null ? `${Math.round(uv)} ${uvLabel(uvCategory(uv).label, t)}` : "—"}
            sub={
              uvMax != null ? (
                <>
                  <Swatch color={uvCategory(uvMax).color} />
                  {t("Max {n} today", { n: Math.round(uvMax) })}
                </>
              ) : undefined
            }
          />}
          {(visibility != null || c.cloud != null) && <Fact className={cell} label={t("Visibility")} value={fmt.visibility(visibility)} sub={c.cloud == null ? undefined : t("Cloud cover {pct}", { pct: fmt.percent(c.cloud) })} />}
          <Fact
            className={cell}
            label={t("Air quality")}
            value={aqi != null ? `${Math.round(aqi)}${cat && !longCat ? ` ${t(cat.label)}` : ""}` : "—"}
            sub={
              cat ? (
                <>
                  <Swatch color={cat.color} />
                  {longCat ? `${t(cat.label)}, ${scale}` : scale}
                </>
              ) : (
                t("No data")
              )
            }
          />
          {!(onlyNext && (later == null || isLittle(later))) && <Fact
            className={cn(cell, "@min-[66rem]:pr-0")}
            label={onlyNext ? t("Precipitation tomorrow") : onlyChance ? t("Chance of precipitation today") : toCome == null ? t("Precipitation today") : frozen || snowsNow(f) ? t("Rain or snow still to come") : t("Rain still to come")}
            value={onlyNext ? amount(later, nextSnows) : onlyChance ? fmt.percent(chance) : unsaid ? t("{pct} chance", { pct: fmt.percent(chance) }) : amount(toCome ?? total, snowy)}
            sub={[
              chance != null && chance >= NO_CHANCE && !unsaid && !onlyChance ? t("{pct} chance", { pct: fmt.percent(chance) }) : null,
              toCome != null && !unsaid && fmt.precip(toCome) !== fmt.precip(total) ? t("{amount} all day", { amount: fmt.precip(total) }) : null,
              onlyNext ? null : tomorrow,
            ]
              .filter(Boolean)
              .join(", ")}
          />}
        </div>
      </div>
    </section>
  );
}
