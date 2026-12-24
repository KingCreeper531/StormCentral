/**
 * Draws a finished reflectivity picture in the colour-blind safe colours
 * (safe-colors.ts). NOAA and IEM hand out pictures, not data, but painted
 * from fixed scales with hard edges: a tile has at most some 150 colours, each
 * standing for a value (lib/pro/sample.ts reads them the same way). So each
 * colour is looked up once and each pixel is one lookup. Pure; the pictures
 * are fetched and drawn in recolor.worker.ts.
 */
import { valueFromColor } from "../pro/sample";
import { familyScale, NOAA_REFLECTIVITY } from "../pro/scales";
import { safeColor } from "./safe-colors";

export type PictureScale = "noaa" | "classic";

/** NOAA's scale, which IEM's super-res pictures and the HRRR share, or the bright old one of N0R (the archive before about 2010). */
export const scaleOf = (url: string): PictureScale => (/ridge::[A-Z0-9]+-[A-Z0-9]{2}R-/.test(url) ? "classic" : "noaa");

/** What was looked up before, by scale: the same colours come back on every tile. */
const known: Record<PictureScale, Map<number, number>> = { noaa: new Map(), classic: new Map() };
/** Future radar fades, which rounds colours anew in every frame: don't collect them forever. */
const MAX_KNOWN = 20_000;

/** A colour as red, green and blue in its low bytes, and the one to paint instead. */
function lookUp(color: number, scale: PictureScale): number {
  const table = known[scale];
  let to = table.get(color);
  if (to === undefined) {
    const stops = scale === "noaa" ? NOAA_REFLECTIVITY.stops : familyScale("reflectivity").stops;
    const [r, g, b] = safeColor(valueFromColor([color & 255, (color >> 8) & 255, (color >> 16) & 255], stops)!.value);
    to = r | (g << 8) | (b << 16);
    if (table.size >= MAX_KNOWN) table.clear();
    table.set(color, to);
  }
  return to;
}

/** Repaints RGBA pixels in place. How see-through each one is stays. */
export function recolor(rgba: Uint8ClampedArray, scale: PictureScale) {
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
      to = lookUp(color, scale);
    }
    px[i] = ((p & 0xff000000) | to) >>> 0;
  }
}
