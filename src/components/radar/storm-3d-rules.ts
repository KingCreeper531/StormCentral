/** When a storm in 3D gives way (storm-3d.tsx). While it stands alone the flat radar is put away: that must never be so where the storm isn't. */
import { cellHeading } from "@/lib/feeds/cell-path";
import { destination, haversineKm, type LatLon } from "@/lib/geo";
import { MAX_PITCH } from "@/lib/map/style";
import { radarSite } from "@/lib/radar/site-utils";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import type { Storm3dCell } from "@/store/storm-3d-store";

/** What's going on around the storm. */
export interface Around {
  place: LatLon;
  /** The red warning that leads the page (its id). */
  red: string | null;
  /** The archive's moment, null for now. */
  archiveAt: number | null;
}

/** A place further than this from the one before is another one, and no better fix of the same. */
const MOVED_KM = 10;

/**
 * What ends it. A red warning that comes: a scan some minutes old is no picture to take cover by, and the flat radar has
 * the newest. Whoever opens the storm after that wants it. Another place: the map goes there. Another
 * moment, into the archive, within it or out of it: a storm is of one time. (The red warning is always one of now: it ends a replay too.)
 */
export function endsBy(opened: Around, now: Around): "warning" | "place" | "archive" | null {
  if (now.red && now.red !== opened.red) return "warning";
  if (now.archiveAt !== opened.archiveAt) return "archive";
  return haversineKm(opened.place, now.place) > MOVED_KM ? "place" : null;
}

/** The storm counts as in the picture with its middle on the map, this near to the map's, and not from further up than this. */
const SEEN = { km: 80, zoom: 6.8 };

interface Looking {
  project: (p: [number, number]) => { x: number; y: number };
  getContainer: () => { clientWidth: number; clientHeight: number };
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
}

export function inPicture(map: Looking, storm: LatLon): boolean {
  const { x, y } = map.project([storm.lon, storm.lat]);
  const { clientWidth, clientHeight } = map.getContainer();
  const { lat, lng } = map.getCenter();
  return x >= 0 && y >= 0 && x <= clientWidth && y <= clientHeight && map.getZoom() >= SEEN.zoom && haversineKm({ lat, lon: lng }, storm) <= SEEN.km;
}

/** The view from before, for a map that still tilts or one that's flat again. */
export const viewBack = <V extends { pitch: number; bearing: number }>(before: V, tilting: boolean): V => ({ ...before, pitch: tilting ? Math.min(before.pitch, MAX_PITCH) : 0, bearing: tilting ? before.bearing : 0 });

/** The source of the warnings on the map (map/layers/warnings-style; a test holds the two together). Its file is in Radar's start, and sharing it with this one would make that bigger. */
export const WARNINGS = "warnings";

/** What's looked at from too near: so many zooms closer than all of it was in the picture, with less than this much of it on the map. A little less to come back, or it would flicker. */
const NEAR = { zooms: 0.8, seen: 0.6, back: 0.15 };

