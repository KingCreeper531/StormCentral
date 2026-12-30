"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { HttpError } from "@/lib/api/http";
import { fetchAirQuality, type AirQuality } from "@/lib/api/open-meteo";
import { reverseGeocode } from "@/lib/api/place-names";
import type { BBox } from "@/lib/geo";
import { AQI_ADVICE } from "@/lib/science/aqi-advice";
import { US_AQI_CATEGORIES, usAqiCategory, type PollenLevel, type PollenType } from "@/lib/science/air";
import { bestOutdoorWindow, pm25ToAqi, pollenLevel } from "@/lib/science/pollen";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { fmtIn } from "@/lib/weather/view";
import { useAirQuality } from "@/hooks/queries";
import { useAirGrid } from "@/hooks/later-queries";
import { useIn48 } from "@/hooks/use-in48";
import { useNow } from "@/hooks/use-now";
import { useOpening } from "@/hooks/use-opening";
import { nobodyWarns } from "@/lib/abroad-words";
import { isCanadianZone } from "@/lib/canada";
import { useAppStore } from "@/store/app-store";
import { TimeSeriesChart, type SeriesDef } from "../charts/time-series";
import { rich } from "../daily/rich";
import { HeatLayer } from "../map/layers/heat-layer";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { UserMarker } from "../map/layers/user-marker";
import { MapView } from "../map/map-view";
import { LoadFailed, useNeverLoaded } from "../ui/load-failed";
import { Meter } from "../ui/meter";
import { Skeleton } from "../ui/misc";
import { Row } from "../ui/figures";
import { Figure, LEAD_FIGURE, Section, Sections } from "../ui/section";
import { IconButton } from "../ui/button";
import { useOpenMeteoLinks } from "../ui/open-meteo-links";
import { Segmented } from "../ui/segmented";
import { UnderWarnings } from "../shell/under-warnings";
import { useModeNav } from "../shell/use-mode-nav";
import { useWarningsAge } from "../opening/warnings-age";
import { WorldPart } from "../opening/world-part";

const POLLUTANTS = [
  { key: "pm25", label: "PM2.5", unit: "µg/m³" },
  { key: "pm10", label: "PM10", unit: "µg/m³" },
  { key: "o3", label: "Ozone", unit: "µg/m³" },
  { key: "no2", label: "NO₂", unit: "µg/m³" },
  { key: "so2", label: "SO₂", unit: "µg/m³" },
  { key: "co", label: "CO", unit: "µg/m³" },
] as const;

const POLLEN: { key: PollenType; label: string }[] = [
  { key: "grass", label: "Grass" },
  { key: "birch", label: "Birch" },
  { key: "alder", label: "Alder" },
  { key: "olive", label: "Olive" },
  { key: "ragweed", label: "Ragweed" },
  { key: "mugwort", label: "Mugwort" },
];

/** Ordinal swatch beside the level text (the chip itself stays neutral). */
const LEVEL_SWATCH: Record<PollenLevel, string> = {
  none: "var(--color-line-strong)",
  low: "var(--color-go)",
  moderate: "var(--color-caution)",
  high: "#ff7e00",
  "very high": "var(--color-nogo)",
};

/** A note in the map's corner. */
const MAP_NOTE = "pointer-events-none absolute top-2 left-2 rounded-[var(--radius-control)] border border-line bg-surface-1/95 px-2.5 py-1.5 text-[0.8125rem] leading-[1.0625rem] text-ink-2";

/** AQI category bounds drawn as ticks on the 0–300 meter. */
const AQI_TICKS = [50, 100, 150, 200];

/** The "Unhealthy for Sensitive Groups" category starts above 100. */
const USG_COLOR = US_AQI_CATEGORIES.find((c) => c.level === 2)!.color;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function nowIndex(a: AirQuality, now: number) {
  const t = now / 1000;
  let i = 0;
  while (i + 1 < a.hourly.time.length && a.hourly.time[i + 1]! <= t) i++;
  return i;
}

