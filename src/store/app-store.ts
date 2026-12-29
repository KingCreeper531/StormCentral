"use client";

import type { NextHourKind } from "@/lib/next-hour/next-hour";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OutlookKind } from "@/lib/api/types";
import type { LatLon } from "@/lib/geo";
import { ALERT_CATEGORIES, type AlertCategory } from "@/lib/alerts";
import { DEFAULT_RING_STEP, FAMILY_ORDER, isRingStep, isSnowMap, isSnowThreshold, SPEEDS, TILTS, type ProductFamily, type RingStep, type SnowMap, type SnowThreshold, type Speed, type TiltPrefix } from "@/lib/setting-values";
import { DEFAULT_FORECAST_SOURCE, goneSource, isForecastSourceId, type ForecastSourceId } from "@/lib/forecast-source-ids";
import { defaultDailyLayout, normalizeDailyLayout, type DailyItem } from "@/lib/daily-layout";
import { isValidClock, isValidZone, setTimePrefs, type ClockPref, type ZonePref } from "@/lib/clock";
import { deviceLangs, isLangPref, resolveLang, type LangPref } from "@/lib/i18n/lang";
import { loadWords } from "@/lib/i18n/words";
import { changeWithNeeds } from "@/lib/needs";
import { AIR_NEEDS, RADAR_NEEDS } from "@/lib/radar/needs";
import { choseTheirPlace } from "@/lib/first-visit";
import type { PlaceKind } from "@/lib/places/places";
import { cleanGaugePicks, pickGauge, type GaugePick } from "@/lib/river-gauges";
import type { PhotoLook } from "@/lib/radar/satellite-map";
import type { SurgeMap } from "@/lib/surge/when";
import type { ThemePref } from "@/lib/theme";
import { cleanUnits, defaultUnitsForLocale, UNIT_PRESETS, type UnitPrefs } from "@/lib/weather/units";
import { isModeId, type ModeId, MODES_WITH_ARCHIVE } from "@/modes/registry";
import { isModelFieldSetting, type ModelFieldSetting } from "@/lib/model-fields/fields";
import { followOtherTabs, sharedSettings } from "./shared-storage";
import { savedIn } from "./late-store";

export interface AppLocation extends LatLon {
  name: string;
  source: "default" | "search" | "gps" | "url";
  /** Two letters, where the search said it (lib/same-spot). */
  country?: string;
}

