/**
 * The satellite map close in, over the United States: the USGS National Map's
 * pictures from the air, 2 m a pixel here, sharp enough for single houses.
 * They go over the world's pictures (./satellite-map), which stay underneath
 * for the sea and everywhere else: across the borders and off the coast these
 * tiles are see-through, and farther away there are none (404).
 *
 * Only tile zooms 14 to 16 are used. 17 and up don't exist, and 9 to 12 are
 * solid white outside the US. Nothing is asked for farther out than `from`.
 * Alaska's pictures are licensed to the USGS, so all of them always come
 * straight from its server and are never kept on ours or in the service worker.
 */
import type { BBox } from "../geo";

export const SHARP_GROUND_ID = "satmap-us";

/** When the pictures were taken: 2017 to 2021 in the lower 48, back to 2012 in the territories (the service's own text). */
export const GROUND_YEARS = { from: 2012, to: 2021 } as const;

/** They come in over this much zoom. */
const FADE = 0.6;

/** Someone who saves data, or has a slow line, gets a quarter of the tiles, each drawn twice as large. */
export const savesData = (c: { saveData?: boolean; effectiveType?: string } | undefined): boolean => !!c?.saveData || /^(slow-)?2g$|^3g$/.test(c?.effectiveType ?? "");

type Connection = Parameters<typeof savesData>[0];
export const deviceSavesData = () => typeof navigator !== "undefined" && savesData((navigator as { connection?: Connection }).connection);

/** The source, and the map zoom it starts at: where tile zoom 14 is the right one for the tiles' size. */
export function sharpGround(saving: boolean) {
  const from = saving ? 13.5 : 12.5;
  return {
    from,
    /** Zoom and opacity: how they come in (./satellite-map: photoOpacity). */
    comes: [from, 0, from + FADE, 1],
    source: {
      type: "raster" as const,
      tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"],
      tileSize: saving ? 512 : 256,
      minzoom: 14,
      maxzoom: 16,
      // The years too: the picture on air shows only the credits, and has room for no more words than these.
      attribution: `US, ${GROUND_YEARS.from}-${GROUND_YEARS.to}: USDA, USGS The National Map: Orthoimagery; U.S. Geological Survey, National Geospatial Program`,
    },
  };
}

/** West, south, east, north: the lower 48, Alaska (on both sides of the date line), Hawaii, Puerto Rico and the Virgin Islands, Guam and the Northern Marianas, American Samoa. */
const US: readonly (readonly [number, number, number, number])[] = [
  [-125, 24.3, -66.8, 49.5],
  [-180, 51, -129.9, 71.6],
  [172, 51, 180, 53.6],
  [-160.7, 18.7, -154.6, 22.4],
  [-68.1, 17.6, -64.4, 18.7],
  [144.5, 13.1, 146.3, 20.7],
  [-171.3, -14.7, -168, -10.9],
];

/** Whether the view may have such pictures: boxes around the US, so a little of its neighbours too. */
export function overUS(view: BBox): boolean {
  const turns = 360 * Math.floor((view.west + 180) / 360);
  const west = view.west - turns;
  const east = view.east - turns;
  return US.some(([w, s, e, n]) => view.south <= n && view.north >= s && [0, 360].some((k) => west <= e + k && east >= w + k));
}
