"use client";

import { ArrowDown, ArrowUp, Minus, Sunrise, TriangleAlert, Zap } from "lucide-react";
import { useId, useMemo } from "react";
import type { Forecast } from "@/lib/api/open-meteo";
import type { RiverSite, WeatherAlert } from "@/lib/api/types";
import { moonIllumination } from "@/lib/astro/moon";
import type { SolunarForecast, SolunarPeriod } from "@/lib/astro/solunar";
import type { WaterKind } from "@/lib/science/water-gauges";
import { agoInText } from "@/lib/time";
import { tendencyAt } from "@/lib/science/pressure";
import type { BiteIndex } from "@/lib/science/scores";
import { convertPressure } from "@/lib/weather/units";
import { anglerModel } from "@/lib/weather/hourly-scores";
import { currentHourIndex, fmtIn } from "@/lib/weather/view";
import { warnedByCanada } from "@/lib/canada";
import { useT } from "@/lib/i18n/use-t";
import { alertRow, lastChecked } from "@/lib/opening";
import { advisedBetween, doubtWords, onWater, standsAgainst, warnedBetween } from "@/lib/warned-hours";
import { seaNear } from "@/lib/sea-near";
import { cn } from "@/lib/utils";
import { useForecast } from "@/hooks/queries";
import { useRivers } from "@/hooks/later-queries";
import { useWaterAlerts } from "@/hooks/use-water-alerts";
import { useFormat } from "@/hooks/use-format";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useNowWord } from "@/hooks/use-now-word";
import { useOpening } from "@/hooks/use-opening";
import { useOutdoors } from "@/hooks/use-abroad-outdoors";
import { useWaterHere } from "@/hooks/use-water-here";
import { COLD_WATER_URL, isColdWater } from "@/lib/cold-water";
import { useAppStore } from "@/store/app-store";
import { Rivers } from "../angler/rivers-panel";
import { Hatch, TimeSeriesChart } from "../charts/time-series";
import { ForecastNotice } from "../daily/forecast-notice";
import { NobodyWarns } from "./nobody-warns";
import { NoSeaWarnings } from "./no-sea-warnings";
import { WaterCredit } from "./water-credit";
import { lasting, ofWater } from "./water-words";
import { MoonDisc } from "../ui/dials";
import { FORECAST_PATIENCE_MS, LoadFailed, useNeverLoaded } from "../ui/load-failed";
import { ScoreReadout } from "../ui/meter";
import { Skeleton } from "../ui/misc";
import { Row } from "../ui/figures";
import { Figure, FIGURE_2, Section, Sections } from "../ui/section";
import { UnderWarnings } from "../shell/under-warnings";

const BITE_COLOR = "var(--color-series-3)";
// Solunar periods shade the bite chart as neutral context behind the data,
// far enough apart in lightness that major and minor read as two levels.
const BAND_MAJOR = "color-mix(in srgb, var(--color-ink) 16%, transparent)";
const BAND_MINOR = "color-mix(in srgb, var(--color-ink) 7%, transparent)";

/** Hours under an advisory or a watch. */
const BAND_CARE = "color-mix(in srgb, var(--color-caution) 26%, transparent)";

const CHIP = "inline-flex items-center rounded-[4px] border px-1.5 py-px text-[0.78125rem] font-medium";

const EVENT_LABEL: Record<SolunarPeriod["event"], string> = {
  transit: "Overhead",
  underfoot: "Underfoot",
  moonrise: "Moonrise",
  moonset: "Moonset",
};

const NO_SITES: RiverSite[] = [];

const WATER_SAID: Record<WaterKind | "gauge", string> = {
  river: "Measured {distance} away at a river gauge: {site}.",
  lake: "Measured {distance} away at a lake gauge: {site}.",
  salt: "Measured {distance} away at a gauge in a bay or the sea: {site}.",
  gauge: "Measured {distance} away: {site}.",
};

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/**
 * Phones: one column in reading order (bite index, hourly outlook, moon,
 * barometer, water, rivers). Desktop: rows of open sections.
 */
