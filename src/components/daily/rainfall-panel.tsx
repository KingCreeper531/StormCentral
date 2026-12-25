"use client";

import { NONE_MS, tellsNone } from "@/lib/none";
import { ChevronDown, CloudRain } from "lucide-react";
import { useContext, useMemo } from "react";
import { useAlertsHere } from "@/hooks/queries";
import { useFloodGauges, useRecentPrecip } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { flowing } from "@/lib/alert-flowing";
import { withoutCodes } from "@/lib/alert-text";
import { whenLine } from "@/lib/alert-when";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { alertMeaning } from "@/lib/alert-meaning";
import { inEnglish } from "@/lib/warning-advice";
import { inEffect, tagLabel } from "@/lib/alerts";
import { floodRank, type FloodCategory, type FloodGauge } from "@/lib/feeds/flood-gauges";
import { eventName } from "@/lib/i18n/nws-events";
import { useT } from "@/lib/i18n/use-t";
import { dailyBars, lastRain, rainTotals } from "@/lib/rainfall";
import { cn } from "@/lib/utils";
import { isLittle, rainAhead } from "@/lib/weather/rain-to-come";
import { rainToCome } from "@/lib/weather/rain-total";
import { dayFmtIn } from "@/lib/weather/view";
import { middayOf } from "@/lib/weather/day-view";
import { Skeleton } from "../ui/misc";
import { Chapter, Fact, FACTS, Folds, HEAD_LINK, type PanelProps } from "./chapter";
import { Doubt } from "./doubt";

/** NWS hydrograph colours for each flood category (data colouring, not text). */
const FLOOD_COLOR: Record<FloodCategory, string> = { none: "#2fb344", action: "#f5d90a", minor: "#ff9900", moderate: "#ff2a2a", major: "#cc33ff" };
const FLOOD_LABEL: Record<FloodCategory, string> = { none: "Normal", action: "Near flood stage", minor: "Minor flooding", moderate: "Moderate flooding", major: "Major flooding" };

const FLOOD_EVENT = /flood|hydrologic/i;

function AlertRow({ a, timeZone }: { a: WeatherAlert; timeZone: string }) {
  const t = useT();
  const now = useNow();
  const emergency = a.tags.find((tag) => tag.includes("EMERGENCY"));
  const meaning = !emergency && alertMeaning(a, now, t);
  return (
    <details className="group border-b border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 py-2 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: a.color }} />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[0.90625rem] leading-5 font-semibold", emergency ? "text-nogo" : "text-ink")}>{emergency ? t(tagLabel(emergency)) : eventName(t.lang, a.event)}</span>
          <span className="block note">{whenLine(a, timeZone, now, t)}</span>
          {meaning && <span className="block note">{meaning}</span>}
        </span>
        <ChevronDown className="size-[1.125rem] shrink-0 text-ink-2 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {inEnglish(a, t) && <p className="note">{t("In English:")}</p>}
      <p className="pb-2.5 text-[0.84375rem] leading-[1.25rem] whitespace-pre-line text-ink-2">{flowing(withoutCodes(a.description))}</p>
      {a.instruction && <p className="pb-2.5 text-[0.84375rem] leading-[1.25rem] font-semibold whitespace-pre-line text-ink">{flowing(a.instruction)}</p>}
    </details>
  );
}

