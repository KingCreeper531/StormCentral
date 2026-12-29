"use client";

import { ArrowUp, ChevronDown } from "lucide-react";
import { Fragment, useId, useMemo } from "react";
import { densityAltitudeM } from "@/lib/science/atmosphere";
import { DRONE_PROFILES, withFactor } from "@/lib/science/scores";
import { bulkShear } from "@/lib/science/wind";
import { convertWind } from "@/lib/weather/units";
import { flyabilityAt, WIND_LEVELS } from "@/lib/weather/hourly-scores";
import { fmtIn } from "@/lib/weather/view";
import { hourRange } from "@/lib/weather/day-view";
import { compassPoint } from "@/lib/geo";
import { warnedByCanada } from "@/lib/canada";
import { seaNear } from "@/lib/sea-near";
import { useT } from "@/lib/i18n/use-t";
import { useForecast } from "@/hooks/queries";
import { useGnss, useSpaceWeather } from "@/hooks/later-queries";
import { useWaterAlerts } from "@/hooks/use-water-alerts";
import { lastChecked } from "@/lib/opening";
import { advisedBetween, doubtWords, isGaleAtSea, standsAgainst, warnedBetween } from "@/lib/warned-hours";
import { useOpening } from "@/hooks/use-opening";
import { useOutdoors } from "@/hooks/use-abroad-outdoors";
import { cn } from "@/lib/utils";
import { useFormat } from "@/hooks/use-format";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useAppStore } from "@/store/app-store";
import { TimeSeriesChart, type SeriesDef } from "../charts/time-series";
import { ForecastNotice } from "../daily/forecast-notice";
import { NobodyWarns } from "./nobody-warns";
import { NoSeaWarnings } from "./no-sea-warnings";
import { WaterCredit } from "./water-credit";
import { lasting, ofWater } from "./water-words";
import { FlightWindows, VERDICT } from "../drone/flight-windows";
import { kpAt, kpLevel, roundKp } from "../drone/kp";
import { CONSTELLATION_STYLE, CONSTELLATIONS, Marker, SkyPlot } from "../drone/sky-plot";
import { FORECAST_PATIENCE_MS, LoadFailed, useNeverLoaded } from "../ui/load-failed";
import { ScoreReadout } from "../ui/meter";
import { ErrorNote, Skeleton } from "../ui/misc";
import { Figure, FIGURE_2, FIGURES, Section, Sections } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { StatusText, statusColor } from "../ui/status";
import { UnderWarnings } from "../shell/under-warnings";

const LEVELS = WIND_LEVELS;
const LEVEL_COLORS = ["#9ec5f4", "#6da7ec", "#3987e5", "#256abf"]; // validated ordinal ramp

// 100–400 ft (Part 107 ceiling) or 30–120 m (EU Open category); stored in metres
// and snapped to the nearest option so labels and maths always agree.
const ALT_FT: readonly number[] = [100, 200, 300, 400].map((ft) => ft / 3.28084);
const ALT_M: readonly number[] = [30, 60, 90, 120];
const snap = (options: readonly number[], v: number) => options.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A translated template with React nodes in its `{placeholders}` (styled values inside a sentence). */
function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((s, i) => (i % 2 ? <Fragment key={i}>{parts[s] ?? `{${s}}`}</Fragment> : s));
}

/**
 * Phones: one column in reading order (verdict, factors, hourly windows,
 * winds aloft, profile, Kp, GNSS, ceiling). Desktop: rows of open sections,
 * with the verdict and its factors side by side.
 */
