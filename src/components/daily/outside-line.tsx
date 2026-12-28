"use client";

import { Snowflake, ThermometerSnowflake, ThermometerSun, Wind } from "lucide-react";
import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { COLD_ALERT, frostbiteSpell, officially } from "@/lib/cold";
import { HEAT_ALERT, heatSpell } from "@/lib/heat";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { stationText } from "@/lib/canada-station";
import { cn } from "@/lib/utils";
import { icyUntil } from "@/lib/weather/icy-roads";
import { atHour, oneStop } from "@/lib/weather/say-time";
import { hourSpan } from "@/lib/weather/say-hours";
import { formatters, type UnitPrefs, WIND_LABEL } from "@/lib/weather/units";
import { dayFmtIn } from "@/lib/weather/view";
import { middayOf, todayIndex } from "@/lib/weather/day-view";
import { WIND_ALERT, windToday } from "@/lib/wind-today";
import type { OutsideProps } from "./outside-when-needed";

/** From the same file as the rest of what a page needs only at times: more of them would cut the first load into more pieces, and those pack worse. */
export { RainTotalLine } from "./rain-total-line";
export { RiskLine } from "./risk-line";

/**
 * The danger often outlasts the forecast's: last winter by two hours or more on 40 % of 47 mornings. So its end is said
 * loosely, and at least this long after the forecast's (then 9 of the 47): too late is the harmless side.
 */
const LONGER_S = 2 * 3600;
/** A weekday further ahead than this would be taken for this week's: in Utqiagvik "until Thursday night", said on a Thursday, for the next one. */
const NAMED_DAYS = 5;

/** " this morning", ", until around noon", ", from 6 PM until tomorrow morning", ", until Friday evening", ", for days to come"; or "" when the forecast ends before the cold, too soon to say so. */
export function coldWhen(f: Forecast, now: number, { from, to }: { from: number; to: number }, t: Translator): string {
  const end = to / 1000 + LONGER_S;
  const today = todayIndex(f, now);
  const days = f.daily.time;
  let day = today;
  while (days[day + 1] != null && days[day + 1]! < end) day++;
  const hour = (end - days[day]!) / 3600;
  const later = from > now;
  let until: string;
  const next = f.hourly.time.indexOf(to / 1000);
  const open = next < 0 || f.hourly.temp[next] == null || f.hourly.wind10[next] == null;
  if (day - today > NAMED_DAYS || (open && day - today >= 2)) until = t("for days to come");
  else if (open) return later ? `, ${t("from {time}", { time: atHour(f.timezone, from, t) })}` : "";
  else if (day === today) {
    if (hour <= 11 && !later) return ` ${t("this morning")}`;
    until = hour <= 12 ? t("until around noon") : hour <= 18 ? t("until this evening") : t("until around midnight");
  } else if (day === today + 1) until = hour <= 9 ? t("until tomorrow morning") : hour <= 12 ? t("until around noon tomorrow") : hour <= 18 ? t("until tomorrow evening") : t("until tomorrow night");
  else {
    const vars = { day: dayFmtIn(f.timezone, { weekday: "long" }, t.locale).format(middayOf(days[day]!)) };
    until = hour <= 9 ? t("until {day} morning", vars) : hour <= 12 ? t("until around noon on {day}", vars) : hour <= 18 ? t("until {day} evening", vars) : t("until {day} night", vars);
  }
  return `, ${later ? t("from {time} {until}", { time: atHour(f.timezone, from, t), until }) : until}`;
}

export interface OutsideText {
  kind: "cold" | "heat" | "wind" | "ice";
  title: string;
  detail: string;
  /** The figures, for those who know them. */
  more?: string;
}

const ICON = { cold: ThermometerSnowflake, heat: ThermometerSun, wind: Wind, ice: Snowflake };

