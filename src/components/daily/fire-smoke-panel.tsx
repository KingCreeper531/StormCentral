"use client";

import { NONE_MS } from "@/lib/none";
import { tellsNone } from "@/lib/none-told";
import { Flame } from "lucide-react";
import { useMemo } from "react";
import { useAlertsHere, useLocalAlerts } from "@/hooks/queries";
import { useRecentPrecip, useWildfires } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useUsListTells } from "@/hooks/use-us-list";
import { FEATURED_PLUGINS } from "@/lib/addons/featured-plugins";
import { alertMeaning } from "@/lib/alert-meaning";
import { whenText } from "@/lib/alert-when";
import { begunFirst, whenLine } from "@/lib/alert-when-line";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import { inEffect } from "@/lib/alerts";
import { fireDays, fireSize, FIRE_LEVELS, isRedFlag, smokeOutlook, withFireAlerts } from "@/lib/fire-weather";
import { compassPoint } from "@/lib/geo";
import { alertName } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { rainTotals } from "@/lib/rainfall";
import { usAqiCategory } from "@/lib/science/air";
import { pm25ToAqi } from "@/lib/science/pollen";
import { cn } from "@/lib/utils";
import { clockIn, dayFmtIn } from "@/lib/weather/view";
import { useAddonsStore } from "@/store/addons-store";
import { useAppStore } from "@/store/app-store";
import { Chapter, Fact, HEAD_LINK, type PanelProps } from "./chapter";

const FIRE_EVENT = /red flag|fire|smoke|air quality|air stagnation/i;
const LEVEL_COLOR = ["var(--color-go)", "var(--color-caution)", "var(--color-nogo)", "#a855f7"] as const;
const WILDFIRES = FEATURED_PLUGINS.find((p) => p.id.endsWith("/plugins/wildfires/stormcentral.json"));

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Turn on the bundled Wildfires plugin (perimeters and fire starts) and open the radar map. */
function showFiresOnMap() {
  if (!WILDFIRES) return;
  const st = useAddonsStore.getState();
  if (!st.plugins.some((p) => p.id === WILDFIRES.id)) useAddonsStore.getState().install(WILDFIRES);
  useAddonsStore.getState().setPlugin(WILDFIRES.id, { enabled: true });
  useAddonsStore.getState().setLayerVisible(WILDFIRES.id, "fire-incidents", true);
  useAppStore.getState().setMode("severe");
}

/**
 * Fire weather for the next three days (humidity and wind, hour by hour),
 * smoke and haze, fire-weather alerts and active wildfires nearby.
 */
