/**
 * What NOAA's mosaics cover, and where Canada's picture stands beside them (areas.ts has the radars in them). Apart from
 * the list of radars: the workers that draw pictures go by this, and don't need every radar's name.
 */
export const MOSAIC_AREAS = {
  conus: { name: "the lower 48", bounds: [-130, 20, -60, 55] },
  alaska: { name: "Alaska", bounds: [-176, 50, -126, 72] },
  hawaii: { name: "Hawaii", bounds: [-164, 15, -151, 26] },
  carib: { name: "Puerto Rico", bounds: [-90, 10, -60, 25] },
  guam: { name: "Guam", bounds: [140, 9, 150, 18] },
} as const satisfies Record<string, { name: string; /** What the picture covers [w, s, e, n]. */ bounds: readonly [number, number, number, number] }>;
export type MosaicAreaId = keyof typeof MOSAIC_AREAS;

/**
 * How far it sees rain. The beam climbs over it: on 144 moments around Puerto Rico and Guam the mosaic had as much
 * rain up to 250 km away as nearby, a quarter to two fifths of it at 300 to 350 km, where the beam is 9 km up, and
 * nearly none beyond. An empty picture there would pass for dry weather.
 */
export const SEES_KM = 350;

export type Box = readonly [number, number, number, number];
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