/** What there is to say about the cold or the heat of the coming hours, or null, also where an official alert says it. */
function coldOrHeat(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText | null {
  const cold = frostbiteSpell(f, now);
  if (cold && !officially(alerts, COLD_ALERT, cold)) {
    const vars = { n: cold.worst, when: coldWhen(f, now, cold, t) };
    return {
      kind: "cold",
      title: oneStop(cold.even ? t("Bare skin can freeze in {n} minutes{when}.", vars) : t("Bare skin can freeze in as little as {n} minutes{when}.", vars)),
      detail: t("Sooner for children and older people, and in wet clothes."),
    };
  }
  const heat = heatSpell(f, now);
  if (heat && !officially(alerts, HEAT_ALERT, heat)) {
    const { temp } = formatters(units);
    return {
      kind: "heat",
      title: oneStop(t("Hard work and sport in the sun are dangerous {when}.", { when: heat.from <= now ? t("until about {time}", { time: atHour(f.timezone, heat.to, t) }) : hourSpan(f.timezone, heat.from, heat.to, t, { from: true }) })),
      detail: t("Drink, rest in the shade, start early or late."),
      more: t("Military black flag: wet-bulb globe temperature up to {sun} in the sun, {shade} in the shade.", { sun: temp(heat.sun), shade: temp(heat.shade) }),
    };
  }
  return null;
}

/**
 * Everything there is to say, the most dangerous first: the cold or the heat leads the wind, unless that is the stronger
 * of its two steps (gusts of 60 mph in the forecast) and skin doesn't freeze within ten minutes. The other follows, and
 * ice on the roads leads them all.
 */
export function outsideTexts(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText[] {
  const until = icyUntil(f, now);
  const ice: OutsideText[] = until == null ? [] : [{ kind: "ice", title: t("Roads may still be icy."), detail: t("The forecast had freezing rain until about {time}, and it's still near freezing.", { time: atHour(f.timezone, until, t) }) }];
  return [...ice, ...weatherTexts(f, now, alerts, t, units)];
}

function weatherTexts(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText[] {
  const first = coldOrHeat(f, now, alerts, t, units);
  const wind = windToday(f, now, units.wind);
  if (!wind || officially(alerts, WIND_ALERT, wind)) return first ? [first] : [];
  const blows: OutsideText = {
    kind: "wind",
    title: t(wind.tonight ? "Expect gusts over {speed} tonight." : "Expect gusts over {speed} today.", { speed: `${wind.over}\u00a0${WIND_LABEL[units.wind]}` }),
    detail: t("Bring in or tie down what could blow away, and be careful under trees."),
  };
  if (!first) return [blows];
  const fast = first.kind === "cold" && frostbiteSpell(f, now)!.worst <= 10;
  return wind.stronger && !fast ? [blows, first] : [first, blows];
}

/** What falls at the nearest Canadian station (lib/canada-station), and the line below it. */
export function OutsideLine(props: OutsideProps) {
  const { f, now } = props;
  const { station } = f.current;
  const t = useT();
  const { units } = useFormat();
  return (
    <>
      {station && <p className={cn("text-base leading-[1.3125rem] text-ink", props.className)}>{stationText(station, { t, units, zone: f.timezone, now })}</p>}
      <DangerLine {...props} />
    </>
  );
}

/** One line where Daily talks about today, only when it matters. None without an answer about the place's warnings, as with the snow. */
function DangerLine({ f, now, className }: OutsideProps) {
  const t = useT();
  const { units } = useFormat();
  const local = useLocalAlerts();
  const { here } = useKnownAlerts(local);
  const [text, ...others] = local.data ? outsideTexts(f, now, here, t, units) : [];
  if (!text) return null;
  const Icon = ICON[text.kind];
  return (
    <div className={cn("flex items-start gap-2 text-ink", className)}>
      <Icon className="mt-px size-[1.125rem] shrink-0" aria-hidden />
      <p className="min-w-0">
        <b className="block text-base leading-[1.3125rem] font-semibold">{text.title}</b>
        <span className="block text-[0.84375rem] leading-[1.1875rem] text-ink-2">{text.detail}</span>
        {text.more && <span className="mt-0.5 block text-xs text-ink-2">{text.more}</span>}
        {others.map((o) => (
          <span key={o.kind} className="mt-1 block text-[0.9375rem] leading-5 font-medium">
            {o.title}
          </span>
        ))}
      </p>
    </div>
  );
}