export interface RadarSettings {
  source: "mosaic" | "site";
  /** ICAO id of the selected WSR-88D (null = nearest to location). */
  site: string | null;
  family: ProductFamily;
  tilt: TiltPrefix;
  frames: number;
  speed: Speed;
  opacity: number;
  crossfade: boolean;
  showWarnings: boolean;
  showOutlook: boolean;
  /** Which SPC Day 1 outlook the outlook overlay shows. */
  outlookKind: OutlookKind;
  /** Our own automatic, unofficial storm outlook, an experiment (lib/auto-outlook). */
  showAutoOutlook: boolean;
  /** Our own chance of rain or storms within the next hour (Experiment; lib/next-hour). */
  showNextHour: boolean;
  nextHourKind: NextHourKind;
  /** Community spotter reports. */
  showReports: boolean;
  /** Official NWS local storm reports. */
  showStormReports: boolean;
  /** NEXRAD storm-cell attributes: hail size, rotation, motion. */
  showCells: boolean;
  /** Tornado vortex signatures: a triangle where a radar found a tight rotation, also with the storm cells off. */
  showTvs: boolean;
  /** GOES satellite imagery under the radar. */
  satellite: SatelliteBand;
  /** Cloud-free satellite pictures of the ground in place of the plain basemap (lib/radar/satellite-map). */
  satelliteMap: boolean;
  /** Those pictures in color or in black and white, where no radar color gets lost on grass, red soil or white roofs. */
  photos: PhotoLook;
  /** Active tropical cyclones: NHC cone, track and forecast points. */
  showTropical: boolean;
  showSites: boolean;
  showTracks: boolean;
  /** HRRR model forecast frames after the live loop (national mosaic). */
  future: boolean;
  /** Future radar: the newest reflectivity scan extrapolated an hour ahead (lib/radar/nowcast). */
  nowcast: boolean;
  /** A phone's time bar has "More" open: the hours after the next one, the key, the speed and the tools. */
  barMore: boolean;
  /** NOAA lightning strike density. */
  showLightning: boolean;
  /** Blend radar pixels when zoomed in (velocity and dual-pol stay sharp). */
  smooth: boolean;
  /** Our own radar map over NOAA's, from zoom 8 in (Experiment; lib/radar/joined). */
  ownMap: boolean;
  /** Its storms are moved to where they should be right now. */
  ownMapMove: boolean;
  /** Reflectivity in colours that red-green colour-blind people can tell apart (lib/radar/safe-colors). Off unless turned on. */
  safeColors: boolean;
  /** Loop history: the latest scans back to back, or spread over 2 or 4 hours. */
  history: RadarHistory;
  /** Warnings tab: square tiles or the dense list. */
  warningsView: "squares" | "list";
  /** Warnings tab: within the search radius, or every active warning in the US. */
  warningsScope: "nearby" | "all";
  /**
   * Which other hazard polygons the radar maps draw besides storm-based
   * warnings (those always show with the warnings overlay): zone/county
   * warnings, watches, advisories, statements, marine products, SPC/WPC
   * discussions.
   */
  alertKinds: AlertCategory[];
  /** Environment Canada's warnings. */
  intlAlerts: boolean;
  /** The official warnings of every other country that we have (lib/world). */
  worldAlerts: boolean;
  /** Radar composites from other countries' weather services, time-matched to the loop. */
  intlRadar: boolean;
  /** Unofficial warnings issued by spotters with Professional mode's WarnGen (signed-in members only). */
  showSpotterWarnings: boolean;
  /** Storm chasers sharing their live position (signed-in members only). Off unless turned on. */
  showChasers: boolean;
  /** Live traffic, wildfire, river and volcano cameras (lib/webcams). Off unless turned on. */
  showCams: boolean;
  /** Range rings around the selected radar site (else the location), every `ringStep` of the distance unit. Off unless turned on. */
  showRings: boolean;
  ringStep: RingStep;
  /** Bearing lines every 30° across the range rings. */
  ringSpokes: boolean;
  /** Buttons that move the map, for whoever can't drag it (map/move-buttons). */
  moveButtons: boolean;
  /** Snow under the radar: WPC's chance of snow for Day 1–3, or NOHRSC's depth now (lib/radar/snow). Off unless turned on. */
  snow: SnowMap;
  /** The snowfall the WPC chance is of: at least 4, 8 or 12 inches. */
  snowThreshold: SnowThreshold;
  /** NOAA NDBC buoys and coastal stations, coloured by wave height (lib/feeds/buoys). Off unless turned on. */
  showBuoys: boolean;
  /** Open-Meteo's 48-hour wave forecast over the sea (lib/api/open-meteo-marine). Off unless turned on. */
  showWaves: boolean;
  /** Aviation weather: airports by flight category, SIGMETs and AIRMETs (lib/aviation). Off unless turned on. */
  showAviation: boolean;
  /** Which places get a sign on the radar map close in (lib/places). Airports and schools unless changed. */
  placeSigns: PlaceKind[];
  /** FEMA's flood zones over the radar, close in (lib/flood-zones). Off unless turned on. */
  showFlood: boolean;
  /** How high the sea may stand: the forecast while a storm surge watch or warning is open, or one category's risk map. Left out until chosen, and checked where it's used (lib/surge/when `surgeChoice`): every page starts with this file. */
  surge?: SurgeMap;
  /** Model map under the radar (Open-Meteo forecast field with a time slider, lib/model-fields). Off unless turned on. */
  modelField: ModelFieldSetting;
  /** Wind particles flowing over the model map. */
  modelParticles: boolean;
}

export type RadarHistory = "latest" | "2h" | "4h";

export type { OutlookKind };
export type SatelliteBand = "off" | "infrared" | "visible";

export interface DroneSettings {
  profileId: string;
  altitudeM: number;
}

