/**
 * GOES satellite imagery from NASA GIBS, looped in step with the radar.
 *
 * Tiles come from GIBS's Web Mercator WMTS. Its WMS has the same pictures some minutes later and
 * sends a see-through one for a time it hasn't got (./satellite-there). The ABI layers update every 10 minutes and appear some 30
 * to 50 minutes after scan time, with holes, so each radar frame gets the
 * newest image there is (./satellite-there) from at least a fixed margin before it. Several radar frames share a slot, which is
 * what keeps a 12-frame loop down to ~6 satellite images.
 */
import type { PlaceZone } from "../clock";
import { translator, type Translator } from "../i18n/core";
import { clockIn } from "../weather/view";

export type SatBand = "infrared" | "visible";
export type GoesSat = "east" | "west";

export const SATELLITE_ATTRIBUTION = "GOES imagery: NASA GIBS / NOAA";
/** ABI full-disk / CONUS imagery cadence in GIBS. */
export const SLOT_MS = 10 * 60_000;
/** The least GIBS imagery is behind its scan time. What there really is, ./satellite-there tells. */
export const DEFAULT_LATENCY_MIN = 20;
/** Most satellite images held at once (each is a full viewport of textures). */
export const MAX_SLOTS = 8;
/** Views centred west of this longitude use GOES-West. */
export const WEST_OF_LON = -115;
/** Degrees past the line before switching back, so a view parked on it doesn't flap. */
const HYSTERESIS_DEG = 2;
/** Beyond this (the far side of the Pacific), GOES-West is the nearer satellite. */
const FAR_SIDE_LON = 75;

const LAYERS: Record<SatBand, string> = {
  infrared: "ABI_Band13_Clean_Infrared",
  visible: "ABI_Band2_Red_Visible_1km",
};

/** Epoch ms of the satellite image to pair with a radar frame at `ms`. */
export function satelliteSlot(ms: number, latencyMin = DEFAULT_LATENCY_MIN): number {
  return Math.floor((ms - latencyMin * 60_000) / SLOT_MS) * SLOT_MS;
}

/** GIBS layer identifier, e.g. `GOES-East_ABI_Band13_Clean_Infrared`. */
export function satelliteLayerName(band: SatBand, sat: GoesSat): string {
  return `GOES-${sat === "west" ? "West" : "East"}_${LAYERS[band]}`;
}

/** `2026-10-07T14:20:00Z` (GIBS rejects fractional seconds). */
export function gibsTime(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The layers with pictures of up to 1 km (7 zoom levels) in GIBS's own table; the others have 6. */
export const gibsLevels = (layer: string) => (/Band2|Dust|FireTemp|GeoColor/.test(layer) ? 7 : 6);

/** The tiles of a GIBS layer at a time, for a MapLibre raster source. */
export const tileUrlFor = (layer: string, slotMs: number) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${gibsTime(slotMs)}/GoogleMapsCompatible_Level${gibsLevels(layer)}/{z}/{y}/{x}.png`;

export const satelliteTileUrl = (band: SatBand, sat: GoesSat, slotMs: number) => tileUrlFor(satelliteLayerName(band, sat), slotMs);

/**
 * GOES-West for views centred west of ~115°W (and across the date line),
 * GOES-East otherwise. Pass the current choice as `prev` to only switch once
 * the centre is a couple of degrees past the line.
 */
export function pickSatellite(lon: number, prev?: GoesSat): GoesSat {
  if (!Number.isFinite(lon)) return prev ?? "east";
  const x = ((((lon + 180) % 360) + 360) % 360) - 180; // wrap to [-180, 180)
  const margin = prev ? HYSTERESIS_DEG : 0;
  // Positive margin when leaving `prev` means the line must be cleared by that much.
  if (prev === "west") return x < WEST_OF_LON + margin || x > FAR_SIDE_LON - margin ? "west" : "east";
  return x < WEST_OF_LON - margin || x > FAR_SIDE_LON + margin ? "west" : "east";
}

/**
 * What the satellite loop follows in a radar loop: only its observed scans
 * (GIBS has no imagery of model forecast or future radar times, and those
 * would crowd the real images out of the `MAX_SLOTS`), and while a future
 * frame is on screen, the newest scan. `fallback` stands in without frames.
 */
export function satelliteTimes(
  frames: readonly { time: number; forecast?: boolean; nowcast?: boolean }[],
  index: number,
  fallback: number,
): { times: number[]; current: number } {
  const times = frames.filter((f) => !f.forecast && !f.nowcast).map((f) => f.time);
  const newest = times.length ? Math.max(...times) : fallback;
  return { times, current: Math.min(frames[index]?.time ?? fallback, newest) };
}

/** The held slot closest to `slotMs` (ties go to the older one), or null when none are held. */
export function nearestSlot(slots: readonly number[], slotMs: number): number | null {
  let best: number | null = null;
  for (const s of slots) if (best === null || Math.abs(s - slotMs) < Math.abs(best - slotMs)) best = s;
  return best;
}

/**
 * Caption for the image on screen: "GOES-East infrared, 2:20 PM". Without
 * `sat` it reads "GOES infrared, 2:20 PM". With `t`, in that language
 * ("GOES-East, infrarrojo, 2:20 p. m.").
 */
export function satelliteLabel(band: SatBand, slotMs: number, timeZone: PlaceZone, sat?: GoesSat, t?: Translator): string {
  const name = sat ? `GOES-${sat === "west" ? "West" : "East"}` : "GOES";
  const vars = { sat: name, time: clockIn(timeZone, slotMs, t?.locale) };
  const tr = t ?? translator("en");
  return band === "infrared" ? tr("{sat} infrared, {time}", vars) : tr("{sat} visible, {time}", vars);
}