/** Stage against the gauge's flood ladder: ticks at action, minor, moderate and major. */
function GaugeRow({ g }: { g: FloodGauge }) {
  const t = useT();
  const fmt = useFormat();
  const obs = g.observed!;
  const cat = obs.category;
  const color = cat ? FLOOD_COLOR[cat] : "var(--color-line-strong)";
  const st = g.stages;
  const ladder = st ? [st.action, st.minor, st.moderate, st.major].filter((v): v is number => v != null) : [];
  const top = Math.max(obs.value, ...ladder) * 1.12 || 1;
  const fc = g.forecast;
  const rising = fc && fc.unit === obs.unit ? fc.value - obs.value : null;
  return (
    <li className="border-t border-line py-2.5 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <a href={`https://water.noaa.gov/gauges/${g.lid}`} target="_blank" rel="noreferrer" className="min-w-0 text-[0.90625rem] leading-5 font-semibold text-ink hover:underline pointer-coarse:py-1.5">
          {g.name}
        </a>
        <span className="shrink-0 text-[0.90625rem] leading-5 font-semibold text-ink tabular">
          {obs.value.toFixed(1)} {obs.unit}
        </span>
      </div>
      <div className="note mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 tabular">
        <span className="inline-flex min-w-0 items-baseline gap-1.5">
          <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />
          <span>
            <span className={cn(floodRank(cat) >= 2 && "font-semibold text-ink")}>{t(cat ? FLOOD_LABEL[cat] : "No flood stage set")}</span>, {fmt.distanceKm(g.distanceKm)}
          </span>
        </span>
        {st?.minor != null && <span className="shrink-0">{t("Floods at {stage} {unit}", { stage: st.minor.toFixed(0), unit: g.stageUnit ?? "" })}</span>}
      </div>
      {ladder.length > 0 && (
        <div className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-3" role="meter" aria-label={t("{name} stage", { name: g.name })} aria-valuenow={obs.value} aria-valuemin={0} aria-valuemax={top}>
          <div className="h-full rounded-[2px]" style={{ width: `${Math.min(100, (obs.value / top) * 100)}%`, background: color }} />
          {(["action", "minor", "moderate", "major"] as const).map((k) =>
            st?.[k] != null ? <span key={k} aria-hidden className="absolute top-0 h-full w-0.5" style={{ left: `${(st[k]! / top) * 100}%`, background: FLOOD_COLOR[k] }} /> : null,
          )}
        </div>
      )}
      {fc && floodRank(fc.category) > floodRank(cat) && (
        <p className="note mt-1 font-semibold text-ink">
          {t("Forecast to reach {value} {unit} ({category})", { value: fc.value.toFixed(1), unit: fc.unit, category: fc.category ? t(FLOOD_LABEL[fc.category]).toLowerCase() : "" })}
        </p>
      )}
      {fc && floodRank(fc.category) <= floodRank(cat) && rising != null && Math.abs(rising) >= 0.5 && (
        <p className="note mt-1 tabular">
          {rising > 0
            ? t("Forecast to rise to {value} {unit}", { value: fc.value.toFixed(1), unit: fc.unit })
            : t("Forecast to fall to {value} {unit}", { value: fc.value.toFixed(1), unit: fc.unit })}
        </p>
      )}
    </li>
  );
}

/**
 * Rain that has fallen and is on the way, flood alerts, and NWS river gauges
 * with their flood stages.
 */