export interface AppState {
  /** False until persisted state is restored (gates data fetching). */
  hydrated: boolean;
  mode: ModeId;
  previousMode: ModeId | null;
  location: AppLocation;
  /** They answered where they live, or closed the question (lib/first-visit): it never comes back. */
  placeAsked: boolean;
  /** Notifications were on for the example's place before it was called one: they go on until a place is chosen or they're switched off (lib/first-visit `wasWatched`). */
  exampleWatched: boolean;
  units: UnitPrefs;
  /** Light, dark, or follow the system. */
  theme: ThemePref;
  radar: RadarSettings;
  drone: DroneSettings;
  airLayer: "us_aqi" | "pm2_5";
  /** How far to look for warnings, spotter reports and river gauges. */
  radiusKm: number;
  /** 12- or 24-hour clock, or the device's habit. */
  clock: ClockPref;
  /** Times in the place's zone (yours, with My location on) or always the device's. */
  timeZoneMode: ZonePref;
  /** With My location on, keep updating it as you move. */
  followLocation: boolean;
  /** The saved place as this visit began, unchecked: before a link or anybody went elsewhere (components/alerts/notify-me). */
  began?: unknown;
  /** Android home-screen widgets: on a solid panel, or transparent over the wallpaper. */
  widgetBackground: WidgetBackground;
  /** Where the forecast comes from (chosen at the top of the Daily page). */
  forecastSource: ForecastSourceId;
  /** The name of the source they had picked, when it's no longer in the list: said on Daily until they have seen it. */
  sourceGone: string | null;
  /** The person's own Google Weather API key (kept on this device only). */
  googleKey: string;
  /** Daily page panels: order, column and visibility. */
  dailyLayout: DailyItem[];
  /** App language: a fixed one, or the device's ("auto"). */
  language: LangPref;
  /** Professional mode: adds the Pro workspace (multi-panel radar, sampling, soundings) to the modes. */
  professional: boolean;
  composerOpen: boolean;
  /** The place search is open; "denied": because the location was refused, which it says. */
  paletteOpen: boolean | "denied";
  setMode: (mode: ModeId) => void;
  setLocation: (loc: AppLocation) => void;
  setPlaceAsked: () => void;
  setUnits: (u: Partial<UnitPrefs> | "imperial" | "metric") => void;
  setTheme: (t: ThemePref) => void;
  /** `onAir`: for Broadcast mode's map. */
  setRadar: (r: Partial<RadarSettings>, onAir?: boolean) => void;
  setDrone: (d: Partial<DroneSettings>) => void;
  setAirLayer: (l: AppState["airLayer"]) => void;
  setRadiusKm: (km: number) => void;
  setClock: (c: ClockPref) => void;
  setTimeZoneMode: (z: ZonePref) => void;
  setFollowLocation: (on: boolean) => void;
  setWidgetBackground: (b: WidgetBackground) => void;
  setForecastSource: (s: ForecastSourceId) => void;
  forgetSourceGone: () => void;
  setDailyLayout: (layout: DailyItem[]) => void;
  setGoogleKey: (key: string) => void;
  setLanguage: (l: LangPref) => void;
  setProfessional: (on: boolean) => void;
  setComposerOpen: (open: boolean) => void;
  /** Radar history: the radar views show this past time (epoch ms) instead of now, null when live. Not saved. */
  archiveAt: number | null;
  setArchiveAt: (t: number | null) => void;
  setPaletteOpen: (open: boolean | "denied") => void;
  /** River gauges picked on the Angler page, each for its place (lib/river-gauges). */
  riverGauges: GaugePick[];
  /** Picks a gauge for the place that's selected now. */
  setRiverGauge: (id: string) => void;
  /** The Pro workspace was asked for (a link) while Professional mode is off, so the radar opened. Not saved. */
  proAsked: boolean;
  /** A newcomer hasn't seen the question where they live yet: the example's map waits for it. */
  asksFirst: boolean;
  /** A radar-detected rotation tapped on another page's map (a storm cell's id), until Radar has opened its details. Not saved. */
  cellAsked: string | null;
  /** It was asked for as a detected rotation (TVS), so its details stay open when the next scan shows none. */
  cellTvs: boolean;
  /** Opens Radar on that storm. */
  showRotation: (cell: string, tvs?: boolean) => void;
}

export type WidgetBackground = "solid" | "transparent";

