"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { knownAlerts, qk } from "@/hooks/queries";
import { knownAt } from "@/lib/warnings-age";
import type { Forecast } from "@/lib/api/open-meteo";
import type { AlertsResponse } from "@/lib/api/types";
import { withDaysNow } from "@/lib/alerting/asks";
import { forPhoneClock, widgetSnapshot, type WidgetSnapshot } from "@/lib/alerting/widget";
import { saysAll } from "@/lib/alerting/known-list";
import { warnedByCanada } from "@/lib/canada";
import { canadaLangOf } from "@/lib/canada-details";
import { deviceLangs } from "@/lib/i18n/lang";
import { ownTime, trueNow } from "@/lib/feeds/true-time";
import { translator, type Lang } from "@/lib/i18n/core";
import { nativeAlerts, nativeAlertsAvailable } from "@/lib/native/storm-alerts";
import { CURRENT_PLACE_ID, type WatchConfig } from "@/lib/alerting/types";
import { writeShared } from "@/lib/native/runner-bridge";
import { syncRunner } from "@/lib/native/sync-runner";
import { storedForecast } from "@/lib/stored-forecast";
import type { ClimateResponse } from "@/lib/feeds/climate";
import type { ForecasterNotesResponse } from "@/lib/feeds/forecaster-notes";
import { widgetNote } from "@/lib/widget-note";
import type { wordNear } from "@/hooks/word-near";
import { forecastSource } from "@/lib/forecast-sources";
import { selectActiveTheme, useAddonsStore } from "@/store/addons-store";
import { useAppStore, type AppLocation } from "@/store/app-store";

/** The place the widget shows: one's own, once warnings are on, and else the one on the screen. */
export const widgetPlace = (cfg: WatchConfig, shown: AppLocation): AppLocation => {
  const own = cfg.settings.enabled && cfg.settings.watchCurrent && cfg.places.find((p) => p.id === CURRENT_PLACE_ID);
  return own && !own.example && !(own.lat === shown.lat && own.lon === shown.lon) ? { name: own.name, lat: own.lat, lon: own.lon, country: own.country, source: "search" } : shown;
};

/** The forecast as Daily has it, with the word and the temperature of an airport nearby once one has answered (hooks/use-now-word), and until when that's good; null where it changes neither. */
function withWord(qc: QueryClient, loc: AppLocation, f: Forecast, now: number): { f: Forecast; until: number | null } {
  const word = qc.getQueryData<Awaited<ReturnType<typeof wordNear>>>(["aviation", "word", loc.lat, loc.lon]);
  if (!word) return { f, until: null };
  const said = word.onto(f, now);
  const changed = said.current.temp !== f.current.temp || said.current.code !== f.current.code;
  return { f: said, until: changed && word.until > now && word.until < Infinity ? word.until : null };
}

/** The widget snapshot for a place from whatever the app has loaded, with today's highlight. */
export function buildWidget(qc: QueryClient, loc: AppLocation, unit: "F" | "C", lang: Lang = "en") {
  const now = trueNow();
  const loaded = qc.getQueryData<Forecast>(qk.forecast(loc));
  const f = loaded ? withDaysNow(loaded) : null;
  const local = knownAlerts(qc, loc).here;
  const climate = qc.getQueryData<ClimateResponse>(qk.climate(loc)) ?? null;
  const notes = qc.getQueryData<ForecasterNotesResponse>(qk.forecasterNotes(loc)) ?? null;
  const note = widgetNote(f, climate, notes, unit, now, translator(lang));
  const page = f && withWord(qc, loc, f, now);
  const widget = widgetSnapshot({ id: CURRENT_PLACE_ID, name: loc.name, lat: loc.lat, lon: loc.lon }, unit, page?.f ?? null, local, now, note, lang, page?.until);
  return { ...forPhoneClock(widget, now, ownTime(now)), warnings: widgetWarnings(qc, loc, f?.timezone ?? null) };
}

/** Whether the widget's silence about warnings means none, and since when: undefined while nobody has answered yet. */
function widgetWarnings(qc: QueryClient, loc: AppLocation, zone: string | null): WidgetSnapshot["warnings"] {
  const own = qc.getQueryState<AlertsResponse>(qk.localAlerts(loc));
  const unsure = { at: null, unsure: true } as const;
  if (!own?.data) return own?.error ? unsure : undefined;
  // Canada's are put there by the background check: this page's list isn't on the widget.
  if (own.data.covered === false) return warnedByCanada(loc, zone) ? undefined : null;
  return saysAll(own.data) ? { at: new Date(knownAt(own)).toISOString() } : unsure;
}

