import type { RadarFrame } from "./frames";
import type { PictureCorners } from "./nowcast-view";

/** Half the world's width in Web Mercator metres. */
const HALF = 20037508.342789244;
const TILE = 512;
/** So many pixels past each side of the map, for a hand that moves it a little. */
export const AROUND_PX = 50;
/** Saves too little to be worth a picture of one's own. */
const WORTH = 0.7;

const lonOf = (x: number) => (x / HALF) * 180;
const latOf = (y: number) => (Math.atan(Math.exp((y / HALF) * Math.PI)) * 360) / Math.PI - 90;
const xOf = (lon: number) => (lon / 180) * HALF;
const yOf = (lat: number) => (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / Math.PI) * HALF;

/**
 * A scan as one picture of what the map shows, with the very pixels its squares would have there: on a phone those reach
 * six times as far as the map. Null where the scan doesn't come from a server that draws any piece asked for, or where
 * the picture would hardly be smaller than the squares.
 */
export function viewPicture(f: Pick<RadarFrame, "tileUrl" | "maxzoom" | "tileSize">, [w, s, e, n]: readonly [number, number, number, number], zoom: number): { url: string; coordinates: PictureCorners } | null {
  if (f.tileSize !== TILE || !f.tileUrl.includes("{bbox-epsg-3857}") || w < -180 || e > 180) return null;
  const step = (2 * HALF) / (TILE * 2 ** Math.min(f.maxzoom, Math.max(0, Math.round(zoom))));
  const around = (AROUND_PX * 2 * HALF) / (TILE * 2 ** zoom);
  // On the squares' own grid of pixels, or a scan would jump against the next one.
  const [left, right] = [Math.floor((xOf(w) - around + HALF) / step), Math.ceil((xOf(e) + around + HALF) / step)];
  const [bottom, top] = [Math.floor((yOf(s) - around + HALF) / step), Math.ceil((yOf(n) + around + HALF) / step)];
  const [width, height] = [right - left, top - bottom];
  const span = (a: number, b: number, edge: number) => Math.floor((b - edge) / TILE) - Math.floor((a + edge) / TILE) + 1;
  const edge = (AROUND_PX * 2 ** Math.round(zoom)) / 2 ** zoom;
  if (width * height > WORTH * TILE * TILE * span(left, right, edge) * span(bottom, top, edge)) return null;
  const at = (px: number) => px * step - HALF;
  const url = f.tileUrl
    .replace("{bbox-epsg-3857}", [at(left), at(bottom), at(right), at(top)].join(","))
    .replace(`width=${TILE}`, `width=${width}`)
    .replace(`height=${TILE}`, `height=${height}`);
  const [x0, x1, y0, y1] = [lonOf(at(left)), lonOf(at(right)), latOf(at(bottom)), latOf(at(top))];
  return { url, coordinates: [[x0, y1], [x1, y1], [x1, y0], [x0, y0]] };
}
