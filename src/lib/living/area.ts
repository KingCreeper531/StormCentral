/**
 * The piece of the world the living map has pictures of: the lower 48 states with some of Canada and Mexico around them,
 * in Web Mercator, where 0,0 is the world's north-west corner and 1,1 its south-east one. Every picture has exactly this
 * area, so one place is at the same spot in all of them.
 *
 * From far away there is one picture of all of it, close in square pieces of it, COLUMNS by ROWS.
 */
export const mercatorX = (lon: number) => (lon + 180) / 360;
export const mercatorY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

export const COLUMNS = 16;
export const ROWS = 10;
export const LEFT = mercatorX(-127);
export const RIGHT = mercatorX(-65);
/** How wide and high a piece is. */
export const PIECE = (RIGHT - LEFT) / COLUMNS;
export const TOP = mercatorY(52.6);
export const BOTTOM = TOP + ROWS * PIECE;

export const heightFor = (width: number) => (width / COLUMNS) * ROWS;
/** The picture from far away: this wide on a phone, and on a large screen. */
export const FAR_WIDTHS = [1024, 2048] as const;
/** From this zoom on the pieces in view are loaded. */
export const NEAR_ZOOM = 6.3;
/** Pixels of a piece's neighbours around it, so that it can be drawn softly up to its edge. */
export const PAD = 4;

/** The area in meters, as NOAA's and NASA's map services want it (EPSG:3857). */
const HALF = 20037508.342789244;
const meters = (n: number) => Math.round((2 * n - 1) * HALF);
export const BBOX_3857 = [meters(LEFT), -meters(BOTTOM), meters(RIGHT), -meters(TOP)].join(",");

/** The pieces that touch a view, as "column-row". */
export function piecesIn(view: { west: number; south: number; east: number; north: number }): string[] {
  const from = (n: number, start: number) => Math.floor((n - start) / PIECE);
  const [c0, c1] = [Math.max(0, from(mercatorX(view.west), LEFT)), Math.min(COLUMNS - 1, from(mercatorX(view.east), LEFT))];
  const [r0, r1] = [Math.max(0, from(mercatorY(view.north), TOP)), Math.min(ROWS - 1, from(mercatorY(view.south), TOP))];
  const out: string[] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push(`${c}-${r}`);
  return out;
}
