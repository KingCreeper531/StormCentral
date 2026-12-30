/**
 * Radar from other countries' national weather services, for the parts of
 * the world NEXRAD doesn't cover. All but those of our own server serve tiles to browsers
 * (CORS) without a key:
 *  - Canada: ECCC GeoMet, the North American 1 km composite (precipitation rate);
 *  - Europe (OPERA's composite of some 25 countries) and Brazil (12 radars):
 *    their files are data, which our own server turns into tiles (own/, with
 *    each one's terms, and server/own-radar/);
 *  - Japan: JMA's high-resolution precipitation nowcast (observed frames only);
 *  - Singapore (NEA): its small pictures, which our server puts together the same way;
 *  - Germany (DWD) and the Netherlands (KNMI): on the map only where our server
 *    doesn't make Europe's, which has the same radars (`tableOf`, intl-table.ts).
 * Finland's service (openwms.fmi.fi) isn't used: FMI allows its ready pictures
 * only for trying them out. Its radars are in Europe's.
 * The WMS sources take a TIME parameter; JMA publishes XYZ tiles per time.
 */
import { haversineKm, type LatLon } from "../geo";
import { askAgain } from "../until-there";
import { MOSAIC_AREAS, NOAA_BLIND } from "./areas";
import type { RadarFrame } from "./frames";

/** The ones on the radar map. */
export const INTL_RADAR_IDS = ["eccc", "opera", "italy", "brazil", "singapore", "dwd", "knmi", "jma"] as const;
export type MapRadarId = (typeof INTL_RADAR_IDS)[number];
export type IntlRadarId = MapRadarId;

export interface IntlRadar {
  id: IntlRadarId;
  /** "Canada". */
  country: string;
  /** "Environment and Climate Change Canada". */
  agency: string;
  /** Short label for the legend: "ECCC". */
  short: string;
  /** Coverage [w, s, e, n]. */
  bounds: [number, number, number, number];
  /** On the radar map only where NOAA's mosaics end, in NOAA's colours: the radars that see something there, and how far. */
  beyondNoaa?: { radars: readonly LatLon[]; reachKm: number };
  /** What it sees, where its box takes in a lot that no radar does. */
  sees?: (view: readonly number[]) => boolean;
  /** Another source draws what's beyond a line: where a place's own words come from instead, which have to tell of rain beyond it. */
  whole?: IntlRadar;
  /** How many minutes older than a loop's picture its own may be and still go with it. By default two steps and a little; the map has to say how old it is where it's more. */
  mayLag?: number;
  /** Minutes between frames. */
  stepMin: number;
  /** How long after its time a frame is reliably available (grid-timed sources). */
  latencyMin: number;
  /** The soonest a frame was ever listed after its time, in minutes, where that was measured: before the next one can be there nobody asks (`nextFrameIn`). */
  soonestMin?: number;
  /** Where the times come from: the WMS capabilities, JMA's list, the fixed grid, or our own server's list. */
  times: "caps" | "jma" | "grid" | "own";
  maxzoom: number;
  minzoom?: number;
  tileSize: 256 | 512;
  /** What the colours mean. */
  measures: "reflectivity" | "precipitation rate";
  /** Those of our own server have theirs in own/credits.ts, which comes with the pictures. */
  attribution?: string;
  /** Tile URL template for one time (ISO). */
  tileUrl: (iso: string) => string;
  /** The capabilities document listing the times (caps sources). */
  capsUrl?: string;
}

export function wms(base: string, layer: string, style: string, iso: string, size: number, extra = ""): string {
  const q = [
    "SERVICE=WMS",
    "VERSION=1.3.0",
    "REQUEST=GetMap",
    `LAYERS=${layer}`,
    `STYLES=${style}`,
    "CRS=EPSG:3857",
    "BBOX={bbox-epsg-3857}",
    `WIDTH=${size}`,
    `HEIGHT=${size}`,
    "FORMAT=image/png",
    "TRANSPARENT=TRUE",
    `TIME=${encodeURIComponent(iso)}`,
  ].join("&");
  return `${base}${base.includes("?") ? "&" : "?"}${q}${extra}`;
}

/**
 * Canada's is always here: maps of the northern states show it. The others come with intl-load.ts, asked for by the first map
 * outside (`wantFar`): until then `intlRadarsInView` has none of them, and whoever asks has to look at `farState` before
 * saying that there's no radar.
 */
