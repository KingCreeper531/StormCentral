import type { Lang } from "../i18n/lang";
import type { CanadaLang } from "../canada-details";
import type { ClockPref } from "../clock";
import type { MyPlace } from "./my-place";
import type { DistanceUnit, PrecipUnit, TempUnit, WindUnit } from "../weather/units";

/** A place the user wants warnings and custom alerts for. */
export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Two letters, where the search said it (lib/same-spot). */
  country?: string;
  /** Nobody chose it: the example's, for whoever has had its warnings all along (./named-place). */
  example?: true;
}

/** Id of one's own place, which looking at another town doesn't change (./my-place). It was the town on the screen before there was one. */
export const CURRENT_PLACE_ID = "current";
/** What the id of the town on the screen begins with, for whom that is watched too: its spot follows, as looking elsewhere is no move of a place that was told. */
export const LOOKING_PLACE_ID = "looking:";

export type RuleMetric = "temp" | "gust" | "precipProb" | "uv" | "uavWind" | "flyability" | "bite" | "aqi";
export type RuleOp = "above" | "below";

/** "Notify me when <metric> is <op> <value> within the next <hours> h at <place>." */
export interface AlertRule {
  id: string;
  /** A saved place id, or CURRENT_PLACE_ID. */
  placeId: string;
  metric: RuleMetric;
  op: RuleOp;
  /** Threshold in canonical units: °C, m/s, %, index points, US AQI. */
  value: number;
  /** Look-ahead window in hours. */
  hours: number;
  /** With CURRENT_PLACE_ID: it goes by one's own place. Missing on those from before: they go by the town on the screen, where that is watched. */
  fixed?: true;
  enabled: boolean;
}

/** "warnings": warnings and emergencies only. "all": watches and advisories too. */
export type WarningLevel = "warnings" | "all";

/** Warning types the user can mute one by one. */
export type AlertCategory = "tornado" | "severe" | "flood" | "tropical" | "winter" | "heat" | "wind" | "fire" | "other";

export const ALERT_CATEGORIES: readonly { id: AlertCategory; label: string }[] = [
  { id: "tornado", label: "Tornado" },
  { id: "severe", label: "Severe thunderstorm" },
  { id: "flood", label: "Flood and flash flood" },
  { id: "tropical", label: "Hurricane and tropical storm" },
  { id: "winter", label: "Winter storm, ice and cold" },
  { id: "heat", label: "Heat" },
  { id: "wind", label: "High wind" },
  { id: "fire", label: "Fire weather" },
  { id: "other", label: "Everything else (fog, air quality, marine…)" },
];

export interface AlertSettings {
  /** Master switch for notifications. */
  enabled: boolean;
  level: WarningLevel;
  /** Watch one's own place (./my-place; versions before: the town on the screen). */
  watchCurrent: boolean;
  /** The town on the screen too. Missing: as it was before there was this, so with `watchCurrent`. This device's own, not synced. */
  follow?: boolean;
  /** One's own place, from when warnings were turned on (./my-place). This device's own, too. */
  home?: MyPlace;
  /** Muted warning types are `false`; missing means on (older saved settings). */
  categories?: Partial<Record<AlertCategory, boolean>>;
  /** The language to read Environment Canada's warnings in. Missing: the device's (lib/canada). */
  canadaLang?: CanadaLang;
  /** Custom alerts (forecast thresholds); missing means on. */
  custom?: boolean;
  /** A daily forecast summary at a chosen time ("HH:MM", the device's clock). Missing means off. */
  briefing?: { enabled: boolean; time: string };
  /** Lightning detected within `radiusKm` of a watched place. Missing means off. */
  lightning?: { enabled: boolean; radiusKm: number };
  /** Severe spotter reports within `radiusKm` of a watched place. Missing means off. */
  spotter?: { enabled: boolean; radiusKm: number };
  /** Rain (or snow) about to start at your location, up to `leadMin` ahead. Missing means off. */
  rain?: { enabled: boolean; leadMin: number };
  /** A strong radar storm cell heading for a watched place within the hour. Missing means off. */
  storms?: { enabled: boolean };
  /** Confirmations and comments on your own spotter reports. Missing means off. */
  activity?: { enabled: boolean };
}

export const DEFAULT_BRIEFING = { enabled: false, time: "07:00" } as const;
export const DEFAULT_LIGHTNING = { enabled: false, radiusKm: 16 } as const;
export const DEFAULT_SPOTTER = { enabled: false, radiusKm: 40 } as const;
export const DEFAULT_RAIN = { enabled: false, leadMin: 30 } as const;
/** How far ahead a rain-soon notification may come. */
export const RAIN_LEAD_CHOICES = [15, 30, 60] as const;

/**
 * Everything the alert engine needs, as plain JSON. The page builds it from
 * the stores; on Android it is also handed to the background runner.
 */
export interface WatchConfig {
  settings: AlertSettings;
  /** Places to check, the current location already resolved (id CURRENT_PLACE_ID). */
  places: SavedPlace[];
  rules: AlertRule[];
  /** `distance` and `precip` (hail too) are missing from settings an older version saved: those go by the temperature. */
  units: { temp: TempUnit; wind: WindUnit; distance?: DistanceUnit; precip?: PrecipUnit };
  /** The 12/24-hour choice. Missing, or "auto": 12-hour, as in the app. */
  clock?: ClockPref;
  drone: { altitudeM: number; profileId: string };
  /**
   * The spotter network this app talks to, for nearby-report alerts: its
   * origin, the signed-in username (their own reports aren't announced) and
   * the accounts they blocked. Null without a spotter network.
   */
  community?: { url: string; username: string | null; muted: string[] } | null;
  /** Storm Central's own server (radar storm tracking), e.g. the site's origin. Missing: not available. */
  server?: string | null;
  /** Language for notification text. Missing means English. */
  lang?: Lang;
}

/** What came of showing one: false when the device refused it, nothing where there's no telling. */
export type Shown = boolean | void;

/** A notification the engine wants shown. `id` is a stable 31-bit integer. */
export interface AppNotification {
  id: number;
  title: string;
  body: string;
  /** Shown without a sound: another one for the same river was told already. */
  silent?: boolean;
  kind: "warning" | "custom" | "test" | "lightning" | "spotter" | "briefing" | "rain" | "storm" | "activity";
}
