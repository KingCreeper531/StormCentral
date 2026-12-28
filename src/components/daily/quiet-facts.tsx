"use client";

import { Leaf, Sun, Umbrella, Wind } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import { compassPoint } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { daylight, sunAllDayText } from "@/lib/weather/daylight-panel";
import { nextSun } from "@/lib/weather/next-sun";
import { airLine, sunLine, windLine, type FactLine } from "@/lib/weather/facts";
import { isLittle } from "@/lib/weather/rain-to-come";
import { oneStop } from "@/lib/weather/say-time";
import { nextRain, rainHeading, type Say } from "@/lib/weather/sentences";
import { clockIn } from "@/lib/weather/view";
import { todayIndex } from "@/lib/weather/day-view";
import { ForecastSource } from "./forecast-source";
import { RiskLine } from "./outside-when-needed";

/** Wind, sun, rain and air for the rest of the day, each with its short answer first. */
export function QuietFacts({ f, air, airFailed, now, say, className }: { f: Forecast; now: number; say: Say; className?: string; air: AirQuality | undefined; airFailed: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const c = f.current;
  const d = todayIndex(f, now);
  const sun = nextSun(f, now);
  const uv = f.daily.uvMax[d];
  const rain = nextRain(f, say);
  const soon = rainHeading(f, say);
  const [sum, chance] = [f.daily.precipSum[d], f.daily.precipProbMax[d]];
  const allDay = sunAllDayText(f.daily.daylight?.[d], t);
  // Environment Canada says how likely, not how much: there a small chance alone would promise dry weather.
  const nothing = say.noDry && !rain && !soon && (sum == null ? chance != null : isLittle(sum)) && (chance ?? 0) < 50;
  const facts: [typeof Wind, FactLine][] = [
    [
      Wind,
      windLine(f, say) ?? {
        title: t("Wind {speed} {dir}", { speed: fmt.wind(c.windSpeed), dir: c.windDir != null ? t(compassPoint(c.windDir)) : "" }).trim(),
        detail: c.windGust != null ? t("Gusts {wind}", { wind: fmt.wind(c.windGust) }) : "",
      },
    ],
    [
      Sun,
      sunLine(f, say) ??
        (allDay
          ? { title: allDay, detail: "" }
          : sun
          ? { title: t(sun.up ? "Sunrise {time}" : "Sunset {time}", { time: clockIn(f.timezone, sun.ms, t.locale) }), detail: daylight(f.daily.sunrise[d], f.daily.sunset[d], t) ?? "" }
          : { title: t("UV index"), detail: uv != null ? t("Max {n} today", { n: Math.round(uv) }) : t("No data") }),
    ],
    [
      Umbrella,
      rain
        ? { title: rain.title, detail: rain.detail ?? "" }
        : soon
          ? { title: soon.title, detail: oneStop([soon.starts, soon.over].filter(Boolean).join(". ")) }
          : { title: t("Precipitation today"), detail: [sum != null && fmt.precip(sum), chance != null && t("{pct} chance", { pct: fmt.percent(chance) })].filter(Boolean).join(", ") || t("No data") },
    ],
    [Leaf, airLine(air, say) ?? { title: t("Air quality"), detail: air || airFailed ? t("No data") : t("Loading…") }],
  ];
  return (
    <section aria-label={t("The rest of today")} className={cn("@container min-w-0", className)}>
      <ul className="@[44rem]:grid @[44rem]:grid-cols-2 @[44rem]:gap-x-10 @[70rem]:grid-cols-4">
        {facts.filter(([Icon]) => !(nothing && Icon === Umbrella)).map(([Icon, { title, detail }], i) => (
          <li key={i} className="grid min-h-[2.9375rem] grid-cols-[1.375rem_minmax(0,1fr)] items-center gap-3 border-t border-line py-1 first:border-t-0 @[44rem]:nth-2:border-t-0 @[70rem]:border-t-0">
            <Icon className="size-[1.3125rem] text-ink-2" aria-hidden />
            <p>
              <b className="block text-[0.9375rem] leading-5 font-semibold text-ink">{title}</b>
              {detail && <span className="block text-[0.84375rem] leading-[1.0625rem] text-ink-2">{detail}</span>}
              {Icon === Umbrella && <RiskLine f={f} at={rain?.thunder} today={false} className="block text-[0.84375rem] leading-[1.0625rem] text-ink-2" />}
            </p>
          </li>
        ))}
      </ul>
      <ForecastSource f={f} now={now} className="mt-1" />
    </section>
  );
}