/** Index and value of the highest reading in the first `hours` entries. */
function peakWithin(values: ReadonlyArray<number | null>, hours: number) {
  let best: { k: number; v: number } | null = null;
  for (let k = 0; k < Math.min(hours, values.length); k++) {
    const v = values[k];
    if (v != null && (!best || v > best.v)) best = { k, v };
  }
  return best;
}

/**
 * On touch screens the embedded map shouldn't trap vertical page scroll:
 * one finger scrolls the page, two fingers pan and zoom the map.
 */
function cooperativeOnTouch(map: MlMap) {
  if (window.matchMedia("(pointer: coarse)").matches) map.cooperativeGestures.enable();
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The colour map needs this zoom; zoomed further out it covers too much of the globe to sample well. */
const MIN_HEAT_ZOOM = 3.5;

/** Air quality at a tapped point on the map. */
function PickedAir({ lat, lon, now, onClose }: { lat: number; lon: number; now: number; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["air-point", lat.toFixed(2), lon.toFixed(2)], queryFn: ({ signal }) => fetchAirQuality(lat, lon, signal), staleTime: 20 * 60_000 });
  // The name has a distance in it ("3 mi N of Norman, OK"): another one in other units or another language.
  const distance = useAppStore((s) => s.units.distance);
  const place = useQuery({ queryKey: ["place-name", lat.toFixed(2), lon.toFixed(2), distance, t.locale], queryFn: ({ signal }) => reverseGeocode(lat, lon, signal, true), staleTime: Infinity, retry: false });
  const a = q.data;
  const i = a ? nowIndex(a, now) : 0;
  const aqi = a?.hourly.usAqi[i] ?? null;
  const cat = usAqiCategory(aqi);
  const pm = a?.hourly.pm25[i];
  const o3 = a?.hourly.o3[i];
  const name = place.data && place.data !== "My location" ? place.data : `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  return (
    <div {...MAP_OVERLAY} role="status" className="overlay absolute right-2 bottom-2 left-2 z-10 flex items-start gap-3 p-3 sm:right-auto sm:w-72">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{name}</p>
        {q.isLoading ? (
          <p className="note mt-1">{t("Loading air quality…")}</p>
        ) : q.error || !a ? (
          <p className="note mt-1">
            {q.error instanceof HttpError && q.error.status === 429
              ? t("The air quality service is busy. Try again in a minute.")
              : t("Couldn't load air quality here. Try again.")}
          </p>
        ) : (
          <>
            <p className="mt-1 flex items-center gap-2 text-sm text-ink">
              {cat && <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: cat.color }} aria-hidden />}
              <span className="text-xl font-[650] tabular">{aqi != null ? Math.round(aqi) : "—"}</span>
              <span className="text-ink-2">{t(cat?.label ?? "US AQI")}</span>
            </p>
            <p className="note mt-0.5 tabular">
              {t("PM2.5 {pm}, ozone {o3}", { pm: pm != null ? `${Math.round(pm)}\u00a0µg/m³` : "—", o3: o3 != null ? `${Math.round(o3)}\u00a0µg/m³` : "—" })}
            </p>
          </>
        )}
      </div>
      <IconButton label={t("Close")} size="sm" onClick={onClose} className="-mt-1 -mr-1">
        <X className="size-4" aria-hidden />
      </IconButton>
    </div>
  );
}

/**
 * Phones: current reading first, then the map, forecast and pollen.
 * Desktop: map and current reading side by side, charts and pollen below.
 */
function AirMode() {
  const t = useT();
  const links = useOpenMeteoLinks();
  const air = useAirQuality(true);
  const failed = useNeverLoaded(air);
  const loc = useAppStore((s) => s.location);
  // (Worked out again once the outline is here.)
  useIn48(loc);
  const layer = useAppStore((s) => s.airLayer);
  const setLayer = useAppStore((s) => s.setAirLayer);
  const now = useNow(60_000);
  const [mapState, setMapState] = useState<{ bbox: BBox; zoom: number } | null>(null);
  // Sample only after the map has settled, not on every step of a pan or zoom.
  const settled = useDebounced(mapState, 700);
  const heatOn = !!mapState && mapState.zoom >= MIN_HEAT_ZOOM;
  const grid = useAirGrid(heatOn && settled ? settled.bbox : null, layer, { pad: 0.5 });
  // A wide, coarse field around the location, fetched once: zooming out shows it at
  // once instead of blank edges while the detailed grid for the new view loads.
  const wide = useAirGrid(heatOn ? { west: loc.lon - 30, east: loc.lon + 30, south: loc.lat - 18, north: loc.lat + 18 } : null, layer);
  const [picked, setPicked] = useState<{ lat: number; lon: number } | null>(null);
  const a = air.data;

  const view = useMemo(() => {
    if (!a) return null;
    const i = nowIndex(a, now);
    const end = Math.min(a.hourly.time.length, i + 48);
    const idx = Array.from({ length: end - i }, (_, k) => i + k);
    return {
      i,
      idx,
      times: idx.map((k) => a.hourly.time[k]! * 1000),
      aqi: idx.map((k) => a.hourly.usAqi[k] ?? null),
      best: bestOutdoorWindow(a.hourly.time, a.hourly.usAqi, now / 1000, 2),
      peak: peakWithin(idx.map((k) => a.hourly.usAqi[k] ?? null), 24),
    };
  }, [a, now]);

  if (failed) return <LoadFailed query={air} what="the air quality" />;

  const aqi = view && a ? a.hourly.usAqi[view.i] : null;
  const cat = usAqiCategory(aqi);
  // Whoever knows another scale has to be told which this is.
  const scale = isCanadianZone(a?.timezone)
    ? t("US scale: up to 50 is good, over 100 is unhealthy for some. Canada's own index goes from 1 to 10+.")
    : nobodyWarns(loc) ? t("US scale: up to 50 is good, over 100 is unhealthy for some.") : null;
  const timeFmt = fmtIn(a?.timezone, { weekday: "short", hour: "numeric" }, t.locale);
  const hourFmt = fmtIn(a?.timezone, { hour: "numeric" }, t.locale);
  const pollenAvailable = a && view ? POLLEN.some((p) => a.hourly[p.key][view.i] != null) : false;
  // Outside Europe there is no pollen model: drop the panel rather than show an empty one.
  const showPollen = !a || !view || pollenAvailable;
  // Bars take their EPA category colour, like the map and the current reading.
  const aqiBars: (SeriesDef & { colorFor?: (v: number) => string }) | null = view
    ? {
        key: "aqi",
        label: t("US AQI"),
        color: "var(--color-series-1)",
        values: view.aqi,
        kind: "bar",
        format: (v) => `${Math.round(v)}`,
        colorFor: (v) => usAqiCategory(v)?.color ?? "var(--color-series-1)",
      }
    : null;

  return (
    <>
      <h1 className="sr-only">{t("Air quality")}</h1>
      <Sections cols="lg" rule={false} className="lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-x-8 xl:gap-x-12">
        <Section title={t("Current air quality")} subtitle={t("US AQI, this hour")} className="lg:order-2">
          {!a || !view ? (
            <Skeleton className="h-72" />
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-x-4">
                <p className={LEAD_FIGURE}>{aqi != null ? Math.round(aqi) : "—"}</p>
                {cat && (
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[0.9375rem] leading-5 font-semibold text-ink">
                      <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: cat.color }} aria-hidden />
                      {t(cat.label)}
                    </p>
                    <p className="note mt-0.5">{t("US AQI")}</p>
                  </div>
                )}
              </div>
              {aqi != null && cat && <Meter value={Math.min(aqi, 300)} max={300} color={cat.color} ticks={AQI_TICKS} label={t("US AQI")} className="mt-3" />}
              {scale && cat && <p className="note mt-2">{scale}</p>}
              {cat && <p className="mt-3 text-[0.90625rem] leading-[1.3125rem] text-ink-2">{t(AQI_ADVICE[cat.level])}</p>}

              {(view.best || view.peak) && (
                <div className="mt-3 divide-y divide-line border-t border-line">
                  {view.best && (
                    <Row
                      label={t("Cleanest 2 h window")}
                      value={`${timeFmt.format(view.best.start * 1000)}–${hourFmt.format(view.best.end * 1000)}`}
                      sub={t("AQI about {n}", { n: Math.round(view.best.meanAqi) })}
                    />
                  )}
                  {view.peak && (
                    <Row
                      label={t("Highest in next 24 h")}
                      value={Math.round(view.peak.v)}
                      sub={`${timeFmt.format(view.times[view.peak.k]!)}, ${t(usAqiCategory(view.peak.v)?.short ?? "")}`}
                    />
                  )}
                </div>
              )}

              <div className="@container mt-3 border-t border-line pt-3">
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 @min-[20rem]:grid-cols-3">
                  {POLLUTANTS.map((p) => {
                    const v = a.hourly[p.key][view.i];
                    return (
                      <Figure
                        key={p.key}
                        label={t(p.label)}
                        value={v != null ? (v >= 100 ? Math.round(v) : v.toFixed(1)) : "—"}
                        sub={p.key === "pm25" && v != null ? `AQI ${pm25ToAqi(v)}` : undefined}
                      />
                    );
                  })}
                </div>
                <p className="note mt-3">{t("Concentrations in µg/m³, hourly model values.")}</p>
                {!pollenAvailable && <p className="note mt-1">{t("No pollen model for this region (CAMS covers Europe only).")}</p>}
              </div>
            </>
          )}
        </Section>

        <Section
          title={t("Air quality map")}
          subtitle={rich(t("CAMS via {name}, {licence}"), links)}
          aria-label={t("Air quality map")}
          action={
            <Segmented
              ariaLabel={t("Map variable")}
              size="sm"
              value={layer}
              onChange={setLayer}
              options={[
                { value: "us_aqi", label: t("US AQI") },
                { value: "pm2_5", label: "PM2.5" },
              ]}
            />
          }
          className="flex flex-col lg:order-1"
        >
          {/* Edge to edge on a phone, framed elsewhere. */}
          <div className="relative h-72 overflow-hidden border-line max-sm:-mx-4 max-sm:border-y sm:h-[clamp(18rem,60dvh,420px)] sm:rounded-[var(--radius-panel)] sm:border lg:h-auto lg:min-h-[420px] lg:flex-1">
            <MapView
              center={loc}
              zoom={6.2}
              onViewChange={(bbox, zoom) => setMapState({ bbox, zoom })}
              onReady={(m) => {
                cooperativeOnTouch(m);
                m.on("click", (e) => setPicked({ lat: e.lngLat.lat, lon: e.lngLat.wrap().lng }));
              }}
            >
              <HeatLayer id="aq-heat-wide" grid={heatOn ? (wide.data ?? null) : null} />
              <HeatLayer grid={heatOn ? (grid.data ?? null) : null} />
              <UserMarker lat={loc.lat} lon={loc.lon} />
            </MapView>
            {mapState && !heatOn && (
              <span {...MAP_OVERLAY} className={MAP_NOTE}>
                {t("Zoom in to see the color map. Tap anywhere for a reading.")}
              </span>
            )}
            {picked && <PickedAir lat={picked.lat} lon={picked.lon} now={now} onClose={() => setPicked(null)} />}
            {heatOn && grid.isFetching && (
              <span {...MAP_OVERLAY} className={MAP_NOTE}>
                {t("Sampling grid…")}
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <p className="note">{layer === "pm2_5" ? t("PM2.5 on the AQI scale") : t("US AQI")}</p>
            <ul aria-label={t("AQI categories")} className="flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-ink-2">
              {US_AQI_CATEGORIES.map((c) => (
                <li key={c.level} className="flex items-center gap-1.5">
                  <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: c.color }} aria-hidden />
                  {t(c.short)}
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </Sections>

      <Sections cols="lg" className={cn("lg:gap-x-8 xl:gap-x-12", showPollen && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <Section title={t("AQI forecast")} subtitle={t("Next 48 hours")}>
          {view && a && aqiBars ? (
            <>
              <TimeSeriesChart
                ariaLabel={t("US AQI, next 48 hours")}
                times={view.times}
                height={170}
                timeZone={a.timezone}
                yDomain={[0, Math.max(100, ...view.aqi.map((v) => v ?? 0))]}
                thresholds={[{ value: 100, label: t("Limit for sensitive groups"), color: USG_COLOR }]}
                series={[aqiBars]}
              />
              {view.idx.some((k) => a.hourly.uv[k] != null) && <div className="mt-4 border-t border-line pt-3">
                <p className="note mb-1">{t("UV index")}</p>
                <TimeSeriesChart
                  ariaLabel={t("UV index, next 48 hours")}
                  times={view.times}
                  height={90}
                  timeZone={a.timezone}
                  yDomain={[0, 11]}
                  series={[
                    {
                      key: "uv",
                      label: t("UV index"),
                      color: "var(--color-series-2)",
                      values: view.idx.map((k) => a.hourly.uv[k] ?? null),
                      kind: "area",
                      format: (v) => v.toFixed(1),
                      axisFormat: (v) => String(Math.round(v)),
                    },
                  ]}
                />
              </div>}
            </>
          ) : (
            <Skeleton className="h-72" />
          )}
        </Section>

        {showPollen && (
          <Section title={t("Pollen")} subtitle={t("Grains per m³, NAB scale")}>
            {!a || !view ? (
              <Skeleton className="h-48" />
            ) : (
              <ul aria-label={t("Pollen by type")} className="divide-y divide-line">
                {POLLEN.map((p) => {
                  const v = a.hourly[p.key][view.i];
                  const lvl = pollenLevel(p.key, v);
                  return (
                    <li key={p.key} className="grid grid-cols-[minmax(0,1fr)_auto_6.25rem] items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
                      <span className="break-words text-ink-2">{t(p.label)}</span>
                      <span className="text-right font-semibold text-ink tabular">{v != null ? Math.round(v) : "—"}</span>
                      {lvl ? (
                        <span className="inline-flex items-center gap-1.5 justify-self-start rounded-[4px] border border-line px-1.5 py-px text-[0.78125rem] font-medium text-ink-2">
                          <span className="size-2 shrink-0 rounded-[1px]" style={{ background: LEVEL_SWATCH[lvl] }} aria-hidden />
                          {sentence(t(lvl))}
                        </span>
                      ) : (
                        <span aria-hidden />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        )}
      </Sections>
    </>
  );
}

/** A warning from abroad that leads, above the page as one of the NWS's is (shell/alert-banner, which has it itself where it has something to say). */
function AbroadFirst() {
  const { select } = useModeNav();
  const model = useOpening({ estimate: false });
  const age = useWarningsAge(model);
  const { world, kind, alerts, storm } = model.opening;
  if (!world || alerts.length || storm || kind === "unknown" || age) return null;
  return (
    <div className="mb-4 hidden overflow-hidden rounded-[var(--radius-panel)] has-[section]:block print:rounded-none forced-colors:rounded-none">
      <WorldPart is="first" model={model} bar onPress={() => select("severe")} />
    </div>
  );
}

/** The page as it opens: under the place's warnings, once those are known. */
export const AirModePage = () => (
  <>
    <AbroadFirst />
    <UnderWarnings>
      <AirMode />
    </UnderWarnings>
  </>
);
