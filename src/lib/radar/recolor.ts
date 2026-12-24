/**
 * Draws a finished reflectivity picture in the colour-blind safe colours
 * (safe-colors.ts). NOAA and IEM hand out pictures, not data, but painted
 * from fixed scales with hard edges: a tile has at most some 150 colours, each
 * standing for a value (lib/pro/sample.ts reads them the same way). So each
 * colour is looked up once and each pixel is one lookup. Pure; the pictures
 * are fetched and drawn in recolor.worker.ts.
 */
import { valueFromColor } from "../pro/sample";
import { MOSAIC_AREAS } from "./areas";
import { CANADA_RAIN } from "./canada-colors";
import { familyScale, NOAA_REFLECTIVITY } from "../pro/scales";
import { safeColor } from "./safe-colors";

export type PictureScale = "noaa" | "classic" | "canada";
/** The colours to paint in: NOAA's own (for Canada's pictures beside them), or the colour-blind safe ones. */
export type Paint = "noaa" | "safe";

/** NOAA's scale, which IEM's super-res pictures and the HRRR share, the bright old one of N0R (the archive before about 2010), or the rain rates of Canada's composite. */
export const scaleOf = (url: string): PictureScale => (url.includes("RADAR_1KM_RRAI") ? "canada" : /ridge::[A-Z0-9]+-[A-Z0-9]{2}R-/.test(url) ? "classic" : "noaa");

/** What was looked up before, by scale: the same colours come back on every tile. */
const known = new Map<string, Map<number, number>>();
/** Future radar fades, which rounds colours anew in every frame: don't collect them forever. */
const MAX_KNOWN = 20_000;

/** NOAA's colour for a value: one of its own steps, never a mix. */
function noaaColor(dbz: number): [number, number, number] {
  const { stops } = NOAA_REFLECTIVITY;
  const n = parseInt(stops[Math.max(0, Math.min(stops.length - 1, Math.round(dbz - stops[0]!.value)))]!.color.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** A colour as red, green and blue in its low bytes, and the one to paint instead. */
function lookUp(color: number, scale: PictureScale, paint: Paint, table: Map<number, number>): number {
  let to = table.get(color);
  if (to === undefined) {
    const stops = scale === "canada" ? CANADA_RAIN : scale === "noaa" ? NOAA_REFLECTIVITY.stops : familyScale("reflectivity").stops;
    const { value } = valueFromColor([color & 255, (color >> 8) & 255, (color >> 16) & 255], stops)!;
    const [r, g, b] = paint === "safe" ? safeColor(value) : noaaColor(value);
    to = r | (g << 8) | (b << 16);
    if (table.size >= MAX_KNOWN) table.clear();
    table.set(color, to);
  }
  return to;
}

/** Repaints RGBA pixels in place. How see-through each one is stays. */
export function recolor(rgba: Uint8ClampedArray, scale: PictureScale, paint: Paint = "safe") {
  const key = `${scale}-${paint}`;
  const table = known.get(key) ?? new Map<number, number>();
  known.set(key, table);
  // Red is the lowest byte, as on every device there is.
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  let last = -1;
  let to = 0;
  for (let i = 0; i < px.length; i++) {
    const p = px[i]!;
    if (p >>> 24 === 0) continue;
    const color = p & 0xffffff;
    // Neighbours are often alike.
    if (color !== last) {
      last = color;
      to = lookUp(color, scale, paint, table);
    }
    px[i] = ((p & 0xff000000) | to) >>> 0;
  }
}

const values = new Map<number, number>();
/** The dBZ each pixel of a picture in NOAA's colors stands for; NaN where there's no echo. */
export function dbzOf(rgba: Uint8ClampedArray): Float32Array {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  return Float32Array.from(px, (p) => {
    if (p >>> 24 < 32) return NaN;
    const color = p & 0xffffff;
    let v = values.get(color);
    if (v === undefined) {
      v = valueFromColor([color & 255, (color >> 8) & 255, color >> 16], NOAA_REFLECTIVITY.stops)!.value;
      if (values.size >= MAX_KNOWN) values.clear();
      values.set(color, v);
    }
    return v;
  });
}

const R = 6378137;
const xOf = (lon: number) => (R * lon * Math.PI) / 180;
const yOf = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/**
 * Empties what NOAA's mosaics of the lower 48 and Alaska show themselves out of a picture `w` pixels wide that covers
 * `box` ([west, south, east, north] in Web Mercator metres). Canada's composite has the same radars in it: both at
 * once would draw every storm twice, a few minutes apart.
 */
export function keepBeyondNoaa(rgba: Uint8ClampedArray, w: number, box: readonly [number, number, number, number]) {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2);
  const h = px.length / w;
  const [west, south, east, north] = box;
  const col = (x: number) => Math.max(0, Math.min(w, Math.round(((x - west) / (east - west)) * w)));
  const row = (y: number) => Math.max(0, Math.min(h, Math.round(((north - y) / (north - south)) * h)));
  for (const { bounds } of [MOSAIC_AREAS.conus, MOSAIC_AREAS.alaska]) {
    const [x0, x1, y0, y1] = [col(xOf(bounds[0])), col(xOf(bounds[2])), row(yOf(bounds[3])), row(yOf(bounds[1]))];
    for (let y = y0; y < y1 && x1 > x0; y++) px.fill(0, y * w + x0, y * w + x1);
  }
}

/** The box a filled-in WMS address asks for, or null. */
export function boxOf(url: string): [number, number, number, number] | null {
  const n = url.match(/[?&]bbox=([^&]+)/i)?.[1]?.split(/,|%2C/i).map(Number);
  return n?.length === 4 && n.every(Number.isFinite) ? (n as [number, number, number, number]) : null;
}