function AnglerMode() {
  const t = useT();
  const forecast = useForecast();
  const failed = useNeverLoaded(forecast, FORECAST_PATIENCE_MS);
  const rivers = useRivers();
  const now = useNow(60_000);
  const fmt = useFormat();
  // lg: the chart shares a row with the bite panel, so it can be taller.
  const wide = useMediaQuery("(min-width: 64rem)");
  const loc = useAppStore((s) => s.location);
  const setRiverGauge = useAppStore((s) => s.setRiverGauge);
  // With the word and the temperature of an airport nearby, as on Daily.
  const f = useNowWord(forecast.data, now);
  const hatch = useId();

  // The index is about the fish. Whether to be out there, the warnings above this page say.
  const warned = useOpening({ estimate: false });
  const judged = useOutdoors(warned);
  const { asking, unanswered, say, alerts } = judged;
  const doubt = doubtWords(judged, now, t);
  const checked = lastChecked(judged.checkedAt, say);
  // A harbor town's own list never has what is out for the sea beside it: that is said too, and whose it is.
  const sea = useWaterAlerts(now);
  const canadian = !!f && warnedByCanada(loc, f.timezone) && seaNear(loc);
  // Nor where nobody looks after the water now: no silence there means calm.
  const missing = canadian && !sea.asking && (sea.unknown || !sea.canada);
  const blind = sea.unknown || missing || !!sea.partial;
  // Nor twice: the water's list is some minutes behind, and may still have what the place's own already has an update of.
  const atSea = useMemo(() => sea.alerts.filter((a) => !alerts.some((b) => b.id === a.id || (b.event === a.event && b.references?.includes(a.id)))), [sea.alerts, alerts]);
  const until = now + 24 * 3_600_000;
  const on = onWater(alerts, !doubt, now, until);
  const off = onWater(atSea, true, now, until);
  // "52, Good" under a wind advisory with gusts to 50 mph: a boat tips over on a small pond too. One still to come leaves this hour its word.
  const advised = [alerts, atSea].some((list) => advisedBetween(list, "water", now, now + 1, now));
  const gray = on.gray || off.gray || blind || sea.asking || advised;
  const stop = warnedBetween([...alerts, ...atSea], now, now + 1, now, true)?.level === "stop";
  // Of a warning, also one right beside the place.
  const grave = [on, off].some(({ main }) => main?.level === "stop") || (!!doubt && !asking && !unanswered);
  /** With whose it is, when it's the water's. */
  const named = (a: WeatherAlert) => {
    const own = !atSea.includes(a);
    const warning = lasting(a, own ? alerts : atSea, say);
    return { warning: own ? warning : ofWater(warning, loc.name, sea.farther.includes(a.id), t) };
  };
  const words = ({ main, also }: typeof on): (string | null)[] => [
    main?.alert ? t(main.level === "stop" ? "{warning}: stay off the water." : "{warning}: storms are likely, so be careful on the water.", named(main.alert)) : null,
    ...also.map(({ alert, about }) => t(about === "watch" ? "{warning}: strong wind or high water is possible, so check again before you go out." : "{warning}: it can be dangerous on the water and along the shore.", named(alert))),
  ];
  const { main } = on;
  const danger = [
    main && !main.alert && (!asking && !unanswered ? t("{warning}: stay off the water.", { warning: doubt! }) : [`${doubt}.`, unanswered && t("Before you go out on the water, look elsewhere whether a warning is on."), checked].filter(Boolean).join(" ")),
    // An order to stay off the water before a word of care, whosever it is.
    ...(off.main?.level === "stop" && on.main?.level !== "stop" ? [off, on] : [on, off]).flatMap(words),
    sea.asking && t("Checking the water's warnings."),
    !sea.unknown && sea.partial && `${t("Some warnings for the water may be missing")}.`,
    (sea.unknown || (missing && sea.canada === false)) && t("We can't check the warnings for the water right now."),
  ].filter((x): x is string => !!x);

  const sites = rivers.data?.sites ?? NO_SITES;

  const { water, site, flowChange24h, asked } = useWaterHere(sites, now);
  const waterTempC = water?.tempC ?? null;

  const model = useMemo(
    () =>
      f
        ? anglerModel(f, now, loc.lat, loc.lon, { gaugeWaterTempC: waterTempC, flowChange24h, t })
        : null,
    [f, now, loc.lat, loc.lon, flowChange24h, waterTempC, t],
  );

  if (failed)
    return (
      <>
        {warned.opening.world && <NobodyWarns model={warned} />}
        <LoadFailed query={forecast} what="the forecast" />
      </>
    );
  if (!f || !model)
    return (
      <div className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-12" aria-busy="true">
        <Skeleton className="h-64 lg:col-span-5" />
        <Skeleton className="h-64 lg:col-span-7" />
        <Skeleton className="h-72 lg:col-span-4" />
        <Skeleton className="h-72 lg:col-span-4" />
        <Skeleton className="h-72 lg:col-span-4" />
        <Skeleton className="h-56 lg:col-span-12" />
      </div>
    );

  const cur = model.hours[0]!;
  const tz = f.timezone;
  // Hour by hour what stands against being at the water, for the chart: gray under a warning or an advisory, its name under anything.
  const all = [...alerts, ...atSea];
  const marks = model.hours.map(({ t: at }) => {
    const [from, to] = [Math.max(at, now), at + 3_600_000];
    // One right beside the place counts for now.
    const found = standsAgainst(all, !blind && !sea.asking && (!doubt || (!asking && !unanswered && at > now)), from, to, now, true);
    const advisory = advisedBetween(all, "water", from, to, now);
    const alert = found && (found.level !== "care" || !advisory) ? found.alert : (advisory ?? advisedBetween(all, "watch", from, to, now));
    return found || alert ? { gray: found?.level === "stop" || found?.level === "unknown" || !!advisory, name: alert ? alertRow(alert, say).name : (doubt ?? t(sea.asking ? "Checking warnings" : sea.partial && !sea.unknown ? "Some warnings for the water may be missing" : "We can't check warnings right now")) } : null;
  });
  const keys = [...new Map(marks.flatMap((m) => (m ? [[`${m.gray} ${m.name}`, m] as const] : []))).values()];
  const bands = [
    ...model.solunar.periods.map((p) => ({ from: p.start.getTime(), to: p.end.getTime(), color: p.kind === "major" ? BAND_MAJOR : BAND_MINOR })),
    ...marks.flatMap((m, i) => (m && !m.gray ? [{ from: model.hours[i]!.t - 1_800_000, to: model.hours[i]!.t + 1_800_000, color: BAND_CARE }] : [])),
  ];

  return (
    <>
      <h1 className="sr-only">{t("Angler")}</h1>
      {!forecast.isPlaceholderData && <ForecastNotice f={f} className="mb-5" />}
      {/* A good hour here knows of no warnings: then the country's own are shown. In Canada its own list is asked. */}
      {!warnedByCanada(loc, f.timezone) && <NobodyWarns model={warned} />}
      {missing && <NoSeaWarnings />}
      <Sections cols="lg" rule={false} className="lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <BiteNow bite={cur.bite} sea={atSea} danger={danger} grave={grave} gray={gray} only={stop} />

        <Section title={t("Bite index by hour")} subtitle={t("Next 24 hours")}>
          <TimeSeriesChart
            ariaLabel={t("Bite index by hour, next 24 hours")}
            times={model.hours.map((h) => h.t)}
            height={wide ? 200 : 180}
            timeZone={tz}
            yDomain={[0, 100]}
            bands={bands}
            series={[{ key: "b", label: t("Bite index"), color: BITE_COLOR, values: model.hours.map((h) => h.bite.score), kind: "bar", hatched: marks.map((m) => !!m?.gray), format: (v) => `${Math.round(v)}` }]}
            noteAt={(i) => marks[i]?.name}
          />
          <ul aria-label={t("Chart shading")} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            {keys.map((k) => (
              <li key={`${k.gray} ${k.name}`} className="flex items-center gap-1.5 text-ink">
                <svg width={14} height={10} className="shrink-0" aria-hidden>
                  <Hatch id={`${hatch}-key`} />
                  <rect width={14} height={10} rx={1} fill={k.gray ? `url(#${hatch}-key)` : BAND_CARE} />
                </svg>
                {k.name}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="h-2 w-3.5 shrink-0 rounded-[1px]" style={{ background: BAND_MAJOR }} aria-hidden />
              {t("Solunar major period")}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-2 w-3.5 shrink-0 rounded-[1px]" style={{ background: BAND_MINOR }} aria-hidden />
              {t("Solunar minor period")}
            </li>
          </ul>
        </Section>
      </Sections>

      <Sections cols="lg" className="lg:grid-cols-3 lg:gap-x-8 xl:gap-x-12">
        <Solunar solunar={model.solunar} now={now} timeZone={tz} />

        <Barometer f={f} now={now} />

        <Section title={t("Water")} subtitle={model.waterTempIsEstimate ? t("Estimated temperature") : t("Gauge reading")}>
          <p className="note">{t("Water temperature")}</p>
          <p className={cn(FIGURE_2, "mt-0.5")}>{model.waterTemp == null ? "—" : model.waterTempIsEstimate ? t("about {temp}", { temp: fmt.temp(model.waterTemp, true) }) : fmt.temp(model.waterTemp, true)}</p>
          <p className="note mt-1">
            {water
              ? [
                  water.km == null
                    ? t("Measured at {site}.", { site: water.name })
                    : t(WATER_SAID[water.kind ?? "gauge"], { site: water.name, distance: fmt.distanceKm(water.km) }),
                  t("Value from {ago}.", { ago: agoInText(water.at, now, t) }),
                ].join(" ")
              : [
                  t("Roughly estimated from the last day's air: about half the time it's off by {off} or more.", { off: fmt.units.temp === "F" ? "5 °F" : "3 °C" }),
                  asked && t("No gauge nearby reports the water's temperature."),
                ].filter(Boolean).join(" ")}
          </p>
          {isColdWater(model.waterTemp, model.waterTempIsEstimate) && (
            <div className="mt-3 flex items-start gap-2 border-l-[3px] border-caution py-1 pl-3 text-sm text-ink">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden />
              <p className="min-w-0">
                {t("Water this cold takes your breath away. The first minutes are the most dangerous. Wear a life jacket.")}{" "}
                <a href={COLD_WATER_URL} target="_blank" rel="noopener" className="underline underline-offset-2">
                  {t("Cold water, by the National Weather Service")}
                </a>
              </p>
            </div>
          )}
          <div className="mt-3 divide-y divide-line border-t border-line">
            <Row label={t("Air temperature")} value={fmt.temp(f.current.temp, true)} />
            <Row label={t("Wind")} value={fmt.wind(f.current.windSpeed)} />
            <Row label={t("Cloud cover")} value={fmt.percent(f.current.cloud)} />
          </div>
        </Section>
      </Sections>

      <Sections>
        <Rivers sites={sites} selected={site} onSelect={setRiverGauge} error={rivers.error} loading={rivers.isPending} timeZone={tz} />
      </Sections>
    </>
  );
}

function BiteNow({ bite, sea, danger, grave, gray, only }: { bite: BiteIndex; sea: readonly WeatherAlert[]; /** What the official warnings say to being out there, or that nobody can tell. */ danger: string[]; /** Of a warning, not of an advisory, a watch or that nobody can say. */ grave: boolean; /** Also under an advisory. Then nothing here is green or called good: a glance would read it as a go-ahead. */ gray: boolean; /** A warning to act on is on right now. */ only: boolean }) {
  const t = useT();
  // How well they bite is nothing to say to somebody who should be indoors, least of all "feeding burst likely before the storm".
  if (only)
    return (
      <Section title={t("Bite index")} subtitle={t("Current hour")}>
        <Safety lines={danger} grave={grave} className="" />
        <WaterCredit alerts={sea} className="mt-3" />
      </Section>
    );
  return (
    <Section title={t("Bite index")} subtitle={t("Current hour")}>
      {danger.length > 0 && <Safety lines={danger} grave={grave} className="mb-4" />}
      <WaterCredit alerts={sea} className="mb-4" />
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @min-[24rem]:grid-cols-[minmax(min-content,9rem)_minmax(0,1fr)] @min-[24rem]:gap-6">
          <ScoreReadout
            score={bite.score}
            color={gray ? "var(--color-ink-3)" : BITE_COLOR}
            label={t("Bite index")}
            muted={gray}
            caption={gray ? <p className="text-sm text-ink-2">{t("How likely fish are to bite, not whether it's safe out there.")}</p> : <p className="text-[0.9375rem] font-semibold text-ink">{t(bite.label)}</p>}
          />
          <div className="min-w-0">
            <p className="note">{t("Main factors")}</p>
            <ul className="mt-1 divide-y divide-line">
              {bite.reasons.slice(0, 5).map((r) => {
                const Icon = r.delta > 0 ? ArrowUp : r.delta < 0 ? ArrowDown : Minus;
                return (
                  <li key={r.text} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 text-ink-2">{r.text}</span>
                    <span className={cn("inline-flex shrink-0 items-center gap-0.5 font-semibold tabular", r.delta > 0 ? "text-ink" : "text-ink-2")}>
                      <Icon className="size-3.5 shrink-0" aria-hidden />
                      {r.delta > 0 ? `+${r.delta}` : r.delta < 0 ? `−${-r.delta}` : "0"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      {bite.missing.length > 0 && <p className="mt-4 text-sm text-ink">{t("No data: {list}. The index is less sure, so be careful on the water.", { list: bite.missing.join(", ") })}</p>}
      {bite.safety && <Safety lines={[bite.safety]} grave thunder className="mt-4" />}
    </Section>
  );
}

/** Red under a warning and for thunder, yellow under an advisory or a watch. The words say it without the color. */
function Safety({ lines, grave, thunder, className }: { lines: string[]; grave: boolean; thunder?: boolean; className: string }) {
  const t = useT();
  const Icon = thunder ? Zap : TriangleAlert;
  return (
    <div className={cn("flex items-start gap-2 border-l-[3px] py-1 pl-3 text-sm text-ink", grave ? "border-nogo" : "border-caution", className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", grave ? "text-nogo" : "text-caution")} aria-hidden />
      <div className="min-w-0 space-y-1.5">
        {lines.map((line, i) => (
          <p key={line}>
            {i === 0 && <span className="sr-only">{t("Safety:")} </span>}
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

function Solunar({ solunar, now, timeZone }: { solunar: SolunarForecast; now: number; timeZone: string }) {
  const t = useT();
  const moon = moonIllumination(new Date(now));
  const timeFmt = fmtIn(timeZone, { hour: "numeric", minute: "2-digit" }, t.locale);
  const upcoming = solunar.periods.filter((p) => p.end.getTime() > now).slice(0, 4);
  const anySunOverlap = upcoming.some((p) => p.coincidesWithSunEvent);

  return (
    <Section title={t("Moon and solunar")} subtitle={t("Upcoming feeding periods")}>
      <div className="flex items-center gap-4">
        <MoonDisc fraction={moon.fraction} waxing={moon.waxing} size={56} />
        <div className="min-w-0">
          <p className="text-[0.9375rem] leading-5 font-semibold text-ink">{sentence(t(moon.name))}</p>
          <p className="note tabular">
            {t("{pct}% illuminated, day {day} of the cycle", { pct: Math.round(moon.fraction * 100), day: moon.age.toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
          </p>
          <p className="note mt-1.5 flex items-center gap-2 max-[17rem]:flex-wrap">
            <span className="flex gap-0.5" aria-hidden>
              {Array.from({ length: 4 }, (_, k) => (
                <span key={k} className={cn("size-2 rounded-[1px]", k < solunar.dayRating ? "bg-ink-2" : "bg-surface-3")} />
              ))}
            </span>
            {t("Day rating {n} of 4", { n: solunar.dayRating })}
          </p>
        </div>
      </div>

      {upcoming.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{t("Upcoming solunar periods")}</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="note pb-1.5 text-left font-normal">
                  {t("Period")}
                </th>
                <th scope="col" className="note pb-1.5 text-left font-normal">
                  {t("Event")}
                </th>
                <th scope="col" className="note pb-1.5 text-right font-normal">
                  {t("Time")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {upcoming.map((p) => (
                <tr key={`${p.event}-${p.peak.getTime()}`}>
                  <td className="w-16 py-2 pr-2">
                    <span className={cn(CHIP, p.kind === "major" ? "border-line-strong text-ink" : "border-line text-ink-2")}>{p.kind === "major" ? t("Major") : t("Minor")}</span>
                  </td>
                  <td className="py-2 pr-2 text-ink-2">
                    <span className="inline-flex items-center gap-1.5">
                      {t(EVENT_LABEL[p.event])}
                      {p.coincidesWithSunEvent && (
                        <>
                          <Sunrise className="size-3.5 shrink-0 text-ink-2" aria-hidden />
                          <span className="sr-only">, {t("overlaps sunrise or sunset")}</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="py-2 text-right font-semibold text-ink tabular">
                    {timeFmt.format(p.start)}–<wbr />
                    {timeFmt.format(p.end)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="note mt-4 border-t border-line pt-3">{t("No solunar periods in the next day.")}</p>
      )}
      {anySunOverlap && (
        <p className="note mt-2 flex items-center gap-1.5">
          <Sunrise className="size-3.5 shrink-0" aria-hidden />
          {t("Overlaps sunrise or sunset")}
        </p>
      )}
    </Section>
  );
}

function Barometer({ f, now }: { f: Forecast; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const i0 = currentHourIndex(f, now);
  const from = Math.max(0, i0 - 24);
  const to = Math.min(f.hourly.time.length, i0 + 25);
  const idx = Array.from({ length: to - from }, (_, k) => from + k);
  const tend = tendencyAt(f.hourly.pressureMsl, i0);
  // The National Weather Service's forecast, which stands in when Open-Meteo doesn't answer, has none.
  if (f.current.pressureMsl == null && idx.every((i) => f.hourly.pressureMsl[i] == null))
    return (
      <Section title={t("Barometer")}>
        <p className="text-sm text-ink-2">{t("The forecast we have right now has no pressure in it.")}</p>
      </Section>
    );
  return (
    <Section title={t("Barometer")} subtitle={t("Sea-level pressure, past and next 24 h")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <p className="note">{t("Now")}</p>
          <p className="mt-0.5 flex items-baseline gap-1.5">
            <span className={FIGURE_2}>{fmt.pressure(f.current.pressureMsl, false)}</span>
            <span className="text-[0.9375rem] text-ink-2">{fmt.units.pressure}</span>
          </p>
        </div>
        <Figure label={t("3 h change")} value={tend ? fmt.pressureDelta(tend.delta3h) : "—"} sub={tend ? sentence(t(tend.term)) : undefined} className="shrink-0 text-right" />
      </div>
      {idx.filter((i) => f.hourly.pressureMsl[i] != null).length > 1 && <div className="mt-3">
        <TimeSeriesChart
          ariaLabel={t("Sea-level pressure, past and next 24 hours")}
          times={idx.map((i) => f.hourly.time[i]! * 1000)}
          height={130}
          timeZone={f.timezone}
          now={now}
          series={[
            {
              key: "p",
              label: t("Pressure"),
              color: "var(--color-series-3)",
              values: idx.map((i) => {
                const v = f.hourly.pressureMsl[i];
                return v == null ? null : convertPressure(v, fmt.units.pressure);
              }),
              format: (v) => (fmt.units.pressure === "inHg" ? v.toFixed(2) : Math.round(v).toString()),
            },
          ]}
        />
      </div>}
      <p className="note mt-2">
        {t("Falling pressure ahead of a front often triggers feeding. A sharp rise after the front passes usually shuts it down.")}
      </p>
    </Section>
  );
}

/** The page as it opens: under the place's warnings, once those are known. */
export const AnglerModePage = () => (
  <UnderWarnings>
    <AnglerMode />
  </UnderWarnings>
);