/** Norman, OK — home of the Storm Prediction Center. */
/** Search radius choices: whole miles or kilometres, stored in km. */
export const RADIUS_MI = [25, 50, 100, 200, 300] as const;
export const RADIUS_KM = [50, 100, 150, 300, 500] as const;
export const DEFAULT_RADIUS_KM = 100 * 1.609344;
export const MAX_RADIUS_KM = 500;
/** River gauge searches stop here (USGS limits the area of one request). */
export const MAX_GAUGE_RADIUS_KM = 150;

export const DEFAULT_LOCATION: AppLocation = { lat: 35.2226, lon: -97.4395, name: "Norman, OK", source: "default", country: "US" };

export const DEFAULT_RADAR: RadarSettings = {
  source: "mosaic",
  site: null,
  family: "reflectivity",
  tilt: "N0",
  frames: 12,
  speed: 1,
  opacity: 0.85,
  crossfade: true,
  showWarnings: true,
  showOutlook: false,
  outlookKind: "categorical",
  showAutoOutlook: false,
  showNextHour: false,
  nextHourKind: "rain",
  showReports: true,
  showStormReports: true,
  showCells: true,
  showTvs: true,
  satellite: "off",
  satelliteMap: false,
  photos: "gray",
  showTropical: true,
  showSites: true,
  showTracks: true,
  future: true,
  nowcast: true,
  barMore: false,
  showLightning: true,
  smooth: true,
  ownMap: false,
  ownMapMove: false,
  safeColors: false,
  history: "latest",
  warningsView: "squares",
  warningsScope: "nearby",
  alertKinds: [...ALERT_CATEGORIES],
  intlAlerts: true,
  worldAlerts: true,
  intlRadar: true,
  showSpotterWarnings: true,
  showChasers: false,
  showCams: false,
  showRings: false,
  ringStep: DEFAULT_RING_STEP,
  ringSpokes: false,
  moveButtons: false,
  snow: "off",
  snowThreshold: 4,
  showBuoys: false,
  showWaves: false,
  showAviation: false,
  placeSigns: ["hospital", "airport", "school"],
  showFlood: false,
  modelField: "off",
  modelParticles: true,
};

/** A saved choice, or `fallback` when it isn't one of `choices`: another version of the app wrote it, here or on a synced device. */
const oneOf = <T>(v: unknown, choices: readonly T[], fallback: T): T => (choices.includes(v as T) ? (v as T) : fallback);
const inRange = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;

/** A saved place, or null when it can't be one: every page needs its name and its position. */
export function cleanLocation(v: unknown): AppLocation | null {
  const l = v as Partial<AppLocation> | null | undefined;
  if (!l || !inRange(l.lat, -90, 90) || !inRange(l.lon, -180, 180) || typeof l.name !== "string") return null;
  return { ...l, lat: l.lat, lon: l.lon, name: l.name, source: oneOf(l.source, ["default", "search", "gps", "url"], "search") };
}

/** The signs one can choose. Not only those there are lists for now: a choice is kept until there are. */
const SIGN_KINDS: readonly PlaceKind[] = ["hospital", "airport", "school", "care", "mobileHomes"];

