/**
 * NOAA's mosaics: one picture for the lower 48, and one each for Alaska,
 * Hawaii, the Caribbean (Puerto Rico and the Virgin Islands) and Guam with the
 * Marianas. Which of them a map needs goes by the radars that reach into it,
 * not by the pictures' edges: those take in a lot of land and sea no radar
 * sees, and an empty picture there would pass for dry weather.
 */
import { haversineKm, type LatLon } from "../geo";
import { RADAR_SITES } from "./site-utils";

export const MOSAIC_AREAS = {
  conus: { name: "the lower 48", bounds: [-130, 20, -60, 55] },
  alaska: { name: "Alaska", bounds: [-176, 50, -126, 72] },
  hawaii: { name: "Hawaii", bounds: [-164, 15, -151, 26] },
  carib: { name: "Puerto Rico", bounds: [-90, 10, -60, 25] },
  guam: { name: "Guam", bounds: [140, 9, 150, 18] },
} as const satisfies Record<string, { name: string; /** What the picture covers [w, s, e, n]. */ bounds: readonly [number, number, number, number] }>;
export type MosaicAreaId = keyof typeof MOSAIC_AREAS;

/** The view of a map [w, s, e, n]. Past the date line its longitudes go on counting (170 to 190). */
export type View = readonly [number, number, number, number];

/** How far a radar's picture goes. */
export const REACH_KM = 460;
/**
 * How far it sees rain. The beam climbs over it: on 144 moments around Puerto Rico and Guam the mosaic had as much
 * rain up to 250 km away as nearby, a quarter to two fifths of it at 300 to 350 km, where the beam is 9 km up, and
 * nearly none beyond. An empty picture there would pass for dry weather.
 */
export const SEES_KM = 350;
export const SEES_WELL_KM = 300;
/**
 * From here on the beam can pass over all of the rain or snow: in cold air it falls from low clouds. When an airport in
 * Alaska reported some (58 days from 2021 to 2026, four times a day), NOAA's picture had it
 *
 *   | from the radar | reports | over the airport | nothing within 60 miles |
 *   | up to 200 km   | 3,131   | 583 (19 %)       | 615 (20 %)              |
 *   | 200 to 300 km  | 1,334   | 5 (0.4 %)        | 633 (47 %)              |
 */
export const FAR_KM = 200;

/**
 * NOAA's mosaic of the lower 48 has Canada's radars in it too, up to its own
 * edge at 55° north: the northernmost latitude it sees, for each degree of
 * longitude from 128° to 61° west (measured on NOAA's own files, which mark
 * where nothing looks, four days between July and December 2026 together).
 */
// prettier-ignore
const CANADA_NORTH = [
  54.9, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 54.9,
  54.3, 53.3, 53.5, 53.4, 53.3, 53.1, 53.1, 53, 52.7, 52.6, 52.8, 52.8, 52.7, 52.4, 52, 51.5, 51.4, 51, 51.1, 51.7,
  52, 52.2, 52.2, 52.1, 51.8, 51.5, 51.5, 51.4, 51.1, 50.6, 50.6, 50.9, 50.9, 50.9, 51.1, 51.4, 51.4, 51.4, 51.1, 50.7,
  49.6, 48.5, 48.8, 48.9,
];
/** Points no further apart than this stand in for Canada's radars, so that all the map asks is how far away one is. */
const POINT_REACH_KM = 130;

export interface Seer extends LatLon {
  area: MosaicAreaId;
  reach: number;
}

const BY_STATE: Record<string, MosaicAreaId> = { AK: "alaska", HI: "hawaii", PR: "carib", GU: "guam" };
const US_SITES: Seer[] = RADAR_SITES.map((s) => ({ lat: s.lat, lon: s.lon, area: BY_STATE[s.state] ?? ("conus" as const), reach: REACH_KM }));
const CANADA: Seer[] = CANADA_NORTH.flatMap((north, i) => {
  const out: Seer[] = [];
  // The US's own radars see the rest; not Nova Scotia, which lies further south than theirs reach well.
  const south = i >= 60 ? 43.5 : 46;
  for (let lat = north - 1.1; lat > south; lat -= 1.5) out.push({ lat, lon: -127.5 + i, area: "conus", reach: POINT_REACH_KM });
  return out;
});
/** Every radar in the mosaics, with how far it reaches. */
export const SITES: readonly Seer[] = [...US_SITES, ...CANADA];

