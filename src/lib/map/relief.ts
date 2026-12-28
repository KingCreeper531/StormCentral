/**
 * The colors of the ground on a dark map in 3D: nearly black at the sea, gray on the mountains. Without them the
 * land was one black, and only the steepest slopes showed. Without any color of its own, as weak rain is blue, and darker
 * than that: nobody takes a mountain for a shower, whatever their eyes (relief.test works it out).
 */
export const RELIEF: readonly (readonly [meters: number, color: string])[] = [
  [0, "#0f0f0f"],
  [500, "#1c1c1c"],
  [1500, "#292929"],
  [2500, "#333333"],
  [4000, "#3f3f3f"],
];

/** MapLibre's color-relief paint. */
export const reliefPaint = () => ({ "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...RELIEF.flat()] });

/** The living map's ground (lib/living/ground-layer). */
export const LIVING_LAND = "living-land";
/** What the colors of the heights go under: the living map's ground where it's there, or they would cover its snow, else the shading. */
export const overRelief = (map: { getLayer(id: string): unknown }, shading: string): string => (map.getLayer(LIVING_LAND) ? LIVING_LAND : shading);
