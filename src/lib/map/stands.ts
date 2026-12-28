/** When a map in 3D tilts, and its sky. Apart from ./style, which every page starts with. */
import { START_PITCH, type MapStyle } from "./style";

/** Buildings are seen from this zoom on (BUILDINGS_FROM in ./buildings-3d, which isn't in the first load). */
export const STANDS_FROM = 14;
/** Something stands on the map at this zoom: mountains anywhere, buildings close in. A tilted map with neither only shows warnings later and smaller. */
export const stands = (s: Pick<MapStyle, "terrain3d" | "buildings3d">, zoom: number) => s.terrain3d || (s.buildings3d && zoom >= STANDS_FROM);
/** The tilt a map that can tilt starts with: that of the map it takes the place of, also a flat one, if that one could too. `up`: something stands on it, and nobody laid it flat. */
export const startPitch = (before: { pitch: number; tiltable: boolean } | null, up: boolean): number => (before?.tiltable ? before.pitch : up ? START_PITCH : 0);

/** Sky and haze at the horizon when the map is tilted. */
export function skyFor(dark: boolean): Record<string, unknown> {
  return dark
    ? { "sky-color": "#05070c", "horizon-color": "#141b29", "fog-color": "#0b0f17", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0 }
    : { "sky-color": "#a9c8ec", "horizon-color": "#e4edf7", "fog-color": "#eef2f7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0 };
}