export const INTL_RADARS = {
  eccc: {
    id: "eccc",
    country: "Canada",
    agency: "Environment and Climate Change Canada",
    short: "ECCC",
    bounds: [-141, 41.5, -50, 70],
    // NOAA's mosaic of the lower 48 has the same radars up to 55° north and 60° west, finer and more often, all but
    // Marble Mountain's and Spirit River's (NOAA_BLIND).
    beyondNoaa: {
      reachKm: 240,
      // Near Spirit River, Fort McMurray, Prince George, Jimmy Lake, Carvel, Marble Mountain and Holyrood: where the
      // discs of ECCC's own coverage map (RADAR_COVERAGE_RRAI.INV) have their middles.
      radars: [
        { lat: 55.6, lon: -119.4 },
        { lat: 56.2, lon: -111.3 },
        { lat: 53.6, lon: -123 },
        { lat: 54.4, lon: -110.1 },
        { lat: 53.8, lon: -113.7 },
        { lat: 48.9, lon: -57.8 },
        { lat: 47.35, lon: -53.15 },
      ],
    },
    stepMin: 6,
    latencyMin: 8,
    soonestMin: 2,
    times: "caps",
    maxzoom: 9,
    tileSize: 512,
    measures: "precipitation rate",
    attribution: "Radar: Environment and Climate Change Canada",
    tileUrl: (iso) => wms("https://geo.weather.gc.ca/geomet", "RADAR_1KM_RRAI", "", iso, 512),
    capsUrl: "https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=RADAR_1KM_RRAI",
  },
} as Partial<Record<MapRadarId, IntlRadar & { id: MapRadarId }>> as Record<MapRadarId, IntlRadar & { id: MapRadarId }>;

export const isIntlRadarId = (v: unknown): v is MapRadarId => typeof v === "string" && (INTL_RADAR_IDS as readonly string[]).includes(v);

/** From when a frame counts as late: then it's asked for more seldom, or a source that is down would be asked all day. */
const OVERDUE_MS = 4 * 60_000;
/**
 * How long until a source's next frame can be listed, and how often to ask from then on: every half minute while it's
 * due, every two minutes when it's late. Null for a source whose delay nobody has measured.
 */
export function nextFrameIn(src: IntlRadarId, newest: string | undefined, now: number): { due: number; every: number } | null {
  // (Professional mode asks before this table has the ones far away.)
  const r = isIntlRadarId(src) ? INTL_RADARS[src] : undefined;
  if (!r) return null;
  const { stepMin, soonestMin } = r;
  const at = Date.parse(newest ?? "");
  if (soonestMin == null || !Number.isFinite(at)) return null;
  const due = at + (stepMin + soonestMin) * 60_000 - now;
  return { due: Math.max(0, due), every: due < -OVERDUE_MS ? 120_000 : 30_000 };
}

const intersects = (a: readonly number[], b: readonly number[]) => a[0]! < b[2]! && a[2]! > b[0]! && a[1]! < b[3]! && a[3]! > b[1]!;

