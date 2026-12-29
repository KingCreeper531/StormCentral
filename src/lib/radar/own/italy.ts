/**
 * Italy's radar: the strongest echo at any height over each square kilometer (VMI) from the national network, as the civil
 * protection department (Radar-DPC) hands it out as map tiles, every 5 minutes, some 12 minutes after its time.
 *
 * Terms (dpc-radar.readthedocs.io, read December 28, 2026): "rilasciati con licenza Creative Commons Attribuzione – Condividi
 * allo stesso modo (CC-BY-SA). È consentito copiarli, distribuirli, modificarli e utilizzarli anche per fini commerciali, a
 * condizione di citare la fonte Radar-DPC e di rilasciare eventuali opere derivate con la stessa licenza". Our tiles are such a
 * work: so they are under CC BY-SA too, say so beside them (credits.ts), and hold nothing but Italy's. No other country's
 * picture is ever mixed into them or they into another: on each side of a fixed line (`inItaly`) one of the two draws.
 *
 * Not used: their download interface, which wants every question to look as if it came from their own page.
 *
 * Their tiles don't say what a color stands for, only "weak" to "strong". Measured against OPERA's numbers for the same
 * moments (264,000 places on December 20 and 22, 2026): a hundred steps of half a dBZ from 10 to 60. Sorted by strength the two agree to
 * 1 to 3 dBZ up to 47. Of stronger ones there were hardly any (13 places over 50, none in summer), so there it's a guess, and
 * nothing is ever over 60. The note on the map says that the strength is our estimate.
 */

/** The map tiles the picture is put together from: zoom 7, 256 pixels, some 0.9 km each in Italy. */
export const IT_ZOOM = 7;
export const IT_TILE = 256;
export const IT_COLS = [66, 70] as const;
export const IT_ROWS = [44, 50] as const;
export const IT_WIDTH = (IT_COLS[1] - IT_COLS[0] + 1) * IT_TILE;
export const IT_HEIGHT = (IT_ROWS[1] - IT_ROWS[0] + 1) * IT_TILE;

/** Column and row of a place: it's a piece of the map as it is. */
export function toItaly(lat: number, lon: number, out: Float64Array | number[] = [0, 0]): typeof out {
  const n = IT_TILE * 2 ** IT_ZOOM;
  out[0] = ((lon + 180) / 360) * n - IT_COLS[0] * IT_TILE;
  out[1] = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n - IT_ROWS[0] * IT_TILE;
  return out;
}

/**
 * The line: drawn by hand along the Alps, down the middle of the Adriatic, south of Sicily short of Malta, and west of Sardinia
 * to the south of Corsica. Inside it Italy's radars see better than its neighbors'. [lon, lat].
 */
// prettier-ignore
const LINE: readonly (readonly [number, number])[] = [
  [7.5, 43.7], [7.6, 44.15], [6.9, 44.4], [6.6, 45.1], [6.9, 45.85], [7.9, 45.95], [8.4, 46.4], [8.9, 45.9], [9.3, 46.45], [10.2, 46.3], [10.5, 46.85], [11.2, 46.95],
  [12.2, 47.05], [13.6, 46.5], [13.6, 45.75], [13.4, 45.4], [13.2, 44.8], [14.3, 43.6], [16, 42.5], [18.2, 41.6], [19, 40.5], [18.8, 39], [17.5, 37.5], [15.8, 36.45], [14, 36.45],
  [12, 36.6], [11.3, 37.6], [9.5, 38.5], [7.8, 38.7], [7.8, 41], [9, 41.28], [9.8, 41.35], [9.9, 43], [9.5, 43.5], [8.6, 43.8],
];
export const IT_BOX: [number, number, number, number] = [6.6, 36.45, 19, 47.05];

export function inItaly(lat: number, lon: number): boolean {
  let inside = false;
  for (let i = 0, j = LINE.length - 1; i < LINE.length; j = i++) {
    const [x0, y0] = LINE[i]!;
    const [x1, y1] = LINE[j]!;
    if (y0 > lat !== y1 > lat && lon < ((x1 - x0) * (lat - y0)) / (y1 - y0) + x0) inside = !inside;
  }
  return inside;
}

const placesIn = ([w, s, e, n]: readonly number[]) => [0, 0.25, 0.5, 0.75, 1].flatMap((a) => [0, 0.25, 0.5, 0.75, 1].map((b) => [s! + (n! - s!) * a, w! + (e! - w!) * b] as const));
/** Whether a view [w, s, e, n] has some of it, and whether it's all of the view. (A place is a view without a size.) */
export const touchesItaly = (view: readonly number[]) => placesIn(view).some(([lat, lon]) => inItaly(lat, lon)) || LINE.some(([lon, lat]) => lon > view[0]! && lon < view[2]! && lat > view[1]! && lat < view[3]!);
export const allInItaly = (view: readonly number[]) => placesIn(view).every(([lat, lon]) => inItaly(lat, lon));