type Point = { x: number; y: number };
/** How much of a box lies on the map, 0 to 1. Null corners are behind the eye: then nobody sees it as a whole. */
export function shareSeen(corners: readonly (Point | null)[], { width, height }: { width: number; height: number }): number {
  if (corners.some((p) => !p)) return 0;
  const [xs, ys] = [corners.map((p) => p!.x), corners.map((p) => p!.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const seen = Math.max(0, Math.min(x1, width) - Math.max(x0, 0)) * Math.max(0, Math.min(y1, height) - Math.max(y0, 0));
  return seen / Math.max(1, (x1 - x0) * (y1 - y0));
}

/**
 * Whether somebody is too near a storm to see it: in it or under it, or so far in that it's larger than the picture. From
 * a city's streets one would see nothing but a colored sky. Just moved aside it isn't: `zoom` says how far in one is, and
 * `whole` where all of it was in the picture.
 */
export function tooNear(o: { /** From its middle along the ground. */ eyeM: number; reachM: number; zoom: number; whole: number; seen: number }, was: "under" | "close" | null): "under" | "close" | null {
  const slack = was ? NEAR.back : 0;
  if (o.zoom < o.whole + NEAR.zooms - slack) return null;
  if (o.eyeM < o.reachM * (1 + slack)) return "under";
  return o.seen < NEAR.seen + slack ? "close" : null;
}

/** The scan nearest a moment: a volume takes some five minutes, and is of its middle. */
const HALF_MS = 2.5 * 60_000;
export const nearestScan = <V extends { time: number }>(scans: readonly V[], at: number): V | null => scans.reduce<V | null>((best, v) => (!best || Math.abs(v.time + HALF_MS - at) < Math.abs(best.time + HALF_MS - at) ? v : best), null);

/** From this age on the card says how far the storm has likely gone since its scan, and at this one the scan is put away: the storm's own mark leaves the map then too (lib/feeds/cell-track). */
export const AGE_MS = { word: 10 * 60_000, old: 20 * 60_000 };

const KM_PER_KT_MS = 1.852 / 3_600_000;
/** Further than this from its last place a storm isn't followed by its motion alone. */
const FOLLOWED_MS = 30 * 60_000;

/** Where a storm is at a moment, going on as it did. */
export function placeAt({ lat, lon, time, motion }: Storm3dCell, at: number): LatLon {
  if (!motion || time == null || !Number.isFinite(time)) return { lat, lon };
  const ms = Math.max(-FOLLOWED_MS, Math.min(FOLLOWED_MS, at - time));
  return destination({ lat, lon }, cellHeading(motion), ms * motion.speedKt * KM_PER_KT_MS);
}

/** How far a storm has likely gone since its scan, km: null for a new one or one that stands still, NaN when nobody knows its way. */
export function movedSince(cell: Storm3dCell, scan: number, now: number): number | null {
  if (cell.replay || now - scan < AGE_MS.word) return null;
  if (!cell.motion) return NaN;
  const km = (now - scan) * cell.motion.speedKt * KM_PER_KT_MS;
  return km < 1 ? null : Math.round(km);
}

/** Radars give a storm's id away again: one this far from where it should be is another storm. */
const SAME_STORM_KM = 30;
/** The same storm as the newest list has it. Not in it any more, it stays as it was, with its motion. */
export function newestOf(cell: Storm3dCell, list: readonly { id: string; lat: number; lon: number; time: string; motion: Storm3dCell["motion"] }[]): Storm3dCell {
  const now = cell.replay ? undefined : list.find((c) => c.id === cell.id);
  const time = now ? Date.parse(now.time) : NaN;
  if (!now || !(time > (cell.time ?? 0)) || haversineKm(now, placeAt(cell, time)) > SAME_STORM_KM) return cell;
  return { ...cell, lat: now.lat, lon: now.lon, time, motion: now.motion ?? cell.motion };
}

/** The lower quarter of the heights in a picture of the ground (Terrarium's colors), km over the sea. Water counts as its surface. */
export function lowGround(rgba: Uint8ClampedArray): number {
  const m: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] === 255) m.push(Math.max(0, rgba[i]! * 256 + rgba[i + 1]! + rgba[i + 2]! / 256 - 32768));
  if (!m.length) throw new Error("no ground in the picture");
  return m.sort((a, b) => a - b)[Math.floor(m.length / 4)]! / 1000;
}

/** Where a radar's antenna stands. Its own files say so only since 2008: the reader of a file takes this for the older ones. */
export function antennaOf(id: string) {
  const site = radarSite(id);
  return site && { lat: site.lat, lon: site.lon, heightM: NEXRAD_SITES.find((s) => s[0] === site.icao)?.[5] };
}

/** Lines lie flat on the ground: on a tilted map one that runs across the view keeps only the cosine of its width. So many times wider they're drawn, in half steps; not more, or those that run away from the eye would be bands. */
export const lineTimes = (pitch: number) => Math.round(2 * Math.min(2.5, 1 / Math.cos((pitch * Math.PI) / 180))) / 2;

/** A line's width so many times over. MapLibre has a zoom only at the top of an expression, so it's what comes out that's multiplied. */
export function wider(width: unknown, times: number): unknown {
  if (width == null) return times;
  if (typeof width === "number") return width * times;
  if (!Array.isArray(width)) return width;
  const from = width[0] === "interpolate" ? 4 : width[0] === "step" ? 2 : 0;
  return from ? width.map((v: unknown, i) => (i >= from && (i - from) % 2 === 0 ? wider(v, times) : v)) : ["*", times, width];
}

/** A flat picture further than this from the storm's scan isn't laid under it, however pale: rain moves on. */
const SAME_MS = 10 * 60_000;
export const sameTime = (a: number, b: number) => Math.abs(a - b) <= SAME_MS;
/** So much of its strength the flat radar keeps around the storm: what else falls there belongs in the picture, but the storm is what's looked at. None, if it's of another time. */
export const paleBeside = (storm: number, flat: number | undefined) => (flat != null && sameTime(flat, storm) ? 0.26 : 0);
