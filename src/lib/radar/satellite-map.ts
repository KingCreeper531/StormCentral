/**
 * The satellite map: cloud-free pictures of the ground in place of the plain
 * basemap, under the radar. (The GOES layer is the one with clouds; this is
 * the ground as it looks on a clear day.) While it's on, the basemap's area
 * fills (land, water, parks, buildings) are hidden; its lines (borders, roads,
 * rivers) and place names stay on top.
 *
 * The imagery is EOX's Sentinel-2 cloudless mosaic for 2016: the whole world
 * at 10 m a pixel, seamless, no key, and CC BY 4.0 (later years are
 * non-commercial only). Close in, over the US, sharper pictures go on top of
 * it (./sharp-ground).
 */

export type PhotoLook = "color" | "gray";

export const SATELLITE_MAP_ID = "satmap";

export const SATELLITE_MAP_SOURCE = {
  tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"],
  tileSize: 256,
  minzoom: 0,
  // 10 m a pixel is zoom 14; past it MapLibre enlarges the zoom-14 tiles itself.
  maxzoom: 14,
  attribution: "Imagery: Sentinel-2 cloudless 2016 by EOX (contains modified Copernicus Sentinel data 2016), CC BY 4.0",
} as const;

const zoom = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops];

/** The darkest and the lightest tone of the pictures, 0 to 1: `far` until the sharp ones come in, `near` from zoom 14.5. */
const TONES = {
  color: { dark: { min: 0, far: 0.72, near: 0.9 }, light: { min: 0, far: 0.88, near: 1 } },
  gray: { dark: { min: 0, far: 0.7, near: 0.65 }, light: { min: 0.15, far: 0.85, near: 0.75 } },
} as const;

/** The sharp pictures are about this much brighter than the world's: they come in darker by as much, so the two meet without a jump. */
const SHARP_BRIGHTER = 0.85;

/**
 * How the pictures are painted, the world's and the sharp ones over the US
 * (`sharp`). Far out they are dimmed, so the radar's light greens and blues
 * and the place names stand out. Close in the sharp ones get more light and
 * contrast: dimmed, houses can't be told apart through the radar. Black and
 * white is one look for each theme and leaves all the color to the radar. It
 * stays short of white, which on the radar means hail, and gets little contrast:
 * hard black and white was louder than light rain.
 */
export function photoPaint(theme: "dark" | "light", look: PhotoLook, sharp = false): Record<string, unknown> {
  const { min, far, near } = TONES[look][theme];
  return {
    "raster-fade-duration": 0,
    "raster-saturation": look === "gray" ? -1 : 0,
    "raster-brightness-min": min,
    "raster-brightness-max": sharp ? zoom(12.5, Math.round(far * SHARP_BRIGHTER * 100) / 100, 14.5, near) : zoom(12.5, far, 14.5, near),
    "raster-contrast": sharp ? zoom(13, 0, 14.5, look === "gray" ? 0.25 : 0.2) : 0,
  };
}

/**
 * The same pictures from afar, a handful of small tiles that come first and lie under the others: their server takes half
 * a second for one and twenty for the next, and a blurred picture is no black square.
 */
export const FAR_PHOTOS_ID = "satmap-far";
export const FAR_PHOTOS_SOURCE = { ...SATELLITE_MAP_SOURCE, maxzoom: 4 } as const;
/** Where our own houses and streets take over, they're gone. */
export const farPhotosOpacity = (stay: boolean) => (stay ? 1 : ["interpolate", ["linear"], ["zoom"], PHOTO_ENDS[0], 1, PHOTO_ENDS[1], 0]);

/** What lies under the pictures: a hole where one is missing looks like dark ground, not like the end of the world. */
export const PHOTO_GROUND = "#1b1d1c";

/**
 * Past the sharpest pictures there is only a blur. From here to there they give way to our own houses and streets
 * (../map/street-lines, ../map/style), which are lines and stay sharp. `stay`: who saves data loads no houses, and
 * somebody may have those lines off. Then the pictures stay.
 */
export const PHOTO_ENDS = [16.3, 17] as const;
/**
 * What is left of the world's pictures, 10 m a pixel, and of the sharp ones: those stay strong. In the country they are
 * all there is, with no house or street of ours to come instead.
 */
export const PHOTO_LEFT = { world: 0.45, sharp: 0.8 } as const;
export const photoOpacity = (comes: readonly number[], stay: boolean, left: number = PHOTO_LEFT.world) => (stay && !comes.length ? 1 : ["interpolate", ["linear"], ["zoom"], ...comes, ...(stay ? [] : [PHOTO_ENDS[0], 1, PHOTO_ENDS[1], left])]);

interface StyleLayer {
  id: string;
  type: string;
}

/** Basemap layer types the imagery stands in for. */
const AREA_TYPES = new Set(["fill", "fill-extrusion", "hillshade", "color-relief", "raster"]);

/** Place names over imagery, as on a hybrid map: white with a dark halo (the light basemap's grey ones get lost). */
export const SATELLITE_MAP_LABELS = { "text-color": "#ffffff", "text-halo-color": "rgba(0, 0, 0, 0.75)", "text-halo-width": 1.2 } as const;

/**
 * Where the imagery goes in the style, which layers to hide and which labels
 * to restyle, given the basemap's own layer ids. The imagery sits just above
 * the basemap's background, under every basemap line (borders, roads,
 * rivers); the basemap's area fills, which would cover it, are hidden. Our
 * layers are never touched. `before` is undefined when the basemap is only a
 * background. (The hiding and restyling happen with the rest of the map
 * style, lib/map/style.ts.)
 */
export function satelliteMapPlan(
  layers: readonly StyleLayer[],
  basemap: ReadonlySet<string>,
): { before: string | undefined; hide: string[]; labels: string[] } {
  const base = layers.filter((l) => basemap.has(l.id));
  return {
    before: base.find((l) => l.type !== "background")?.id,
    hide: base.filter((l) => AREA_TYPES.has(l.type)).map((l) => l.id),
    labels: base.filter((l) => l.type === "symbol").map((l) => l.id),
  };
}