/** `lon` counted the way that lies nearest to `to`, across the date line. */
const near = (lon: number, to: number) => lon + 360 * Math.round((to - lon) / 360);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The areas with a radar that reaches into the view, the one nearest to its middle first. Empty: no radar sees any of it. */
export const areasInView = (view: View): MosaicAreaId[] => seenBy(SITES, view);

/** Whether one of the lower 48's own radars reaches into the view. The model, the archive and IEM's stand-in pictures end near the border; Canada further north has only the live mosaic. */
export const lower48InView = (view: View): boolean => seenBy(US_SITES, view).includes("conus");

/** Whether Canada's radars in that mosaic see some of the view: their owner is credited then. */
export const canadaInView = (view: View): boolean => seenBy(CANADA, view).length > 0;

function seenBy(sites: readonly Seer[], [w, s, e, n]: View): MosaicAreaId[] {
  const mid = { lat: (s + n) / 2, lon: (w + e) / 2 };
  const nearest = new Map<MosaicAreaId, number>();
  for (const r of sites) {
    const lon = near(r.lon, mid.lon);
    const edge = { lat: clamp(r.lat, s, n), lon: clamp(lon, w, e) };
    if (haversineKm(edge, { lat: r.lat, lon }) > r.reach) continue;
    const d = haversineKm(mid, r);
    if (d < (nearest.get(r.area) ?? Infinity)) nearest.set(r.area, d);
  }
  return [...nearest].sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

/** Whether even the nearest radar, Canada's too, is so far away that rain and snow can be missing. */
export const farFromRadar = (p: LatLon): boolean => areaAt(p, FAR_KM) === null;

/** Whether radar would show most rain at a place, not only the tops of tall storms: what the map's note and the time bar go by. In Alaska that ends sooner, as counted above. */
export function seenWell(p: LatLon): boolean {
  const area = areaAt(p, SEES_WELL_KM);
  return area !== null && !(area === "alaska" && farFromRadar(p));
}

/** The area whose radars see a place, at most `withinKm` away from one of them; null when none does. */
export function areaAt(p: LatLon, withinKm = SEES_KM): MosaicAreaId | null {
  let best: { area: MosaicAreaId; d: number } | null = null;
  for (const r of SITES) {
    const d = haversineKm(p, r);
    if (d <= Math.min(withinKm, r.reach) && d < (best?.d ?? Infinity)) best = { area: r.area, d };
  }
  return best?.area ?? null;
}

/** The area a loop runs on: it stays while any of it is in view, so that a map with two of them doesn't go back and forth. */
export const areaForLoop = (current: MosaicAreaId | null, inView: readonly MosaicAreaId[]): MosaicAreaId | null => (current && inView.includes(current) ? current : (inView[0] ?? null));

type Box = readonly [number, number, number, number];
/**
 * Where NOAA's mosaic of the lower 48 misses what Canada's own picture shows, though its box goes on: two of Canada's
 * radars aren't in it (the height of its lowest beam at each of them on eleven days of 2026; the others are only missing
 * while they are down). [west, south, east, north]
 *  - Marble Mountain: west of Newfoundland the mosaic is empty.
 *  - Spirit River: around Grande Prairie in Alberta the mosaic looks 1.5 to 3 miles above the ground, over most of the
 *    snow. What it does see there is drawn from both pictures.
 */
export const NOAA_BLIND: readonly Box[] = [
  [-61.2, 47.3, -60, 50.6],
  [-119.8, 54.4, -117, 55],
];

/** The boxes without the hole: up to four for each it lies in, which overlap, so that there's no seam between them. */
const without = (boxes: readonly Box[], [w, s, e, n]: Box): Box[] =>
  boxes.flatMap((b): Box[] => {
    const [bw, bs, be, bn] = b;
    if (w >= be || e <= bw || s >= bn || n <= bs) return [b];
    return ([[bw, bs, w, bn], [e, bs, be, bn], [bw, bs, be, s], [bw, n, be, bn]] as Box[]).filter(([x0, y0, x1, y1]) => x0 < x1 && y0 < y1);
  });
/** Where NOAA's mosaics of the lower 48 and Alaska lead and Canada's picture is left out. */
export const NOAA_LEADS: readonly Box[] = [...NOAA_BLIND.reduce(without, [MOSAIC_AREAS.conus.bounds] as readonly Box[]), MOSAIC_AREAS.alaska.bounds];
