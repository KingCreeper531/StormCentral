/**
 * Radar straight from NOAA: the NWS GeoServer behind radar.weather.gov
 * (opengeo.ncep.noaa.gov). Two sources, the same ones dedicated radar apps
 * build on:
 *  - MRMS (Multi-Radar Multi-Sensor) quality-controlled base reflectivity
 *    mosaics (lib/radar/areas: the lower 48, Alaska, Hawaii, Puerto Rico and
 *    Guam), refreshed about every 2 minutes;
 *  - each NEXRAD site's super-resolution base reflectivity and velocity
 *    (0.5° beam, 250 m gates), refreshed with every volume scan (4–6 min).
 * Served as WMS with a time dimension; anything NOAA doesn't carry (higher
 * tilts, dual-pol, storm-relative velocity) stays on the IEM tiles.
 */
import { takeEarly } from "../early";
import { MOSAIC_AREAS, type MosaicAreaId } from "./areas";
import { loopTimes, type RadarFrame } from "./frames";

export const NOAA_GEOSERVER = "https://opengeo.ncep.noaa.gov/geoserver";
export const NOAA_ATTRIBUTION = "Radar: NOAA/NWS (MRMS, NEXRAD)";
/** NOAA renders each WMS tile on request; bigger tiles mean far fewer of those round trips. */
export const NOAA_TILE = 512;
/** How far back its list of scans goes, in minutes (measured: just under two hours). */
export const NOAA_KEEPS_MIN = 120;

export interface NoaaLayer {
  workspace: string;
  layer: string;
  /** Short label for the legend: "MRMS" or "KTLX SR". */
  label: string;
  maxzoom: number;
  /** What the picture covers [w, s, e, n], where asking beyond it would be common. */
  bounds?: [number, number, number, number];
}

const REFLECTIVITY = new Set(["N0B", "N0Q", "N0R", "NXB", "NXQ"]);
const VELOCITY = new Set(["N0G", "N0U", "N0V", "NXG", "NXU"]);

/** The NOAA layer for a radar view (`site` null: the mosaic of `area`), or null when only IEM has it. */
export function noaaLayerFor(site: string | null, product: string, area: MosaicAreaId = "conus"): NoaaLayer | null {
  // maxzoom counts 512 px tiles: MRMS's 1 km grid is fully resolved by z7, super-res sites by z10.
  if (site === null) return { workspace: area, layer: `${area}_bref_qcd`, label: "MRMS", maxzoom: 7, ...(area !== "conus" && { bounds: [...MOSAIC_AREAS[area].bounds] }) };
  const icao = site.toLowerCase();
  // NEXRAD WSR-88D sites only (K***, P***, T*** TDWRs aren't on the server).
  if (!/^[kp][a-z]{3}$/.test(icao)) return null;
  const p = product.toUpperCase();
  if (REFLECTIVITY.has(p)) return { workspace: icao, layer: `${icao}_sr_bref`, label: `${site.toUpperCase()} SR`, maxzoom: 10 };
  if (VELOCITY.has(p)) return { workspace: icao, layer: `${icao}_sr_bvel`, label: `${site.toUpperCase()} SR`, maxzoom: 10 };
  return null;
}

/**
 * The server also sends 8-bit pictures: 60% smaller, just as quick to make,
 * with the same see-through parts. They hold 256 colours, and in a picture
 * with see-through parts GeoServer leaves one colour out and uses the nearest
 * it kept. What that does to each layer (measured pixel by pixel):
 *  - reflectivity is drawn in half dBZ steps, so it always fits. The colour
 *    left out is 26 dBZ's green, which moves by half a dBZ; a picture without
 *    that green loses a weak echo's colour instead, off by a dBZ at most.
 *    The mosaics of all five areas share these colours;
 *  - velocity can lose a strong wind's colour (69 kt read as 65 in one
 *    picture), and composite reflectivity and echo tops have 300 to 500
 *    colours. Those stay in full colour, so the value under the pointer stays right.
 */
const SMALL = "image/png8";
const FULL = "image/png";
const FITS_SMALL = /^(conus|alaska|hawaii|carib|guam)_bref_qcd$|_sr_bref$/;
/** Set once noaaTilesUsable has seen the server send one. */
let smallWorks = false;

/** WMS GetMap template for MapLibre; `{bbox-epsg-3857}` is filled per tile. */
export function noaaTileUrl(l: Pick<NoaaLayer, "workspace" | "layer">, time: string): string {
  const q = [
    "service=WMS",
    "version=1.3.0",
    "request=GetMap",
    `layers=${l.layer}`,
    "styles=",
    `format=${smallWorks && FITS_SMALL.test(l.layer) ? SMALL : FULL}`,
    "transparent=true",
    "crs=EPSG:3857",
    `width=${NOAA_TILE}`,
    `height=${NOAA_TILE}`,
    "bbox={bbox-epsg-3857}",
    `time=${encodeURIComponent(time)}`,
  ].join("&");
  return `${NOAA_GEOSERVER}/${l.workspace}/ows?${q}`;
}

