/**
 * Radar from other countries' national weather services, for the parts of
 * the world NEXRAD doesn't cover. Every source here was checked to serve
 * tiles to browsers (CORS) without a key:
 *  - Canada: ECCC GeoMet, the North American 1 km composite (precipitation rate);
 *  - Germany: DWD's precipitation radar composite;
 *  - Finland: FMI's reflectivity composite;
 *  - Netherlands: KNMI's precipitation radar;
 *  - Japan: JMA's high-resolution precipitation nowcast (observed frames only).
 * The WMS sources take a TIME parameter; JMA publishes XYZ tiles per time.
 */
import { haversineKm, type LatLon } from "../geo";
import { MOSAIC_AREAS, NOAA_BLIND } from "./areas";
import type { RadarFrame } from "./frames";

export const INTL_RADAR_IDS = ["eccc", "dwd", "fmi", "knmi", "jma"] as const;
export type IntlRadarId = (typeof INTL_RADAR_IDS)[number];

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
  /** Minutes between frames. */
  stepMin: number;
  /** How long after its time a frame is reliably available (grid-timed sources). */
  latencyMin: number;
  /** The soonest a frame was ever listed after its time, in minutes, where that was measured: before the next one can be there nobody asks (`nextFrameIn`). */
  soonestMin?: number;
  /** Where the times come from: the WMS capabilities, JMA's list, or the fixed grid. */
  times: "caps" | "jma" | "grid";
  maxzoom: number;
  minzoom?: number;
  tileSize: 256 | 512;
  /** What the colours mean. */
  measures: "reflectivity" | "precipitation rate";
  attribution: string;
  /** Tile URL template for one time (ISO). */
  tileUrl: (iso: string) => string;
  /** The capabilities document listing the times (caps sources). */
  capsUrl?: string;
}

function wms(base: string, layer: string, style: string, iso: string, size: number, extra = ""): string {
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

/** `20261019172500` (JMA's UTC stamp) ↔ ISO. */
export const jmaStamp = (iso: string) => iso.replace(/[-:T]/g, "").slice(0, 12) + "00";
export const fromJmaStamp = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00Z`;

export const INTL_RADARS: Record<IntlRadarId, IntlRadar> = {
  eccc: {
    id: "eccc",
    country: "Canada",
    agency: "Environment and Climate Change Canada",
    short: "ECCC",
    bounds: [-141, 41.5, -50, 70],
    // NOAA's mosaic of the lower 48 has the same radars up to 55° north and 60° west, finer and more often, all but
    // Marble Mountain's (NOAA_BLIND).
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
  dwd: {
    id: "dwd",
    country: "Germany",
    agency: "Deutscher Wetterdienst",
    short: "DWD",
    bounds: [1.5, 45.5, 17, 56.5],
    stepMin: 5,
    latencyMin: 10,
    // DWD's capabilities take 10–20 s to build; its 5-minute grid is regular.
    times: "grid",
    maxzoom: 9,
    tileSize: 512,
    measures: "reflectivity",
    attribution: "Radar: Deutscher Wetterdienst",
    tileUrl: (iso) => wms("https://maps.dwd.de/geoserver/dwd/wms", "dwd:Niederschlagsradar", "", iso, 512),
  },
  fmi: {
    id: "fmi",
    country: "Finland",
    agency: "Finnish Meteorological Institute",
    short: "FMI",
    bounds: [10, 56.5, 37.5, 71.5],
    stepMin: 5,
    latencyMin: 10,
    times: "grid",
    maxzoom: 9,
    tileSize: 512,
    measures: "reflectivity",
    attribution: "Radar: Finnish Meteorological Institute",
    tileUrl: (iso) => wms("https://openwms.fmi.fi/geoserver/Radar/wms", "suomi_dbz_eureffin", "", iso, 512),
  },
  knmi: {
    id: "knmi",
    country: "Netherlands",
    agency: "Royal Netherlands Meteorological Institute",
    short: "KNMI",
    bounds: [0, 48.9, 10.9, 56],
    stepMin: 5,
    latencyMin: 8,
    times: "caps",
    maxzoom: 10,
    tileSize: 512,
    measures: "precipitation rate",
    attribution: "Radar: KNMI",
    tileUrl: (iso) => wms("https://geoservices.knmi.nl/adagucserver?dataset=RADAR", "RAD_NL25_PCP_CM", "radar/nearest", iso, 512),
    capsUrl: "https://geoservices.knmi.nl/adagucserver?dataset=RADAR&service=WMS&version=1.3.0&request=GetCapabilities",
  },
  jma: {
    id: "jma",
    country: "Japan",
    agency: "Japan Meteorological Agency",
    short: "JMA",
    bounds: [118, 20, 150, 48],
    stepMin: 5,
    latencyMin: 5,
    times: "jma",
    maxzoom: 10,
    minzoom: 4,
    tileSize: 256,
    measures: "precipitation rate",
    attribution: "Radar: Japan Meteorological Agency",
    tileUrl: (iso) => {
      const s = jmaStamp(iso);
      return `https://www.jma.go.jp/bosai/jmatile/data/nowc/${s}/none/${s}/surf/hrpns/{z}/{x}/{y}.png`;
    },
  },
};

