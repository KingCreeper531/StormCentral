"use client";

import { useContext } from "react";
import { meanwhile, useKeptPart } from "@/hooks/use-kept-part";
import type { Forecast } from "@/lib/api/open-meteo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { rainSlots } from "@/lib/rain-slots";
import { cn } from "@/lib/utils";
import { precipKind, rainOutlook, roundMinutes, WET_MM, type PrecipKind, type RainIntensity, type RainOutlook } from "@/lib/weather/rain-outlook";
import { oneStop } from "@/lib/weather/say-time";
import { lastHour, rainHeading } from "@/lib/weather/sentences";
import { SECTION_TITLE } from "../ui/section-title";
import { Doubt } from "./doubt";
import { useSay } from "./now";
import { RainTotalLine } from "./outside-when-needed";

export const loadChart = () => import("../charts/rain-chart").then((m) => m.RainChart);

const WHAT: Record<PrecipKind, Record<RainIntensity, string>> = {
  rain: { light: "Light rain", moderate: "Rain", heavy: "Heavy rain" },
  snow: { light: "Light snow", moderate: "Snow", heavy: "Heavy snow" },
  mix: { light: "Light rain or snow", moderate: "Rain or snow", heavy: "Heavy rain or snow" },
};

/** The next three hours in one sentence: what it's doing now, and what changes when. For when there's no heading with clock times (`rainHeading`). */
function sentence(o: RainOutlook | null, temp: number | null, t: Translator): string {
  if (!o) return t("No data on rain for the next 3 hours");
  if (o.state === "dry") return o.horizonMin >= 165 ? t("No precipitation expected in the next 3 hours") : t("Dry for the next {n} min, no data after that", { n: roundMinutes(o.horizonMin) });
  const say = (i: RainIntensity) => t(WHAT[precipKind(temp)][i]);
  if (o.state === "starting") {
    const what = say(o.intensity);
    const n = o.startsInMin ?? 0;
    return n < 5 ? t("{what} starting in a few minutes", { what }) : t("{what} starting in about {n} min", { what, n: roundMinutes(n) });
  }
  const what = say(o.current ?? o.intensity);
  const change = o.heavierInMin ?? o.easesInMin;
  if (o.endsInMin == null) {
    if (change == null) return t("{what} continuing for the next few hours", { what });
    const n = roundMinutes(change);
    return o.heavierInMin != null ? t("{what} now, heavier in about {n} min", { what, n }) : t("{what} now, lighter in about {n} min", { what, n });
  }
  const m = roundMinutes(o.endsInMin);
  if (change == null) return t("{what} ending in about {n} min", { what, n: m });
  const n = roundMinutes(change);
  return o.heavierInMin != null
    ? t("{what} now, heavier in about {n} min, over in about {m} min", { what, n, m })
    : t("{what} now, lighter in about {n} min, over in about {m} min", { what, n, m });
}

/** Whether there are figures to show for the next hours, and whether anything falls in them. With `noDry` (`Say`) those without any rain aren't shown. */
export function rainAhead(f: Forecast, now: number, noDry = false): { known: boolean; wet: boolean } {
  const slots = rainSlots(f, now);
  const wet = slots.some((s) => (s.mm ?? 0) >= WET_MM);
  return { known: noDry ? wet : slots.some((s) => s.mm != null), wet };
}

/** Rain in the next three hours: when, how hard, and until when, over the bars. Nothing where the forecast has no 15-minute figures. */
export function RainSection({ f, now, warned, className }: { f: Forecast; now: number; /** `wary` in stage.tsx, without `Doubt`. */ warned?: boolean; className?: string }) {
  const t = useT();
  const say = useSay(now);
  // Where the only doubt is an airport's report of rain or snow, the forecast missed when it begins, not how much comes. Of a storm or ice it missed more.
  const { reported } = f.current;
  const missed = useContext(Doubt) === reported?.until && !reported?.grave;
  const ahead = rainAhead(f, now, say.noDry);
  const { Part: RainChart, ...coming } = useKeptPart(loadChart, ahead.known);
  if (!ahead.known) return null;
  const h = rainHeading(f, say);
  const m = f.minutely15!;
  const aside = oneStop([h?.starts, h?.over].filter(Boolean).join(". ")) || null;
  const room = ahead.wet ? "mt-3 h-[9.5rem] md:mt-[1.375rem] md:h-[12.125rem]" : "mt-1 h-20";
  return (
    <section aria-label={t("Next 3 hours")} className={cn("flex min-w-0 flex-col", className)}>
      <h2 className={SECTION_TITLE}>{h?.title ?? (say.noDry ? t("Next 3 hours") : sentence(rainOutlook(m.time, m.precip, now), f.current.temp, t))}</h2>
      {ahead.wet && <RainTotalLine f={f} say={say} end={lastHour(f, now)} warned={!!warned || (!!say.noDry && !missed)} missed={missed} className="mt-1" />}
      {/* When it's over is said at once; the bars come a moment later, into their room. */}
      {RainChart ? <RainChart f={f} now={now} aside={aside} over={h?.over != null} className={room} /> : (
        <div className={cn("text-[0.8125rem] leading-[1.1875rem]", room)}>
          <p className="font-semibold">{aside}</p>
          <p role="status" className="text-ink-2">
            {meanwhile(t, coming, t("Precipitation over the next three hours"))}
          </p>
        </div>
      )}
    </section>
  );
}
