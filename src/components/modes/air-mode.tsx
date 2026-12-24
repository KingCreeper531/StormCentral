"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { HttpError } from "@/lib/api/http";
import { fetchAirQuality, reverseGeocode, type AirQuality } from "@/lib/api/open-meteo";
import type { BBox } from "@/lib/geo";
import { bestOutdoorWindow, pm25ToAqi, pollenLevel, US_AQI_CATEGORIES, usAqiCategory, type PollenLevel, type PollenType } from "@/lib/science/air";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { fmtIn } from "@/lib/weather/view";
import { useAirGrid, useAirQuality } from "@/hooks/queries";
import { useAirNow } from "@/hooks/use-measured-air";
import { movedAhead } from "@/lib/science/measured-air";
import { useNow } from "@/hooks/use-now";
import { useAppStore } from "@/store/app-store";
import { AirCredit } from "../air/air-credit";
import { TimeSeriesChart, type SeriesDef } from "../charts/time-series";
import { rich } from "../daily/rich";
import { HeatLayer } from "../map/layers/heat-layer";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { UserMarker } from "../map/layers/user-marker";
import { MapView } from "../map/map-view";
import { LoadFailed, useNeverLoaded } from "../ui/load-failed";
import { Meter } from "../ui/meter";
import { Row, Skeleton } from "../ui/misc";
import { Figure, LEAD_FIGURE, Section, Sections } from "../ui/section";
import { IconButton } from "../ui/button";
import { useOpenMeteoLinks } from "../ui/open-meteo-links";
import { Segmented } from "../ui/segmented";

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
  const place = useQuery({ queryKey: ["place-name", lat.toFixed(2), lon.toFixed(2)], queryFn: ({ signal }) => reverseGeocode(lat, lon, signal), staleTime: Infinity, retry: false });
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
              {t("PM2.5 {pm}, ozone {o3}", { pm: pm != null ? `${Math.round(pm)} µg/m³` : "—", o3: o3 != null ? `${Math.round(o3)} µg/m³` : "—" })}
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
export function AirMode() {
  const t = useT();
  const links = useOpenMeteoLinks();
  const air = useAirQuality(true);
  const failed = useNeverLoaded(air);
  const loc = useAppStore((s) => s.location);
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

  const nowAir = useAirNow(a, now);
  const { measured } = nowAir;
  const view = useMemo(() => {
    if (!a) return null;
    const usAqi = movedAhead(a.hourly.time, a.hourly.usAqi, measured, now);
    const i = nowIndex(a, now);
    const end = Math.min(a.hourly.time.length, i + 48);
    const idx = Array.from({ length: end - i }, (_, k) => i + k);
    return {
      i,
      idx,
      times: idx.map((k) => a.hourly.time[k]! * 1000),
      aqi: idx.map((k) => usAqi[k] ?? null),
      moved: usAqi.some((v, k) => v !== a.hourly.usAqi[k]),
      best: bestOutdoorWindow(a.hourly.time, usAqi, now / 1000, 2),
      peak: peakWithin(idx.map((k) => usAqi[k] ?? null), 24),
    };
  }, [a, now, measured]);

  if (failed) return <LoadFailed query={air} what="the air quality" />;

  const { aqi } = nowAir;
  const cat = usAqiCategory(aqi);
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
        <Section title={t("Current air quality")} subtitle={nowAir.measured ? t("US AQI, measured nearby") : t("US AQI, this hour")} className="lg:order-2">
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
              <AirCredit air={nowAir} zone={a.timezone} />
              {cat && <p className="mt-3 text-[0.90625rem] leading-[1.3125rem] text-ink">{t(cat.advice)}</p>}

              {(view.best || view.peak) && (
                <div className="mt-3 divide-y divide-line border-t border-line">
                  {view.moved && <p className="note py-2">{t("Our estimate for the next hours:")}</p>}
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
          {measured && usAqiCategory(nowAir.model)?.level !== cat?.level && nowAir.model != null && <p className="note mt-1.5">{t("The map shows a computer model, not the measured value.")}</p>}
        </Section>
      </Sections>

      <Sections cols="lg" className={cn("lg:gap-x-8 xl:gap-x-12", showPollen && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <Section title={t("AQI forecast")} subtitle={view?.moved ? t("Next 48 hours") : t("Next 48 hours, from a computer model")}>
          {view && a && aqiBars ? (
            <>
              <TimeSeriesChart
                ariaLabel={t("US AQI, next 48 hours")}
                times={view.times}
                height={170}
                timeZone={a.timezone}
                yDomain={[0, Math.max(100, ...view.aqi.map((v) => v ?? 0))]}
                thresholds={[{ value: 100, label: t("USG threshold"), color: USG_COLOR }]}
                series={[aqiBars]}
              />
              {view.moved && <p className="note mt-2">{t("From a computer model. For the next 24 hours we move it toward what is measured nearby: our own estimate, not AirNow's.")}</p>}
              <div className="mt-4 border-t border-line pt-3">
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
              </div>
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