/** How far back other countries' lists of scans are asked for, to go with a loop of these times. */
export function intlMinutes(loopTimes: readonly number[]): number {
  const observed = loopTimes.filter(Number.isFinite);
  // In half hours: a loop's span changes by some minutes with every new scan, and each would be another list to wait for.
  return Math.min(250, observed.length > 1 ? Math.ceil(((Math.max(...observed) - Math.min(...observed)) / 60_000 + 20) / 30) * 30 : 60);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Whether one of these radars reaches into the view. */
export const reaches = (radars: readonly LatLon[], km: number, [w, s, e, n]: readonly number[]) => radars.some((x) => haversineKm(x, { lat: clamp(x.lat, s!, n!), lon: clamp(x.lon, w!, e!) }) <= km);

/** Whether a source has something to add to the view: its box touches it, and where NOAA leads, one of its radars sees a part of the view beyond NOAA's picture. */
function adds(r: IntlRadar, view: readonly number[]): boolean {
  if (!intersects(r.bounds, view)) return false;
  if (r.sees) return r.sees(view);
  if (!r.beyondNoaa) return true;
  const [w, s, e, n] = view as [number, number, number, number];
  const [, , noaaE, noaaN] = MOSAIC_AREAS.conus.bounds;
  // North of the picture, east of it, and the parts of it where it misses one of Canada's radars.
  const blind = NOAA_BLIND.map(([bw, bs, be, bn]) => [Math.max(w, bw), Math.max(s, bs), Math.min(e, be), Math.min(n, bn)] as const).filter(([x0, y0, x1, y1]) => x0 < x1 && y0 < y1);
  const parts = [...(n > noaaN ? [[w, Math.max(s, noaaN), e, n]] : []), ...(e > noaaE ? [[Math.max(w, noaaE), s, e, n]] : []), ...blind] as [number, number, number, number][];
  return parts.some((part) => reaches(r.beyondNoaa!.radars, r.beyondNoaa!.reachKm, part));
}

/** The sources that add something to the view [w, s, e, n]. */
export function intlRadarsInView(view: readonly number[] | null): (typeof INTL_RADARS)[MapRadarId][] {
  if (!view) return [];
  return Object.values(INTL_RADARS).filter((r) => adds(r, view));
}

export function intlFrame(r: IntlRadar, time: string): RadarFrame {
  // The services know their times to the second only: "…:00.000Z" gets an error in place of a picture.
  const iso = new Date(time).toISOString().replace(".000Z", "Z");
  return {
    id: `intl-${r.id}${r.whole ? "-cut" : ""}-${iso}`,
    time: Date.parse(iso),
    tileUrl: r.tileUrl(iso),
    maxzoom: r.maxzoom,
    minzoom: r.minzoom,
    tileSize: r.tileSize,
    bounds: r.bounds,
    attribution: r.attribution,
  };
}

/**
 * Another source's frames matched to a loop's times (AWIPS-style time matching):
 * each loop time gets the source's latest time at or before it, within
 * `toleranceMin`, else nothing. `frames` holds each matched time once (made by
 * `frame`) and `index[i]` points loop frame i at one of them (or -1).
 */
export function matchTimes(times: readonly string[], loop: readonly number[], toleranceMin: number, frame: (iso: string) => RadarFrame): { frames: RadarFrame[]; index: number[] } {
  const all = times.map((iso) => ({ iso, ms: Date.parse(iso) })).filter((t) => Number.isFinite(t.ms)).sort((a, b) => a.ms - b.ms);
  const frames: RadarFrame[] = [];
  const at = new Map<number, number>();
  const index = loop.map((t) => {
    // Latest source time not after the loop time (plus a minute of slack for clock skew).
    let lo = 0;
    let hi = all.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (all[mid]!.ms <= t + 60_000) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (best < 0 || !(t - all[best]!.ms <= toleranceMin * 60_000)) return -1;
    const { iso, ms: s } = all[best]!;
    let i = at.get(s);
    if (i == null) {
      i = frames.length;
      at.set(s, i);
      frames.push(frame(iso));
    }
    return i;
  });
  return { frames, index };
}

/** Frames of another country's radar matched to a loop's times. */
export const matchFrames = (r: IntlRadar, times: readonly string[], loop: readonly number[], toleranceMin = 12) =>
  matchTimes(times, loop, toleranceMin, (iso) => intlFrame(r, iso));

/** Whether a view [w, s, e, n] reaches where only intl-table.ts knows the radars: Europe and all that's east of it as far as Japan, Southeast Asia, or south of the equator. */
export const isOutside = ([w, s, e, n]: readonly number[]) => (e! > -35 && w! < 152 && (n! > 25 || (e! > 90 && w! < 118))) || s! < -2;

/** "no": nobody has asked for the others yet. "failed": they're asked for again by themselves. */
export type FarState = "no" | "loading" | "failed" | "here";
let far: FarState = "no";
const listeners = new Set<() => void>();
export const farState = () => far;
export const onFar = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
function become(state: FarState) {
  far = state;
  for (const tell of listeners) tell();
}
let look: ((view: readonly number[]) => void) | undefined;
let unsure = false;
/** For intl-load.ts and intl-far.ts. `then` is told of every view that's asked about from now on. `some`: there may be more of them. */
export function addRadars(more: Partial<typeof INTL_RADARS>, then?: typeof look, some = false) {
  look = then;
  unsure = some;
  Object.assign(INTL_RADARS, more);
  become("here");
}
let asking = false;
/** Gets the others for a view outside. A file that doesn't come is asked for again after a few seconds, when somebody comes back to the page, and so on (until-there.ts). */
export function wantFar(view: readonly number[]) {
  if (far === "here") look?.(view);
  if (asking || far === "here") return;
  asking = true;
  if (far === "no") become("loading");
  import("./intl-load").then((m) => m.arrive(view)).catch(() => {
    become("failed");
    askAgain(() => {
      asking = false;
      wantFar(view);
    });
  });
}
/** Whether there may be a radar here that isn't known yet: then nobody may say that there's none. */
export const farUnknown = (view: readonly number[]) => isOutside(view) && (far !== "here" || (unsure && !intlRadarsInView(view).length));
