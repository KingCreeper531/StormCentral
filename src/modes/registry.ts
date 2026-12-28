import { CloudSun, Drone, Fish, LayoutGrid, Leaf, Radar, type LucideIcon } from "lucide-react";

/**
 * Mode registry — the single source of truth for what each operating mode
 * is, how it looks, and how aggressively it polls. Modes are *projections*
 * over shared, normalised data: switching never refetches what's cached.
 */
export const MODE_IDS = ["daily", "severe", "drone", "angler", "air", "professional"] as const;
export type ModeId = (typeof MODE_IDS)[number];

export interface ModeDef {
  id: ModeId;
  label: string;
  /** Label for the mobile tab bar (fits 5 across at 360 px). */
  short: string;
  tagline: string;
  /** Line icon for navigation (weather illustrations are for data, not chrome). */
  Icon: LucideIcon;
  hotkey: string;
  /** Map-first modes hide the sky background and go edge-to-edge. */
  immersiveMap: boolean;
  /** The mode takes everything right of the rail, edge to edge, with no page padding or maximum width. */
  fullWidth?: boolean;
  /** From 768 px the mode draws its own <PlaceHeader>, so the shell leaves the slim place bar out. */
  ownPlaceHeader?: boolean;
  /**
   * The mode shows the place's warnings itself, "couldn't be loaded" included,
   * so the shell leaves its banner out. Map modes never have the banner.
   */
  drawsOwnAlerts?: boolean;
  /** Only offered while this setting is on (Settings → General). */
  requires?: "professional";
}

export const MODES: Record<ModeId, ModeDef> = {
  daily: { id: "daily", label: "Daily", short: "Daily", tagline: "Conditions, hourly and 10-day forecast", Icon: CloudSun, hotkey: "1", immersiveMap: false, fullWidth: true, ownPlaceHeader: true, drawsOwnAlerts: true },
  severe: { id: "severe", label: "Radar", short: "Radar", tagline: "NEXRAD radar, warnings and storm tracks", Icon: Radar, hotkey: "2", immersiveMap: true, ownPlaceHeader: true },
  drone: { id: "drone", label: "UAV pilot", short: "UAV", tagline: "Winds aloft, shear, Kp, ceiling and GNSS", Icon: Drone, hotkey: "3", immersiveMap: false },
  angler: { id: "angler", label: "Angler", short: "Angler", tagline: "River gauges, pressure trend and solunar", Icon: Fish, hotkey: "4", immersiveMap: false },
  air: { id: "air", label: "Air quality", short: "Air", tagline: "AQI map, particulates, ozone and pollen", Icon: Leaf, hotkey: "5", immersiveMap: false },
  professional: {
    id: "professional",
    label: "Professional Mode",
    short: "Pro",
    tagline: "AWIPS-style multi-panel radar, sampling, soundings and storm tools",
    Icon: LayoutGrid,
    hotkey: "6",
    immersiveMap: true,
    requires: "professional",
  },
};

/** The modes that can look back at the radar archive. */
export const MODES_WITH_ARCHIVE: ReadonlySet<ModeId> = new Set(["severe", "professional"]);

/** The modes to offer: everything, minus Professional Mode while its setting is off. */
export function visibleModes(professional: boolean): ModeId[] {
  return MODE_IDS.filter((id) => MODES[id].requires !== "professional" || professional);
}

export const isModeId = (v: unknown): v is ModeId => typeof v === "string" && (MODE_IDS as readonly string[]).includes(v);

/**
 * Polling policy per data feed per mode (ms). `false` = don't fetch at all in
 * that mode. Feeds a mode depends on poll hard; everything else idles.
 */
export type Feed =
  | "forecast"
  | "air"
  | "localAlerts"
  | "nationalAlerts"
  | "radar"
  | "kp"
  | "rivers"
  | "waterAlerts"
  | "gnss"
  | "outlook"
  | "stormReports"
  | "stormCells"
  | "tropical"
  | "floodGauges"
  | "forecasterNotes"
  | "climate"
  | "wildfires"
  | "recentPrecip";

const MIN = 60_000;

export const POLLING: Record<Feed, Partial<Record<ModeId, number | false>> & { default: number | false }> = {
  forecast: { default: 10 * MIN, severe: 5 * MIN, professional: 5 * MIN },
  air: { default: false, daily: 30 * MIN, air: 15 * MIN },
  /** On every page: a Tornado Warning can come, or be over, any minute. */
  localAlerts: { default: MIN },
  nationalAlerts: { default: false, severe: 45_000, professional: 45_000 },
  radar: { default: false, daily: 2 * MIN, severe: MIN, professional: MIN },
  kp: { default: false, drone: 15 * MIN },
  rivers: { default: false, angler: 10 * MIN },
  /** A gale off the beach is the wind a drone meets there. */
  waterAlerts: { default: false, angler: 5 * MIN, drone: 5 * MIN },
  gnss: { default: false, drone: 10 * MIN },
  outlook: { default: false, daily: 30 * MIN, severe: 10 * MIN, professional: 10 * MIN },
  stormReports: { default: false, severe: 2 * MIN, professional: 2 * MIN },
  stormCells: { default: false, severe: 2 * MIN, professional: 2 * MIN },
  tropical: { default: false, daily: 30 * MIN, severe: 15 * MIN },
  floodGauges: { default: false, daily: 15 * MIN },
  forecasterNotes: { default: false, daily: 30 * MIN },
  climate: { default: false, daily: 12 * 60 * MIN },
  wildfires: { default: false, daily: 30 * MIN },
  recentPrecip: { default: false, daily: 30 * MIN },
};

export function pollFor(feed: Feed, mode: ModeId): number | false {
  const p = POLLING[feed];
  return p[mode] ?? p.default;
}

/**
 * When a page asks again: in 10 seconds when it got an older copy, as the new
 * one is on its way. Not while our server can't be reached: the page still has
 * that older copy then, and would ask every 10 seconds until it's back.
 */
export function pollAgain(interval: number | undefined, last: { status: string; data?: { refreshing?: true } }): number | false {
  return interval && last.status !== "error" && last.data?.refreshing ? 10_000 : (interval ?? false);
}
