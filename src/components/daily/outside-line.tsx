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
import { dayFmtIn } from "@/lib/weather/view";
import type { OutsideProps } from "./outside-when-needed";

const DAY = 86_400_000;

export interface OutsideText {
  kind: "cold" | "heat";
  title: string;
  detail: string;
}

/** What there is to say about the cold or the heat of the coming hours, or null, also where an official alert says it. */
export function outsideText(f: Forecast, now: number, alerts: readonly WeatherAlert[], t: Translator, units: UnitPrefs): OutsideText | null {
  /** "until about 11 AM", "from 9 PM to 8 AM", "until about 3 PM on Friday". */
  const when = (from: number, to: number) => {
    const day = to - now > DAY ? dayFmtIn(f.timezone, { weekday: "long" }, t.locale).format(to) : null;
    const until = day ? t("until about {time} on {day}", { time: atHour(f.timezone, to, t), day }) : t("until about {time}", { time: atHour(f.timezone, to, t) });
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
    const vars = { when: when(heat.from, heat.to) };
    return {
      kind: "heat",
      title: oneStop(heat.flag === "black" ? t("Hard work and sport in the sun are dangerous {when}.", vars) : t("Hard work and sport in the sun are risky {when}.", vars)),
      detail: `${heat.flag === "black" ? t("The military's black flag for heat.") : t("The military's red flag for heat.")} ${t("Wet-bulb globe temperature up to {sun} in the sun, {shade} in the shade.", { sun: temp(heat.sun), shade: temp(heat.shade) })}`,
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
      </p>
    </div>
  );
}
