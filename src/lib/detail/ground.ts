/** The US from the air at 2 m a pixel (USGS), over the world mosaic, from where that one runs out of detail. */
export const SHARP_GROUND = {
  id: "satmap-us",
  /** From this map zoom the first tiles (14) are the right size. Nothing is loaded farther out. */
  from: 12.5,
  source: { type: "raster", tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, minzoom: 14, maxzoom: 16, attribution: "US close up: USDA, USGS The National Map: Orthoimagery" },
} as const;

const zoom = (...s: number[]) => ["interpolate", ["linear"], ["zoom"], ...s];
/** As dim as the mosaic where it takes over, brighter and with more contrast close in, where houses have to show through radar. */
export function sharpGroundPaint(theme: "dark" | "light", bw: boolean): Record<string, unknown> {
  const dark = theme === "dark";
  return {
    "raster-fade-duration": 0,
    "raster-opacity": zoom(12.5, 0, 13.1, 1),
    "raster-brightness-max": bw ? (dark ? zoom(13, 0.42, 15, 0.62) : 1) : zoom(13, dark ? 0.72 : 0.88, 15, 1),
    "raster-brightness-min": bw && !dark ? 0.3 : 0,
    "raster-contrast": zoom(13, 0, 15, bw ? 0.2 : 0.3),
    ...(bw && { "raster-saturation": -1 }),
  };
}
