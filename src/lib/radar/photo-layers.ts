/** What only the satellite map's own layers need of its pictures (./satellite-map): the settings page, which knows the map's looks, does without. */
import { PHOTO_ENDS, SATELLITE_MAP_SOURCE } from "./satellite-map";

/**
 * The same pictures from afar, a handful of small tiles that come first and lie under the others: their server takes half
 * a second for one and twenty for the next, and a blurred picture is no black square.
 */
export const FAR_PHOTOS_ID = "satmap-far";
export const FAR_PHOTOS_SOURCE = { ...SATELLITE_MAP_SOURCE, maxzoom: 4 } as const;
/** Where our own houses and streets take over, they're gone. */
export const farPhotosOpacity = (stay: boolean) => (stay ? 1 : ["interpolate", ["linear"], ["zoom"], PHOTO_ENDS[0], 1, PHOTO_ENDS[1], 0]);

/**
 * What is left of the world's pictures, 10 m a pixel, and of the sharp ones: those stay strong. In the country they are
 * all there is, with no house or street of ours to come instead.
 */
export const PHOTO_LEFT = { world: 0.45, sharp: 0.8 } as const;
export const photoOpacity = (comes: readonly number[], stay: boolean, left: number = PHOTO_LEFT.world) => (stay && !comes.length ? 1 : ["interpolate", ["linear"], ["zoom"], ...comes, ...(stay ? [] : [PHOTO_ENDS[0], 1, PHOTO_ENDS[1], left])]);