export function FireSmokePanel({ f, air, now, className, fold }: PanelProps & { f: Forecast; air: AirQuality | undefined; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const alerts = useAlertsHere();
  const fires = useWildfires();
  const recent = useRecentPrecip();
  const official = useMemo(() => alerts.filter((a) => FIRE_EVENT.test(a.event)).sort((a, b) => b.rank - a.rank), [alerts]);
  const days = withFireAlerts(fireDays(f, now, 3), inEffect(official, now));
  // An official warning is the heading: "Fire danger is low" would contradict one that starts tomorrow.
  const redFlag = inEffect(official, now).filter(isRedFlag).sort(begunFirst(now))[0];
  const fireAlerts = inEffect(official, now).filter((a) => a !== redFlag);
  const smoke = air ? smokeOutlook(air, now) : null;
  const dry = recent.data ? rainTotals(recent.data, now).dryDays : null;
  const dayFmt = dayFmtIn(f.timezone, { weekday: "short" }, t.locale);
  const nearby = fires.data?.fires ?? [];
  const aqiNow = smoke?.now != null ? usAqiCategory(pm25ToAqi(smoke.now)) : null;

  const level = (l: number) => t(FIRE_LEVELS[l]!.toLowerCase());
  const longDay = dayFmtIn(f.timezone, { weekday: "long" }, t.locale);
  const name = t("Fire and smoke");
  const first = days[0];
  const title = redFlag ? [alertName(t.lang, redFlag), whenText(redFlag, f.timezone, now, t)].filter(Boolean).join(" ") : first?.level != null ? t("Fire danger is {level}", { level: level(first.level) }) : t("No data on fire danger");
  const worst = days.reduce((a, b) => ((b.level ?? -1) > (a.level ?? -1) ? b : a), days[0]!);
  const unknown = !days.length || days.some((d) => d.level == null);
  const ahead =
    !first || days.length < 2 || worst.level == null
      ? null
      : worst.level > Math.max(first.level ?? 0, 0)
        ? t("{level} on {day}", { level: sentence(level(worst.level)), day: longDay.format(worst.time) })
        : unknown || first.level == null
          ? null
          : t(days.every((d) => d.level === first.level) ? "Through {day}" : "Not above that through {day}", { day: longDay.format(days.at(-1)!.time) });
  // Where the National Weather Service doesn't warn there is no local office of it.
  const abroad = useLocalAlerts().data?.covered === false;
  // The list has the fires of the US only.
  const tells = useUsListTells(useAppStore((s) => s.location), fires.data?.radiusKm);
  const wild =
    fires.data &&
    (nearby.length > 0 || tellsNone(fires, now, NONE_MS.fires)) &&
    (nearby.length === 0
      ? tells && t(tells === "us" ? "No active US wildfires within {distance}." : "No active wildfires within {distance}.", { distance: fmt.distanceKm(fires.data.radiusKm) })
      : t.plural(nearby.length, tells === "all" ? "{n} active wildfire within {distance}." : "{n} active US wildfire within {distance}.", tells === "all" ? "{n} active wildfires within {distance}." : "{n} active US wildfires within {distance}.", { distance: fmt.distanceKm(fires.data.radiusKm) }));

  // With room, the heading and its notes stand beside the figures; fire alerts go between them, across.
  const beside = fireAlerts.length === 0;
  const chapter = (
    <Chapter
      name={name}
      title={title}
      subtitle={fold ? t("Fire weather from humidity and wind; smoke from PM2.5") : undefined}
      className={cn("@min-[62rem]:grid @min-[62rem]:grid-cols-[18.5rem_minmax(0,1fr)] @min-[62rem]:grid-rows-[auto_1fr] @min-[62rem]:gap-x-7", !beside && "@min-[62rem]:[&>header]:col-span-full", className)}
      fold={fold}
      icon={Flame}
      line={fireAlerts[0] ? alertName(t.lang, fireAlerts[0]) : redFlag ? (first?.level != null && worst.level! > first.level ? ahead : worst?.level != null && t("Fire danger is {level}", { level: level(worst.level) })) : [ahead, smoke && (smoke.now == null ? t("No data on smoke") : t(smoke.label))].filter(Boolean).join(". ")}
    >
      {fireAlerts.length > 0 && (
        <ul className="col-span-full mb-4 border-t border-line">
          {fireAlerts.map((a) => (
            <li key={a.id} className="flex items-center gap-2.5 border-b border-line py-2">
              <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: a.color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.90625rem] leading-5 font-semibold text-ink">{alertName(t.lang, a)}</span>
                <span className="note block">{whenLine(a, f.timezone, now, t)}</span>
                <span className="note block empty:hidden">{alertMeaning(a, now, t)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="note mb-4 space-y-1 empty:hidden @min-[62rem]:mb-0">
        {dry != null && dry >= 3 && <p>{t("{n} days since meaningful rain, so vegetation is drying out.", { n: dry })}</p>}
        {unknown && <p className="text-ink">{t("The forecast is missing humidity or wind for some of these days. Be careful with fire until it's known.")}</p>}
        {!fold && <p>{t("Fire weather from humidity and wind; smoke from PM2.5")}</p>}
      </div>
      <div className={cn("grid gap-x-7 gap-y-4 @min-[62rem]:grid-cols-[minmax(0,3fr)_minmax(0,1.6fr)]", beside && "@min-[62rem]:col-start-2 @min-[62rem]:row-span-2 @min-[62rem]:row-start-1")}>
        <ol className="flex flex-wrap gap-x-4 gap-y-3 *:min-w-min *:flex-1">
          {days.map((d, i) => (
            <li key={d.time}>
              <Fact
                label={i === 0 ? t("Today") : dayFmt.format(d.time)}
                value={
                  <span className="inline-flex items-center gap-2">
                    {d.level == null ? t("No data") : sentence(level(d.level))}
                    {!!d.level && <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: LEVEL_COLOR[d.level] }} />}
                  </span>
                }
                sub={t("Humidity {pct}, gusts {wind}", { pct: fmt.percent(d.minRh), wind: fmt.wind(d.maxGust) })}
              />
            </li>
          ))}
        </ol>
        <div>
          {smoke && (
            <Fact
              label={`${t("Smoke and haze")}${smoke.now != null ? `, PM2.5 ${Math.round(smoke.now)} µg/m³${aqiNow ? ` (${t(aqiNow.label)})` : ""}` : ""}`}
              value={t(smoke.label)}
              sub={
                <>
                  <span className="block">{t(smoke.detail)}</span>
                  {smoke.peak != null && smoke.now != null && smoke.peak > Math.max(15, smoke.now * 1.5) && smoke.peakTime && (
                    <span className="block font-semibold text-ink">
                      {t("Worsening: up to {n}\u00a0µg/m³ around {day} {time}", {
                        n: Math.round(smoke.peak),
                        day: dayFmt.format(smoke.peakTime),
                        time: clockIn(f.timezone, smoke.peakTime, t.locale),
                      })}
                    </span>
                  )}
                </>
              }
            />
          )}
          <p className="note mt-1">
            {wild} {t(abroad ? "Guidance only. Official fire danger comes from your country's weather service and fire agencies." : "Guidance only. Official fire danger comes from your local NWS office's Red Flag Warnings and fire agencies.")}
          </p>
        </div>
      </div>
      {nearby.length > 0 && (
        <div className="col-span-full mt-4 border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[0.90625rem] leading-5 font-semibold text-ink">{t("Active wildfires nearby")}</h3>
            {WILDFIRES && (
              <button type="button" onClick={showFiresOnMap} className={HEAD_LINK}>
                {t("Show on map")}
              </button>
            )}
          </div>
          <ul className="mt-1.5 grid gap-x-12 @min-[44rem]:grid-cols-2">
            {nearby.slice(0, 4).map((w) => (
              <li key={`${w.name}-${w.lat}-${w.lon}`} className="flex items-baseline justify-between gap-x-3 border-t border-line py-2 max-[17rem]:flex-wrap">
                <span className="flex min-w-0 items-baseline gap-2">
                  <Flame className="size-4 shrink-0 translate-y-0.5 text-nogo" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-[0.90625rem] leading-5 font-semibold text-ink">{w.name === "Unnamed fire" ? t(w.name) : w.name}</span>
                    <span className="note block tabular">
                      {fireSize(w, t)}
                    </span>
                  </span>
                </span>
                <span className={cn("shrink-0 text-[0.84375rem] tabular", w.distanceKm < 40 ? "font-semibold text-nogo" : "text-ink-2")}>
                  {fmt.distanceKm(w.distanceKm)} {t(compassPoint(w.bearingDeg))}
                </span>
              </li>
            ))}
          </ul>
          {nearby.length > 4 && <p className="note mt-1">{t("and {n} more", { n: nearby.length - 4 })}</p>}
        </div>
      )}
    </Chapter>
  );
  return <div className="@container">{chapter}</div>;
}