/** Saved radar settings made whole: defaults for anything a previous version didn't store. */
export function normalizeRadar(r: RadarSettings): RadarSettings {
  const kinds = Array.isArray(r.alertKinds) ? r.alertKinds.filter((k): k is AlertCategory => (ALERT_CATEGORIES as readonly string[]).includes(k)) : DEFAULT_RADAR.alertKinds;
  const d = DEFAULT_RADAR;
  return {
    ...r,
    source: oneOf(r.source, ["mosaic", "site"], d.source),
    site: typeof r.site === "string" ? r.site : null,
    family: oneOf(r.family, FAMILY_ORDER, d.family),
    tilt: oneOf(r.tilt, TILTS.map((t) => t.prefix), d.tilt),
    frames: inRange(r.frames, 1, 100) ? r.frames : d.frames,
    speed: oneOf(r.speed, SPEEDS, d.speed),
    opacity: inRange(r.opacity, 0, 1) ? r.opacity : d.opacity,
    history: oneOf(r.history, ["latest", "2h", "4h"], d.history),
    satellite: oneOf(r.satellite, ["off", "infrared", "visible"], d.satellite),
    outlookKind: oneOf(r.outlookKind, ["categorical", "tornado", "hail", "wind"], d.outlookKind),
    warningsView: oneOf(r.warningsView, ["squares", "list"], d.warningsView),
    warningsScope: oneOf(r.warningsScope, ["nearby", "all"], d.warningsScope),
    alertKinds: [...new Set(kinds)],
    intlAlerts: r.intlAlerts !== false,
    worldAlerts: r.worldAlerts !== false,
    intlRadar: r.intlRadar !== false,
    showSpotterWarnings: r.showSpotterWarnings !== false,
    showTvs: r.showTvs !== false,
    showAutoOutlook: r.showAutoOutlook === true,
    showNextHour: r.showNextHour === true,
    nextHourKind: oneOf(r.nextHourKind, ["rain", "storms"], d.nextHourKind),
    showChasers: r.showChasers === true,
    showCams: r.showCams === true,
    showRings: r.showRings === true,
    ringStep: isRingStep(r.ringStep) ? r.ringStep : DEFAULT_RING_STEP,
    ringSpokes: r.ringSpokes === true,
    moveButtons: r.moveButtons === true,
    snow: isSnowMap(r.snow) ? r.snow : "off",
    snowThreshold: isSnowThreshold(r.snowThreshold) ? r.snowThreshold : 4,
    showBuoys: r.showBuoys === true,
    showWaves: r.showWaves === true,
    showAviation: r.showAviation === true,
    // Not `signs`, its first name: that was saved with airports and schools before anybody could choose.
    placeSigns: Array.isArray(r.placeSigns) ? SIGN_KINDS.filter((k) => r.placeSigns.includes(k)) : [...DEFAULT_RADAR.placeSigns],
    showFlood: r.showFlood === true,
    modelField: isModelFieldSetting(r.modelField) ? r.modelField : "off",
    modelParticles: r.modelParticles !== false,
    satelliteMap: r.satelliteMap === true,
    ownMap: r.ownMap === true,
    ownMapMove: r.ownMapMove === true,
    photos: r.photos === "color" ? "color" : "gray",
    safeColors: r.safeColors === true,
    nowcast: r.nowcast !== false,
    barMore: r.barMore === true,
  };
}

/** Before there was black and white the satellite map was in color: for who had it on then, here or in a Pro panel, it stays so. */
function withPhotos(saved: Partial<RadarSettings> | undefined): Partial<RadarSettings> {
  if (saved?.photos) return saved;
  let inPro = false;
  try {
    const pro = JSON.parse(localStorage.getItem("stormcentral:pro") ?? "null") as { state?: { panes?: { satelliteMap?: unknown }[] } } | null;
    inPro = !!pro?.state?.panes?.some((p) => p?.satelliteMap === true);
  } catch {
    /* unreadable, or no storage */
  }
  return { ...saved, photos: saved?.satelliteMap || inPro ? "color" : "gray" };
}

/** Where the settings are kept in the browser's storage. */
export const APP_STORE_KEY = "stormcentral:v1";

/** A page in Spanish waits this long for its words before it goes on in English until they come. */
const WORDS_WAIT_MS = 3000;