export function RainfallPanel({ f, now, className, fold }: PanelProps & { f: Forecast; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const recent = useRecentPrecip();
  const gauges = useFloodGauges();
  const alerts = useAlertsHere();
  const floodAlerts = useMemo(() => inEffect(alerts, now).filter((a) => FLOOD_EVENT.test(a.event)).sort((a, b) => b.rank - a.rank), [alerts, now]);
  const r = recent.data;
  const totals = r ? rainTotals(r, now) : null;
  const bars = r ? dailyBars(r, f, now, 13, 3) : [];
  const maxBar = Math.max(2, ...bars.map((b) => b.mm ?? 0));
  const dayFmt = dayFmtIn(f.timezone, { weekday: "narrow" }, t.locale);
  const dateFmt = dayFmtIn(f.timezone, { weekday: "short", month: "short", day: "numeric" }, t.locale);
  const noDry = useContext(Doubt) != null;
  const barText = (time: number, mm: number | null, future: boolean) =>
    noDry && future && isLittle(mm) ? t("{date}: little or none in the forecast", { date: dateFmt.format(middayOf(time / 1000)) }) : t(future ? "{date}: {amount} (forecast)" : "{date}: {amount}", { date: dateFmt.format(middayOf(time / 1000)), amount: mm == null ? t("No data") : fmt.precip(mm) });
  const g = gauges.data;

  const toCome = rainToCome(f, now);
  const [day, days] = [rainAhead(f, now, 24), rainAhead(f, now, 72)];
  const unsaid = noDry && isLittle(toCome);
  // Of an old answer the hours since are only what was forecast then.
  const lately = tellsNone(recent, now, NONE_MS.rain);
  const fell = totals && lately ? totals.today : null;
  // Without a connection the question only waits, for as long as that lasts.
  const failed = recent.isError || recent.fetchStatus === "paused";
  const none = fell != null && fmt.precip(fell) === fmt.precip(0);
  const judged = g ? (g.judged ?? g.total) : 0;
  // The water rises in an hour or two: an old reading doesn't say that nothing floods.
  const calm = judged > 0 && tellsNone(gauges, now, NONE_MS.gauges);
  const flooding = g && g.flooding > 0 ? t.plural(judged, "{flooding} of {n} gauge flooding", "{flooding} of {n} gauges flooding", { flooding: g.flooding }) : null;
  const name = t("Rainfall and flooding");
  const title = floodAlerts.length || fell == null ? name : none ? t("No rain so far today") : t("{amount} of rain so far today", { amount: fmt.precip(fell) });
  const dry = totals?.dryDays !== undefined && lastRain(totals.dryDays, fmt.units.precip, t);
  const shown = !(noDry && isLittle(days));
  /** Its unit stands under the last figure; without that one each has its own. */
  const amount = (mm: number | null) => fmt.precip(mm, !shown);
  const still = toCome != null && !unsaid ? t("{amount} still to come", { amount: fmt.precip(toCome) }) : null;

  return (
    <Chapter
      name={name}
      title={fold ? name : title}
      subtitle={t("Estimated from weather models")}
      className={className}
      fold={fold}
      icon={CloudRain}
      line={
        floodAlerts[0]
          ? eventName(t.lang, floodAlerts[0].event)
          : flooding
            ? flooding
            : fell != null
              ? [t("{amount} so far today", { amount: fmt.precip(fell) }), still].filter(Boolean).join(", ")
              : failed || (totals && (lately || recent.fetchStatus !== "fetching"))
                ? t("Rain totals are unavailable right now.")
                : t("Loading…")
      }
    >
      {floodAlerts.length > 0 && (
        <div className="mb-4 border-t border-line">
          {floodAlerts.map((a) => (
            <AlertRow key={a.id} a={a} timeZone={f.timezone} />
          ))}
        </div>
      )}

      {!totals ? (
        failed ? (
          <p className="note">{t("Rain totals are unavailable right now.")}</p>
        ) : (
          <div className="grid grid-cols-4 gap-4" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        )
      ) : (
        <>
          <div className="@container">
            <div className={cn(FACTS, "@min-[24rem]:*:basis-[calc(25%-0.8rem)]")}>
              <Fact label={t("Today so far")} value={amount(totals.today)} sub={`${t("Past hour")} ${amount(totals.lastHour)}`} />
              <Fact label={t("Past 7 days")} value={amount(totals.last7d)} sub={`${t("Past 24 h")} ${amount(totals.last24h)}`} />
              {!unsaid ? <Fact label={t("Still to come")} value={amount(toCome)} sub={`${t("Next 24 h")} ${amount(day)}`} /> : !isLittle(day) && <Fact label={t("Next 24 h")} value={amount(day)} />}
              {shown && <Fact label={t("Next 3 days")} value={amount(days)} sub={fmt.units.precip === "in" ? t("all in inches") : t("all in mm")} />}
            </div>
          </div>

          {bars.length > 0 && (
            <ol className="mt-5 flex h-[6.75rem] items-end" aria-label={t("Daily rainfall, past two weeks and next days")}>
              {bars.map((b) => (
                <li key={b.time} className="flex h-full min-w-0 flex-1 flex-col items-center text-center" title={barText(b.time, b.mm, b.future)}>
                  <span className="flex w-full grow items-end border-b border-line-strong px-[2px]">
                    <span className={cn("w-full rounded-t-[2px] bg-(--rain)", b.future && "opacity-50")} style={{ height: b.mm == null ? 0 : b.mm > 0 ? `${Math.max(4, (b.mm / maxBar) * 100)}%` : "2px" }} />
                  </span>
                  <span aria-hidden className={cn("pt-1 text-[0.8125rem] leading-[1.125rem]", b.today ? "font-bold text-ink" : "text-ink-2")}>
                    {dayFmt.format(middayOf(b.time / 1000))}
                  </span>
                  <span className="sr-only">{barText(b.time, b.mm, b.future)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {(dry || calm) && (
        <p className="note mt-3">
          {dry} {calm && !flooding && t("No flooding on the rivers nearby.")}
        </p>
      )}

      {/* River gauges: US only; hidden when none report within range (or the service is down). */}
      {gauges.isLoading && <Skeleton className="mt-3 h-11" />}
      {g && g.total > 0 && (
        <Folds
          // Water over the banks is news: open from the start.
          key={flooding ? "flooding" : "calm"}
          className="mt-3"
          items={[
            {
              id: "rivers",
              open: !!flooding,
              label: (
                <>
                  {t("Rivers and streams")}
                  {(flooding || calm || !judged) && ", "}
                  <span className={flooding ? "font-semibold text-nogo" : "font-normal text-ink-2"}>{flooding ?? (judged ? calm && t.plural(judged, "{n} gauge, none flooding", "{n} gauges, none flooding") : t("No flood stage set"))}</span>
                </>
              ),
              body: (
                <>
                  <ul>
                    {g.gauges.map((x) => (
                      <GaugeRow key={x.lid} g={x} />
                    ))}
                  </ul>
                  <p className="note mt-1">{t("River levels from NOAA gauges.")}</p>
                  <a href="https://water.noaa.gov/" target="_blank" rel="noreferrer" className={cn(HEAD_LINK, "mt-1 pointer-coarse:my-0")}>
                    National Water Prediction Service
                  </a>
                </>
              ),
            },
          ]}
        />
      )}
    </Chapter>
  );
}