export const noaaCapabilitiesUrl = (l: Pick<NoaaLayer, "workspace" | "layer">) =>
  `${NOAA_GEOSERVER}/${l.workspace}/${l.layer}/ows?service=WMS&version=1.3.0&request=GetCapabilities`;

const PERIOD = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/;

/**
 * Times from a WMS capabilities document's time dimension, oldest first.
 * GeoServer writes either a list ("t1,t2,…") or intervals ("start/end/PT2M").
 */
export function parseTimeDimension(xml: string, maxTimes = 400): string[] {
  const m = xml.match(/<Dimension[^>]*name="time"[^>]*>([^<]*)<\/Dimension>/i) ?? xml.match(/<Extent[^>]*name="time"[^>]*>([^<]*)<\/Extent>/i);
  if (!m) return [];
  const out = new Set<number>();
  for (const part of m[1]!.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [a, b, period] = part.split("/");
    const start = Date.parse(a!);
    if (!Number.isFinite(start)) continue;
    if (!b || !period) {
      out.add(start);
      continue;
    }
    const end = Date.parse(b);
    const pm = period.match(PERIOD);
    const step = pm ? ((Number(pm[1] ?? 0) * 60 + Number(pm[2] ?? 0)) * 60 + Number(pm[3] ?? 0)) * 1000 : 0;
    if (!Number.isFinite(end) || step <= 0) {
      out.add(start);
      continue;
    }
    // Only the newest steps of a long interval matter.
    for (let t = Math.max(start, end - step * maxTimes); t <= end; t += step) out.add(t);
  }
  return [...out]
    .sort((x, y) => x - y)
    .slice(-maxTimes)
    .map((t) => new Date(t).toISOString());
}

export function noaaFrame(l: NoaaLayer, iso: string): RadarFrame {
  return {
    id: `noaa-${l.layer}-${iso}`,
    time: Date.parse(iso),
    tileUrl: noaaTileUrl(l, iso),
    maxzoom: l.maxzoom,
    attribution: NOAA_ATTRIBUTION,
    tileSize: NOAA_TILE,
    ...(l.bounds && { bounds: l.bounds }),
  };
}

/** Loop frames from NOAA's times: up to `count` over about `spanMs`, ending on the newest (`loopTimes`). */
export function noaaFrames(l: NoaaLayer, times: readonly string[], count: number, spanMs: number): RadarFrame[] {
  const iso = new Map(times.map((t) => [Date.parse(t), t] as const).filter(([ms]) => Number.isFinite(ms)));
  return loopTimes([...iso.keys()], count, spanMs).map((ms) => noaaFrame(l, iso.get(ms)!));
}

/** Whether it can be reached is asked with a tiny picture. The small format unless told otherwise. */
export const noaaCheckUrl = (format = SMALL) =>
  noaaTileUrl({ workspace: "conus", layer: "conus_bref_qcd" }, "current")
    .replace("time=current", "")
    .replace(/format=[^&]*/, `format=${format}`)
    .replace(`width=${NOAA_TILE}`, "width=8")
    .replace(`height=${NOAA_TILE}`, "height=8")
    .replace("{bbox-epsg-3857}", "-10900000,4100000,-10800000,4200000");

/** Our list of a layer's scans over the last `minutes`. */
export const noaaTimesPath = (l: Pick<NoaaLayer, "workspace" | "layer">, minutes: number) => `/api/radar/noaa?workspace=${l.workspace}&layer=${l.layer}&minutes=${minutes}`;

/** One tiny picture in a format. The server answers a format it doesn't have with an error page, not an error status. */
async function tryFormat(format: string): Promise<"picture" | "refused" | "unreachable"> {
  try {
    const url = noaaCheckUrl(format);
    const signal = AbortSignal.timeout(8000);
    const res = (await takeEarly(url, signal)) ?? (await fetch(url, { mode: "cors", credentials: "omit", signal }));
    return res.ok && (res.headers.get("content-type") ?? "").startsWith("image/") ? "picture" : "refused";
  } catch {
    return "unreachable";
  }
}

/**
 * Browser only: whether this device can load NOAA's tiles (MapLibre fetches
 * tiles, so the server must allow cross-origin requests), and whether it can
 * have them in the smaller format. Checked once per session with one tiny
 * GetMap (two if the server refuses the small format); IEM tiles are used when
 * it fails. No NOAA tile is asked for before this has answered.
 */
let usable: Promise<boolean> | null = null;
export function noaaTilesUsable(): Promise<boolean> {
  usable ??= (async () => {
    const small = await tryFormat(SMALL);
    smallWorks = small === "picture";
    // Without a connection that says nothing of NOAA: checked again once there is one.
    if (small === "unreachable" && typeof navigator !== "undefined" && navigator.onLine === false) usable = null;
    return smallWorks || (small === "refused" && (await tryFormat(FULL)) === "picture");
  })();
  return usable;
}