/** Saved settings with the best match in place of a forecast source that is no longer in the list, and its name to say so. */
function withoutGone<T extends { forecastSource?: ForecastSourceId; sourceGone?: string | null }>(saved: T): T {
  const name = goneSource(saved.forecastSource);
  return name ? { ...saved, forecastSource: DEFAULT_FORECAST_SOURCE, sourceGone: name } : { ...saved, sourceGone: typeof saved.sourceGone === "string" ? saved.sourceGone : null };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      mode: "daily",
      previousMode: null,
      location: DEFAULT_LOCATION,
      placeAsked: false,
      exampleWatched: false,
      units: { ...UNIT_PRESETS.imperial },
      theme: "system",
      radar: DEFAULT_RADAR,
      drone: { profileId: "sub250", altitudeM: 120 },
      airLayer: "us_aqi",
      radiusKm: DEFAULT_RADIUS_KM,
      clock: "auto",
      timeZoneMode: "auto",
      followLocation: true,
      widgetBackground: "solid",
      forecastSource: DEFAULT_FORECAST_SOURCE,
      sourceGone: null,
      dailyLayout: defaultDailyLayout(),
      googleKey: "",
      language: "auto",
      professional: false,
      composerOpen: false,
      paletteOpen: false,
      proAsked: false,
      asksFirst: false,
      cellAsked: null,
      cellTvs: true,
      showRotation: (cellAsked, cellTvs = true) => {
        set({ cellAsked, cellTvs });
        get().setMode("severe");
      },
      riverGauges: [],
      setRiverGauge: (id) => set((s) => ({ riverGauges: pickGauge(s.riverGauges, s.location, id) })),
      archiveAt: null,
      setArchiveAt: (archiveAt) => set({ archiveAt }),
      setMode: (to) => {
        const cur = get().mode;
        // The Pro workspace only opens with Professional mode on; its link shows the radar otherwise.
        const mode = to === "professional" && !get().professional ? "severe" : to;
        // The radar archive belongs to the radar screens: elsewhere its old warnings would show over live radar.
        if (cur !== mode) set({ mode, previousMode: cur, ...(MODES_WITH_ARCHIVE.has(mode) ? {} : { archiveAt: null }) });
        if (get().proAsked !== (to !== mode)) set({ proAsked: to !== mode });
      },
      setLocation: (location) => set(choseTheirPlace(location) ? { location, placeAsked: true, exampleWatched: false } : { location }),
      setPlaceAsked: () => set({ placeAsked: true }),
      setUnits: (u) =>
        set((s) => ({ units: typeof u === "string" ? { ...UNIT_PRESETS[u] } : { ...s.units, ...u } })),
      setTheme: (theme) => set({ theme }),
      setRadar: (r, onAir = false) => set((s) => ({ radar: changeWithNeeds(s.radar, r, onAir ? AIR_NEEDS : RADAR_NEEDS).settings })),
      setDrone: (d) => set((s) => ({ drone: { ...s.drone, ...d } })),
      setAirLayer: (airLayer) => set({ airLayer }),
      setRadiusKm: (radiusKm) => set({ radiusKm: Math.min(MAX_RADIUS_KM, Math.max(10, radiusKm)) }),
      setClock: (clock) => set({ clock }),
      setTimeZoneMode: (timeZoneMode) => set({ timeZoneMode }),
      setFollowLocation: (followLocation) => set({ followLocation }),
      setWidgetBackground: (widgetBackground) => set({ widgetBackground }),
      setForecastSource: (forecastSource) => set({ forecastSource, sourceGone: null }),
      forgetSourceGone: () => set({ sourceGone: null }),
      setDailyLayout: (layout) => set({ dailyLayout: normalizeDailyLayout(layout) }),
      setGoogleKey: (googleKey) => set({ googleKey: googleKey.trim().slice(0, 200) }),
      setLanguage: (language) => set({ language }),
      // Turning it off while in the Pro workspace goes back to the radar.
      setProfessional: (professional) => set((s) => (!professional && s.mode === "professional" ? { professional, mode: "severe", previousMode: s.mode } : { professional })),
      setComposerOpen: (composerOpen) => set({ composerOpen }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
    }),
    sharedSettings({
      name: APP_STORE_KEY,
      version: 1,
      // Rehydrated from a client effect so SSR markup and first client render match.
      skipHydration: true,
      partialize: (s) => ({ mode: s.mode, riverGauges: s.riverGauges, location: s.location, placeAsked: s.placeAsked, exampleWatched: s.exampleWatched, units: s.units, theme: s.theme, radar: s.radar, drone: s.drone, airLayer: s.airLayer, radiusKm: s.radiusKm, clock: s.clock, timeZoneMode: s.timeZoneMode, followLocation: s.followLocation, widgetBackground: s.widgetBackground, forecastSource: s.forecastSource, sourceGone: s.sourceGone, dailyLayout: s.dailyLayout, googleKey: s.googleKey, language: s.language, professional: s.professional }),
      // And a forecast source that's gone leaves the saved settings for good, or it would be said again on every visit.
      // Also before this tab's changes are written over them: with only the map switched on, the next visit would take it for one from before.
      upgrade: (saved) => ({ ...withoutGone(saved), radar: withPhotos(saved.radar) as RadarSettings, placeAsked: saved.placeAsked ?? choseTheirPlace(saved.location), exampleWatched: saved.exampleWatched ?? false }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        return {
          ...current,
          ...p,
          mode: isModeId(p.mode) ? p.mode : current.mode,
          // Someone who had chosen a place before there was a question has answered it.
          placeAsked: p.placeAsked === true || choseTheirPlace(cleanLocation(p.location) ?? undefined),
          exampleWatched: p.exampleWatched === true,
          began: p.location,
          radar: normalizeRadar({ ...current.radar, ...withPhotos(p.radar) }),
          location: cleanLocation(p.location) ?? current.location,
          drone: {
            profileId: typeof p.drone?.profileId === "string" ? p.drone.profileId : current.drone.profileId,
            altitudeM: inRange(p.drone?.altitudeM, 0, 10_000) ? p.drone.altitudeM : current.drone.altitudeM,
          },
          airLayer: oneOf(p.airLayer, ["us_aqi", "pm2_5"], current.airLayer),
          units: cleanUnits(p.units, current.units),
          radiusKm: typeof p.radiusKm === "number" && p.radiusKm > 0 ? Math.min(MAX_RADIUS_KM, p.radiusKm) : current.radiusKm,
          theme: p.theme === "light" || p.theme === "dark" || p.theme === "system" ? p.theme : current.theme,
          clock: isValidClock(p.clock) ? p.clock : current.clock,
          timeZoneMode: isValidZone(p.timeZoneMode) ? p.timeZoneMode : current.timeZoneMode,
          followLocation: typeof p.followLocation === "boolean" ? p.followLocation : current.followLocation,
          widgetBackground: p.widgetBackground === "transparent" ? "transparent" : "solid",
          forecastSource: ((id) => (isForecastSourceId(id) ? id : current.forecastSource))(withoutGone(p).forecastSource),
          sourceGone: withoutGone(p).sourceGone?.slice(0, 40) || null,
          dailyLayout: normalizeDailyLayout(p.dailyLayout),
          googleKey: typeof p.googleKey === "string" ? p.googleKey.slice(0, 200) : "",
          language: isLangPref(p.language) ? p.language : current.language,
          professional: p.professional === true,
          riverGauges: cleanGaugePicks(p.riverGauges),
          // The Pro workspace only exists while Professional mode is on.
          ...(isModeId(p.mode) && p.mode === "professional" && p.professional !== true ? { mode: "severe" as const } : {}),
        };
      },
      onRehydrateStorage: () => (restored) => {
        // Unreadable saved settings come back as nothing: carry on with the defaults rather than wait forever.
        const state = restored ?? useAppStore.getState();
        // Before anything renders with the restored settings.
        setTimePrefs({ clock: state.clock, zone: state.timeZoneMode });
        // First visit: pick units from the browser locale.
        if (!savedIn(APP_STORE_KEY)) {
          try {
            const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            state.setUnits(defaultUnitsForLocale(navigator.languages?.length ? navigator.languages : [navigator.language], zone));
          } catch {
            /* No room to save them, or saving isn't allowed: they hold for this visit, and the app opens all the same. */
          }
        }
        // The page waits for the words of its language (they're on their way since the start, app/providers): nothing is
        // drawn, saved or notified in English for someone who reads Spanish. Not for long: the weather comes first.
        const ready = () => useAppStore.setState({ hydrated: true });
        const words = loadWords(resolveLang(state.language, deviceLangs()));
        if (words) void Promise.race([words, new Promise((r) => setTimeout(r, WORDS_WAIT_MS))]).then(ready);
        else ready();
      },
    }),
  ),
);

// Ahead of anything on screen, however they change: picked here, in another tab, or synced from another device.
useAppStore.subscribe((s, prev) => {
  if (s.clock !== prev.clock || s.timeZoneMode !== prev.timeZoneMode) setTimePrefs({ clock: s.clock, zone: s.timeZoneMode });
});
// Units, times and language read alike in every tab, and one tab writes the notifications for all. The place, the mode
// and what a map shows stay each tab's own.
followOtherTabs(useAppStore, ["units", "clock", "timeZoneMode", "language", "exampleWatched"]);
