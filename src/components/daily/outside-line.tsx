"use client";

import { ThermometerSnowflake, ThermometerSun } from "lucide-react";
import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { COLD_ALERT, frostbiteSpell, officially } from "@/lib/cold";
import { HEAT_ALERT, heatSpell } from "@/lib/heat";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { atHour, hourSpan, oneStop } from "@/lib/weather/say-time";
import { formatters, type UnitPrefs } from "@/lib/weather/units";
import { dayFmtIn, middayOf, todayIndex } from "@/lib/weather/view";
import type { OutsideProps } from "./outside-when-needed";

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
  kind: "cold" | "heat";
  title: string;
  detail: string;
  /** The figures, for those who know them. */
  more?: string;
}

/** What there is to say about the cold or the heat of the coming hours, or null, also where an official alert says it. */
export function outsideText(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText | null {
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

/** One line where Daily talks about today, only when it matters. None without an answer about the place's warnings, as with the snow. */
export function OutsideLine({ f, now, className }: OutsideProps) {
  const t = useT();
  const { units } = useFormat();
  const local = useLocalAlerts();
  const { here } = useKnownAlerts(local);
  const text = local.data ? outsideText(f, now, here, t, units) : null;
  if (!text) return null;
  const Icon = text.kind === "cold" ? ThermometerSnowflake : ThermometerSun;
  return (
    <div className={cn("flex items-start gap-2 text-ink", className)}>
      <Icon className="mt-px size-[1.125rem] shrink-0" aria-hidden />
      <p className="min-w-0">
        <b className="block text-base leading-[1.3125rem] font-semibold">{text.title}</b>
        <span className="block text-[0.84375rem] leading-[1.1875rem] text-ink-2">{text.detail}</span>
        {text.more && <span className="mt-0.5 block text-xs text-ink-2">{text.more}</span>}
      </p>
    </div>
  );
}