function DroneMode() {
  const t = useT();
  const forecast = useForecast();
  const failed = useNeverLoaded(forecast, FORECAST_PATIENCE_MS);
  const kp = useSpaceWeather();
  const gnss = useGnss();
  const now = useNow(60_000);
  const fmt = useFormat();
  // lg: panels share rows and stretch to their tallest neighbour.
  const wide = useMediaQuery("(min-width: 64rem)");
  const airframeHintId = useId();
  const loc = useAppStore((s) => s.location);
  const drone = useAppStore((s) => s.drone);
  const setDrone = useAppStore((s) => s.setDrone);
  const profile = DRONE_PROFILES.find((p) => p.id === drone.profileId) ?? DRONE_PROFILES[0]!;
  const altOptions = fmt.units.height === "ft" ? ALT_FT : ALT_M;
  const altitudeM = snap(altOptions, drone.altitudeM);
  const f = forecast.data;
  // The warnings that stand above this page.
  const warned = useOpening({ estimate: false });
  const judged = useOutdoors(warned);
  const { asking, unanswered, say, alerts } = judged;
  const doubt = doubtWords(judged, now, t);
  const checked = lastChecked(judged.checkedAt, say);
  const known = !asking && !unanswered;
  // A gale off the beach is the wind a drone meets there, and the town's own list never has it.
  const sea = useWaterAlerts(now);
  const gales = useMemo(() => sea.alerts.filter((a) => isGaleAtSea(a) && !alerts.some((b) => b.id === a.id)), [sea.alerts, alerts]);

  const sky = gnss.data ?? null;
  const skyTimeline = gnss.data?.timeline;

  const kpSeries = kp.data?.series;
  const kpCurrent = kpAt(kpSeries, now);
  const kpLoading = kp.isLoading;
  const skyLoading = gnss.isLoading;
  const hours = useMemo(() => {
    if (!f) return [];
    return hourRange(f, now, 24).idx.map((i, k) => {
      const time = f.hourly.time[i]! * 1000;
      // Hour 0 uses the same current reading the Kp panel shows, rounded like the display.
      const kpRaw = k === 0 ? kpCurrent : kpAt(kpSeries, time);
      const kpHour = kpRaw != null ? roundKp(kpRaw) : null;
      const tl = skyTimeline?.find((s) => Math.abs(s.time - time) < 1_800_000);
      const { prof, atAlt, gustAtAlt, ceiling, result: scored } = flyabilityAt(f, i, {
        altitudeM,
        profile,
        lat: loc.lat,
        lon: loc.lon,
        kp: kpHour,
        satellitesVisible: tl?.count ?? null,
        t,
      });
      // Describe Kp with the same words as the Kp panel (the status already agrees:
      // both use the 5 / 7 thresholds on the rounded value).
      // Cloud clearance in the user's height unit (the scorer works in metres).
      const clearance = ceiling?.baseM != null ? ceiling.baseM - altitudeM : null;
      // No green hour under a warning, nor while nobody can say whether one is on.
      // One right beside the place counts for now.
      const against = standsAgainst(alerts, known && !(doubt && time <= now), time, time + 3_600_000, now);
      // An advisory only where the forecast's own figures don't say it already, or it has none.
      const fine = (...keys: string[]) => scored.factors.every((x) => !keys.includes(x.key) || x.status === "go" || x.unknown);
      const from = Math.max(time, now);
      const atSea = against ? undefined : warnedBetween(gales, from, time + 3_600_000, now)?.alert;
      const advisory = against ? undefined : (advisedBetween(alerts, "air", from, time + 3_600_000, now) ?? atSea) || ((fine("wind", "gust") && advisedBetween(alerts, "wind", time, time + 3_600_000, now)) || (fine("visibility") && advisedBetween(alerts, "fog", time, time + 3_600_000, now)) || undefined);
      const told = against?.alert ?? advisory;
      const words = told && (told === atSea ? ofWater(lasting(told, gales, say), loc.name, sea.farther.includes(told.id), t) : lasting(told, alerts, say));
      // What is known is told; with nothing, that nobody can say yet what is out on the water.
      const unseen = !against && !advisory && (sea.asking || sea.unknown || sea.partial);
      const judged = against || advisory || unseen
        ? withFactor(scored, {
            key: "warnings",
            label: t("Official warnings"),
            status: against?.level === "stop" ? "no-go" : "caution",
            detail: words ? words : unseen ? (sea.asking || sea.unknown ? t(sea.asking ? "Checking the water's warnings." : "We can't check the warnings for the water right now.") : `${t("Some warnings for the water may be missing")}.`) : [doubt, checked].filter(Boolean).join(". "),
          })
        : scored;
      const result = {
        ...judged,
        factors: judged.factors.map((fa) =>
          fa.unknown && ((fa.key === "kp" && kpLoading) || (fa.key === "gnss" && skyLoading))
            ? { ...fa, detail: t("Loading…") }
            : fa.key === "kp" && kpHour != null
            ? { ...fa, detail: `${kpLevel(kpHour, t).label} (Kp ${kpHour.toFixed(1)})` }
            : fa.key === "ceiling" && clearance != null && fa.status !== "no-go"
              ? { ...fa, detail: t("{height} below base", { height: fmt.height(clearance) }) }
              : fa,
        ),
      };
      return { i, t: time, prof, atAlt, gustAtAlt, ceiling, result };
    });
  }, [f, now, altitudeM, profile, kpSeries, kpCurrent, kpLoading, skyTimeline, skyLoading, loc.lat, loc.lon, fmt, t, alerts, known, doubt, checked, say, gales, sea.farther, sea.asking, sea.unknown, sea.partial, loc.name]);

  if (failed)
    return (
      <>
        {warned.opening.world && <NobodyWarns model={warned} />}
        <LoadFailed query={forecast} what="the forecast" />
      </>
    );
  if (!f || !hours.length)
    return (
      <div className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-12" aria-busy="true">
        <Skeleton className="h-64 lg:col-span-5" />
        <Skeleton className="h-64 lg:col-span-7" />
        <Skeleton className="h-36 lg:col-span-12" />
        <Skeleton className="h-64 lg:col-span-7" />
        <Skeleton className="h-64 lg:col-span-5" />
      </div>
    );

  const cur = hours[0]!;
  const shear = cur.prof.length >= 3 ? bulkShear(cur.prof[0]!, cur.prof.find((p) => p.heightM === 120) ?? cur.prof[cur.prof.length - 1]!) : null;
  const hourFmt = fmtIn(f.timezone, { hour: "numeric" }, t.locale);
  const profileName = t(profile.name);
  const best = (() => {
    let run: typeof hours = [];
    let bestRun: typeof hours = [];
    for (const h of hours) {
      if (h.result.status === "go") run.push(h);
      else run = [];
      if (run.length > bestRun.length) bestRun = [...run];
    }
    return bestRun;
  })();
  const kpNow = kpCurrent;
  const kpNowLevel = kpNow != null ? kpLevel(kpNow, t) : null;
  const kpBars: SeriesDef & { colorFor?: (v: number) => string } = {
    key: "kp",
    label: "Kp",
    color: "var(--color-series-1)",
    values: (kpSeries ?? []).map((p) => p.kp),
    kind: "bar",
    format: (v) => v.toFixed(1),
    axisFormat: (v) => String(Math.round(v)),
    // Storm-level bars take their status colour (G1–G2 caution, G3+ no-go).
    colorFor: (v) => {
      const { status } = kpLevel(v);
      return status === "go" ? "var(--color-series-1)" : statusColor(status);
    },
  };
  const da = f.current.surfacePressure != null && f.current.temp != null ? densityAltitudeM(f.current.surfacePressure, f.current.temp) : null;
  const profileMax = Math.max(profile.maxWindMs, ...cur.prof.map((x) => x.speedMs));

  return (
    <>
      <h1 className="sr-only">{t("UAV pilot")}</h1>
      {!forecast.isPlaceholderData && <ForecastNotice f={f} className="mb-5" />}
      {/* A good hour here knows of no warnings: then the country's own are shown. In Canada its own list is asked. */}
      {!warnedByCanada(loc, f.timezone) && <NobodyWarns model={warned} />}
      {/* A gale off the beach would count here: silence isn't none. */}
      {warnedByCanada(loc, f.timezone) && seaNear(loc) && !sea.asking && (sea.unknown || !sea.canada) ? <NoSeaWarnings /> : (sea.unknown || sea.partial) && <p className="mb-5 border-l-[3px] border-caution py-1 pl-3 text-sm text-ink">{sea.unknown ? t("We can't check the warnings for the water right now.") : `${t("Some warnings for the water may be missing")}.`}</p>}
      <Sections cols="lg" rule={false} className="lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Section title={t("Flight conditions")} subtitle={t("{profile} at {height} AGL", { profile: profileName, height: fmt.height(altitudeM) })} className="flex flex-col">
          <div className="@container flex flex-1 flex-col">
            <div className="mb-4 grid grid-cols-1 gap-4 @min-[22rem]:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] @min-[22rem]:gap-6">
              <ScoreReadout
                score={cur.result.score}
                color={statusColor(cur.result.status)}
                label={t("Flyability score")}
                caption={<StatusText status={cur.result.status} label={t(VERDICT[cur.result.status])} />}
              />
              <div className="min-w-0 space-y-3">
                <p className="text-[0.90625rem] leading-[1.3125rem] text-ink-2">
                  {rich(
                    cur.atAlt
                      ? t("Wind at altitude {wind} from {dir}, gusts to {gust}.", { dir: t(compassPoint(cur.atAlt.dirDeg)) })
                      : t("Wind at altitude {wind}, gusts to {gust}."),
                    {
                      wind: <span className="font-semibold text-ink tabular">{fmt.wind(cur.atAlt?.speedMs)}</span>,
                      gust: <span className="font-semibold text-ink tabular">{fmt.wind(cur.gustAtAlt)}</span>,
                    },
                  )}
                </p>
                {best.length ? (
                  <Figure
                    label={t("Best window")}
                    value={`${hourFmt.format(best[0]!.t)}–${hourFmt.format(best[best.length - 1]!.t + 3_600_000)}`}
                    sub={t("{n} h of go conditions", { n: best.length })}
                  />
                ) : (
                  <Figure label={t("Best window")} value={t("No window")} sub={t("No hour in the next 24 is clear to fly")} />
                )}
              </div>
            </div>

            <div className="mt-auto grid grid-cols-1 gap-3 border-t border-line pt-4 @min-[32.5rem]:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <label className="block">
                  <span className="note mb-1.5 block">{t("Airframe")}</span>
                  <span className="relative block">
                    <select
                      value={profile.id}
                      onChange={(e) => setDrone({ profileId: e.target.value })}
                      aria-describedby={airframeHintId}
                      className="h-9 w-full appearance-none truncate rounded-[var(--radius-control)] border border-line bg-surface-2 pr-8 pl-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11"
                    >
                      {DRONE_PROFILES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {t(p.name)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-2" aria-hidden />
                  </span>
                </label>
                <p id={airframeHintId} className="note mt-1">
                  {t("Wind limit {wind}", { wind: fmt.wind(profile.maxWindMs) })}
                </p>
              </div>
              <div className="min-w-0">
                <p className="note mb-1.5">{t("Flight altitude")}</p>
                <Segmented
                  ariaLabel={t("Flight altitude")}
                  stretch
                  value={altitudeM}
                  onChange={(altitudeM) => setDrone({ altitudeM })}
                  options={altOptions.map((m) => ({ value: m, label: fmt.height(m) }))}
                />
              </div>
            </div>
          </div>
        </Section>

        <Section title={t("Factors")} subtitle={t("What sets the score this hour")}>
          <div className="@container">
            <ul className="grid grid-cols-1 @min-[30rem]:grid-cols-2 @min-[30rem]:gap-x-8">
              {cur.result.factors.map((fa) => (
                <li
                  key={fa.key}
                  className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 border-t border-line py-2.5 first:border-t-0 first:pt-0 @min-[30rem]:nth-2:border-t-0 @min-[30rem]:nth-2:pt-0"
                >
                  <span className="min-w-min flex-1">
                    <span className="block text-sm font-semibold text-ink">{fa.label}</span>
                    <span className="note block">{fa.detail}</span>
                  </span>
                  <StatusText status={fa.status} className="shrink-0" />
                </li>
              ))}
            </ul>
            <WaterCredit alerts={gales} className="mt-3" />
          </div>
        </Section>
      </Sections>

      <Sections>
        <FlightWindows hours={hours} timeZone={f.timezone} />
      </Sections>

      <Sections cols="lg" className="lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Section title={t("Winds aloft")} subtitle={t("{height} AGL against the {profile} limit", { height: fmt.height(altitudeM), profile: profileName })}>
          <TimeSeriesChart
            ariaLabel={t("Wind and gust at flight altitude, next 24 hours")}
            times={hours.map((h) => h.t)}
            height={190}
            timeZone={f.timezone}
            yDomain={[0, null]}
            thresholds={[{ value: convertWind(profile.maxWindMs, fmt.units.wind), label: t("Limit {wind}", { wind: fmt.wind(profile.maxWindMs) }) }]}
            series={[
              { key: "w", label: t("Wind at altitude"), color: "var(--color-series-1)", values: hours.map((h) => (h.atAlt ? convertWind(h.atAlt.speedMs, fmt.units.wind) : null)), kind: "area", format: (v) => `${Math.round(v)}` },
              { key: "g", label: t("Gust"), color: "var(--color-series-2)", values: hours.map((h) => (h.gustAtAlt != null ? convertWind(h.gustAtAlt, fmt.units.wind) : null)), dashed: true, format: (v) => `${Math.round(v)}` },
            ]}
          />
        </Section>

        <Section title={t("Vertical profile")} subtitle={t("Low-level wind and shear, now")}>
          <ul aria-label={t("Wind by height")} className="divide-y divide-line">
            {cur.prof.map((p, k) => (
              <li key={p.heightM} className="grid grid-cols-[minmax(min(3.5rem,16vw),max-content)_minmax(0,1fr)_minmax(min(4.5rem,20vw),max-content)_minmax(min(3.5rem,16vw),max-content)] items-center gap-2.5 py-2.5 text-sm first:pt-0 max-[14rem]:grid-cols-[minmax(max-content,1fr)_max-content_max-content] max-[14rem]:gap-x-[10px] max-[14rem]:text-[min(0.875rem,6.25vw)] max-[14rem]:leading-tight">
                <span className="text-ink-2 tabular">{fmt.height(p.heightM)}</span>
                <span className="relative h-2 rounded-[2px] bg-surface-3 max-[14rem]:order-last max-[14rem]:col-span-3">
                  <span
                    className="block h-full rounded-[2px]"
                    style={{ width: `${(p.speedMs / profileMax) * 100}%`, background: LEVEL_COLORS[LEVELS.indexOf(p.heightM as (typeof LEVELS)[number])] ?? LEVEL_COLORS[k] }}
                  />
                  <span aria-hidden className="absolute -inset-y-1 -ml-px w-px bg-nogo" style={{ left: `${(profile.maxWindMs / profileMax) * 100}%` }} />
                </span>
                <span className="text-right font-semibold text-ink tabular">{fmt.wind(p.speedMs)}</span>
                <span className="flex items-center gap-1 text-ink-2">
                  <ArrowUp className="size-3.5 shrink-0" style={{ transform: `rotate(${(p.dirDeg + 180) % 360}deg)` }} aria-hidden />
                  <span>
                    <span className="sr-only">{t("From {dir}", { dir: t(compassPoint(p.dirDeg)) })}</span>
                    <span aria-hidden>{t(compassPoint(p.dirDeg))}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="note mt-2">
            {t("The red line marks the {profile} limit of {wind}. Arrows point downwind.", { profile: profileName, wind: fmt.wind(profile.maxWindMs) })}
          </p>
          {shear && (
            <div className={cn(FIGURES, "mt-4 border-t border-line pt-4")}>
              <Figure label={t("Bulk shear")} value={fmt.wind(shear.deltaMs)} sub={`${fmt.height(10, false)}–${fmt.height(120)}`} />
              {fmt.units.height === "ft" ? (
                <Figure label={t("Per 100 ft")} value={fmt.wind(shear.per100m * 0.3048)} sub={sentence(t(shear.classification))} />
              ) : (
                <Figure label={t("Per 100 m")} value={fmt.wind(shear.per100m)} sub={sentence(t(shear.classification))} />
              )}
              <Figure label={t("Veer")} value={`${shear.veerDeg > 0 ? "+" : ""}${Math.round(shear.veerDeg)}°`} sub={Math.round(shear.veerDeg) === 0 ? t("Steady") : shear.veerDeg > 0 ? t("Veering") : t("Backing")} />
            </div>
          )}
        </Section>
      </Sections>

      <Sections cols="lg" className="lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)] lg:gap-x-8 xl:gap-x-12">
        <Section title={t("Planetary K-index")} subtitle={t("NOAA SWPC, observed and forecast")} className="flex flex-col">
          {kp.error ? (
            <ErrorNote error={kp.error} what="the Kp data" />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-min">
                  <p className="note">{t("Now")}</p>
                  <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className={FIGURE_2}>{kpNow != null ? kpNow.toFixed(1) : "—"}</span>
                    {kpNowLevel && <StatusText status={kpNowLevel.status} label={kpNowLevel.label} />}
                  </p>
                </div>
                <Figure label={t("Next 24 h max")} value={kp.data?.maxNext24h?.toFixed(1) ?? "—"} className="shrink-0 text-right" />
              </div>
              <div className="mt-3 flex-1">
                {kp.data ? (
                  <TimeSeriesChart
                    ariaLabel={t("Kp index, past and forecast")}
                    times={(kpSeries ?? []).map((p) => Date.parse(p.time))}
                    height={wide ? 150 : 110}
                    timeZone={f.timezone}
                    yDomain={[0, 9]}
                    now={now}
                    thresholds={[{ value: 5, label: "G1", color: "var(--color-caution)" }]}
                    series={[kpBars]}
                  />
                ) : (
                  <Skeleton className="h-[110px] lg:h-[150px]" />
                )}
              </div>
              <p className="note mt-3">{t("Kp 5 or higher degrades GNSS accuracy and magnetometer heading.")}</p>
            </>
          )}
        </Section>

        <Section title={t("Satellite visibility")} subtitle={t("GNSS, SGP4 from CelesTrak elements")}>
          {gnss.error ? (
            <ErrorNote error={gnss.error} what="the satellite elements" />
          ) : !sky ? (
            <Skeleton className="h-56" />
          ) : (
            <div className="@container">
              <div className="grid grid-cols-1 items-center gap-4 @min-[26rem]:grid-cols-[minmax(0,200px)_minmax(0,1fr)] @min-[26rem]:gap-5">
                <SkyPlot sats={sky.sats} size={200} className="mx-auto" />
                <div className="min-w-0">
                  <div className="grid grid-cols-2 gap-3">
                    <Figure label={t("In view")} value={sky.count} sub={t("Above 10° mask")} />
                    <Figure label="PDOP" value={sky.dop ? sky.dop.pdop.toFixed(1) : "—"} sub={sky.dop ? `HDOP ${sky.dop.hdop.toFixed(1)}` : undefined} />
                  </div>
                  <ul className="mt-3 divide-y divide-line border-t border-line" aria-label={t("Satellites by constellation")}>
                    {CONSTELLATIONS.map((c) => (
                      <li key={c} className="flex items-center gap-2 py-2 text-sm">
                        <svg width={12} height={12} className="shrink-0" aria-hidden>
                          <Marker shape={CONSTELLATION_STYLE[c].shape} x={6} y={6} r={4} color={CONSTELLATION_STYLE[c].color} />
                        </svg>
                        <span className="min-w-0 flex-1 text-ink-2">{c}</span>
                        <span className="font-semibold text-ink tabular">{sky.byConstellation[c]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </Section>

        <Section title={t("Ceiling and visibility")} subtitle={t("Current hour")} className="flex flex-col">
          <div className={cn(FIGURES, "mb-4 lg:flex-col lg:gap-4 lg:*:flex-none")}>
            <Figure
              label={t("Ceiling (est.)")}
              value={!cur.ceiling ? "—" : cur.ceiling.baseM != null ? fmt.height(cur.ceiling.baseM) : t("Unlimited")}
              sub={!cur.ceiling ? t("No data") : cur.ceiling.baseM != null ? t("{pct}% {layer} cover", { pct: Math.round(cur.ceiling.coverPct), layer: t(cur.ceiling.layer) }) : t("No BKN/OVC")}
            />
            <Figure label={t("Visibility")} value={fmt.visibility(f.hourly.visibility[cur.i])} sub={t("3 SM minimum")} />
            <Figure label={t("Density altitude")} value={da != null ? fmt.height(da) : "—"} sub={t("Lift and battery")} />
          </div>
          <p className="note mt-auto border-t border-line pt-3">{t("Check airspace (LAANC or B4UFLY) and NOTAMs before every flight.")}</p>
        </Section>
      </Sections>
    </>
  );
}

/** The page as it opens: under the place's warnings, once those are known. */
export const DroneModePage = () => (
  <UnderWarnings>
    <DroneMode />
  </UnderWarnings>
);