/** The forecast the app has loaded for a location, for Android's own code (lib/stored-forecast); null until there is one. */
function loadedForecast(qc: QueryClient, loc: AppLocation) {
  const f = qc.getQueryData<Forecast>(qk.forecast(loc));
  return f ? storedForecast(loc, withWord(qc, loc, withDaysNow(f), trueNow()).f, trueNow()) : null;
}

/**
 * What the widget gets with the settings. While another town is on the screen the page may have nothing of one's own: then
 * the widget keeps what it has, and the phone's own check brings the rest.
 */
function widgetOf(qc: QueryClient, cfg: WatchConfig, shown: AppLocation, unit: "F" | "C") {
  const place = widgetPlace(cfg, shown);
  const forecast = loadedForecast(qc, place);
  return [place === shown || forecast ? buildWidget(qc, place, unit, cfg.lang ?? "en") : null, forecast] as const;
}

/**
 * The Android app, mounted by ./alert-checks: mirrors the settings to the background runner, which checks while the app is
 * closed, and keeps the home-screen widgets current.
 */
export function KeepWidget({ cfg }: { cfg: WatchConfig }) {
  const qc = useQueryClient();
  const cfgRef = useRef(cfg);
  useEffect(() => {
    cfgRef.current = cfg;
  });

  // ── Android: keep the runner's copy (and the widget's seed data) current ──
  const location = useAppStore((s) => s.location);
  const unit = useAppStore((s) => s.units.temp);
  useEffect(() => {
    const t = setTimeout(() => {
      // Android's own checks can't tell which languages the page goes by.
      const settings = { ...cfg.settings, canadaLang: canadaLangOf(cfg.settings.canadaLang, deviceLangs()) };
      void syncRunner({ ...cfg, settings }, ...widgetOf(qc, cfg, location, unit))
        .catch(() => {})
        // Native notifications (0.4.3+): reschedule and check with the new settings.
        .then(() => (nativeAlertsAvailable() ? nativeAlerts.sync() : undefined))
        .catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [cfg, qc, location, unit]);

  // The widgets match the app's light/dark/system setting (a custom theme's base wins), clock and background choice.
  const themePref = useAppStore((s) => s.theme);
  const customBase = useAddonsStore((s) => selectActiveTheme(s)?.base);
  const widgetTheme = customBase ?? themePref;
  const clock = useAppStore((s) => s.clock);
  const widgetBg = useAppStore((s) => s.widgetBackground);
  const source = useAppStore((s) => s.forecastSource);
  const googleKey = useAppStore((s) => s.googleKey.trim());
  const hydrated = useAppStore((s) => s.hydrated);
  useEffect(() => {
    // After rehydration, so the saved choice isn't overwritten by the default.
    if (!hydrated) return;
    void writeShared({
      theme: widgetTheme,
      clock,
      widgetBg,
      // The forecast source, so the widgets and the background runner use it while the app is closed.
      forecastSource: source,
      forecastModel: forecastSource(source).model ?? "",
      // Only while Google is chosen: otherwise the key has no business outside the app.
      googleKey: source === "google" ? googleKey : "",
    }).catch(() => {});
  }, [widgetTheme, clock, widgetBg, source, googleKey, hydrated]);

  // Refresh the widget whenever new warnings, a new forecast, climate table or forecaster discussion land for the selected location.
  useEffect(() => {
    return qc.getQueryCache().subscribe((e) => {
      const kind = e.query.queryKey[0];
      if (e.type !== "updated" || e.action.type !== "success") return;
      if (kind !== "forecast" && kind !== "climate" && kind !== "forecasterNotes" && !(kind === "alerts" && e.query.queryKey[1] === "local") && !(kind === "aviation" && e.query.queryKey[1] === "word")) return;
      const { location: shown, units } = useAppStore.getState();
      if (!qc.getQueryData<Forecast>(qk.forecast(widgetPlace(cfgRef.current, shown)))) return;
      void syncRunner(cfgRef.current, ...widgetOf(qc, cfgRef.current, shown, units.temp)).catch(() => {});
    });
  }, [qc]);
  return null;
}
