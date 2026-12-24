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
import { dayFmtIn, todayIndex } from "@/lib/weather/view";
import type { OutsideProps } from "./outside-when-needed";

const DAY = 86_400_000;
/** Until five in the morning it's still tonight: "until about 1 AM", not "tomorrow". */
const EARLY_S = 5 * 3600;

export interface OutsideText {
  kind: "cold" | "heat";
  title: string;
  detail: string;
  /** The figures, for those who know them. */
  more?: string;
}

/** What there is to say about the cold or the heat of the coming hours, or null, also where an official alert says it. */
export function outsideText(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText | null {
  const today = todayIndex(f, now);
  /** "until about 11 AM", "from 9 PM to 8 AM", "until about 7 AM tomorrow", "until about 7 PM on Sunday". */
  const when = (from: number, to: number) => {
    const time = atHour(f.timezone, to, t);
    const [next, later] = [f.daily.time[today + 1], f.daily.time[today + 2]];
    // A minute less: until midnight is still that day.
    const end = to / 1000 - 60;
    const until =
      later != null && end >= later
        ? t("until about {time} on {day}", { time, day: dayFmtIn(f.timezone, { weekday: "long" }, t.locale).format(end * 1000) })
        : next != null && end >= next && (to - now >= DAY || (to - now >= DAY / 2 && end >= next + EARLY_S))
          ? t("until about {time} tomorrow", { time })
          : t("until about {time}", { time });
    if (from <= now) return until;
    // "from 11 to 1 AM" would be two hours, not fourteen.
    return to - from >= DAY / 2 ? t("from {time} {until}", { time: atHour(f.timezone, from, t), until }) : hourSpan(f.timezone, from, to, t, { from: true });
  };
  const cold = frostbiteSpell(f, now);
  if (cold && !officially(alerts, COLD_ALERT, cold)) {
    const vars = { n: cold.worst, when: when(cold.from, cold.to) };
    return {
      kind: "cold",
      title: oneStop(cold.even ? t("Bare skin can freeze in {n} minutes, {when}.", vars) : t("Bare skin can freeze in as little as {n} minutes, {when}.", vars)),
      detail: t("Sooner for children and older people, and in wet clothes."),
    };
  }
  const heat = heatSpell(f, now);
  if (heat && !officially(alerts, HEAT_ALERT, heat)) {
    const { temp } = formatters(units);
    return {
      kind: "heat",
      title: oneStop(t("Hard work and sport in the sun are dangerous {when}.", { when: when(heat.from, heat.to) })),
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