export const JMA_TIMES_URL = "https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json";

export const isIntlRadarId = (v: unknown): v is IntlRadarId => typeof v === "string" && (INTL_RADAR_IDS as readonly string[]).includes(v);

/** Times on a source's fixed grid: `count` steps ending at the newest that should be published by `now`. */
export function gridTimes(r: Pick<IntlRadar, "stepMin" | "latencyMin">, now: number, minutes: number): string[] {
  const step = r.stepMin * 60_000;
  const newest = Math.floor((now - r.latencyMin * 60_000) / step) * step;
  const out: string[] = [];
  for (let t = newest - Math.floor((minutes * 60_000) / step) * step; t <= newest; t += step) out.push(new Date(t).toISOString().replace(".000Z", "Z"));
  return out;
}

/** From when a frame counts as late: then it's asked for more seldom, or a source that is down would be asked all day. */
const OVERDUE_MS = 4 * 60_000;
/**
 * How long until a source's next frame can be listed, and how often to ask from then on: every half minute while it's
 * due, every two minutes when it's late. Null for a source whose delay nobody has measured.
 */
export function nextFrameIn(src: IntlRadarId, newest: string | undefined, now: number): { due: number; every: number } | null {
  const { stepMin, soonestMin } = INTL_RADARS[src];
  const at = Date.parse(newest ?? "");
  if (soonestMin == null || !Number.isFinite(at)) return null;
  const due = at + (stepMin + soonestMin) * 60_000 - now;
  return { due: Math.max(0, due), every: due < -OVERDUE_MS ? 120_000 : 30_000 };
}

/** Observed frames from JMA's time list (base time = valid time), oldest first. */
export function parseJmaTimes(list: readonly { basetime?: string; validtime?: string }[]): string[] {
  const out = new Set<string>();
  for (const t of list) if (t.basetime && t.basetime === t.validtime && /^\d{14}$/.test(t.basetime)) out.add(fromJmaStamp(t.basetime));
  return [...out].sort();
}

const intersects = (a: readonly number[], b: readonly number[]) => a[0]! < b[2]! && a[2]! > b[0]! && a[1]! < b[3]! && a[3]! > b[1]!;

/** How far back other countries' lists of scans are asked for, to go with a loop of these times. */
export function intlMinutes(loopTimes: readonly number[]): number {
  const observed = loopTimes.filter(Number.isFinite);
  // In half hours: a loop's span changes by some minutes with every new scan, and each would be another list to wait for.
  return Math.min(250, observed.length > 1 ? Math.ceil(((Math.max(...observed) - Math.min(...observed)) / 60_000 + 20) / 30) * 30 : 60);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Whether a source has something to add to the view: its box touches it, and where NOAA leads, one of its radars sees a part of the view beyond NOAA's picture. */
function adds(r: IntlRadar, view: readonly number[]): boolean {
  if (!intersects(r.bounds, view)) return false;
  if (!r.beyondNoaa) return true;
  const [w, s, e, n] = view as [number, number, number, number];
  const [, , noaaE, noaaN] = MOSAIC_AREAS.conus.bounds;
  // North of the picture, east of it, and the corner of it that is empty.
  const [bw, bs, be, bn] = NOAA_BLIND;
  const blind = [Math.max(w, bw), Math.max(s, bs), Math.min(e, be), Math.min(n, bn)] as const;
  const parts = [...(n > noaaN ? [[w, Math.max(s, noaaN), e, n]] : []), ...(e > noaaE ? [[Math.max(w, noaaE), s, e, n]] : []), ...(blind[0] < blind[2] && blind[1] < blind[3] ? [blind] : [])] as [number, number, number, number][];
  return parts.some(([pw, ps, pe, pn]) => r.beyondNoaa!.radars.some((x) => haversineKm(x, { lat: clamp(x.lat, ps, pn), lon: clamp(x.lon, pw, pe) }) <= r.beyondNoaa!.reachKm));
}

/** The sources that add something to the view [w, s, e, n]. */
export function intlRadarsInView(view: readonly number[] | null): IntlRadar[] {
  if (!view) return [];
  return INTL_RADAR_IDS.map((id) => INTL_RADARS[id]).filter((r) => adds(r, view));
}

export function intlFrame(r: IntlRadar, time: string): RadarFrame {
  // The services know their times to the second only: "…:00.000Z" gets an error in place of a picture.
  const iso = new Date(time).toISOString().replace(".000Z", "Z");
  return {
    id: `intl-${r.id}-${iso}`,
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
