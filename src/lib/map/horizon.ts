/** The horizon of the tilted map, and the haze before it. Pure; components/map/layers/horizon-layer.tsx puts it on the map. */

import { HORIZON_PITCH, MAX_PITCH } from "./style";

const [FAR, CLOSE] = [11, 13];
/**
 * Farther out the horizon would be half a country away, and every feed would be asked for all of it: less there, and more bit by bit closer in.
 * Never less than MAX_PITCH: at 60 and below MapLibre takes no coarser tiles far away, and loads three times as many.
 */
export const maxPitchAt = (zoom: number): number => MAX_PITCH + (HORIZON_PITCH - MAX_PITCH) * Math.min(1, Math.max(0, (zoom - FAR) / (CLOSE - FAR)));

interface Look {
  dark: boolean;
  satellite: boolean;
}
/** What the ground far away fades into. Without blue, which would be light rain. */
const HAZE = { dark: "#1b1e23", light: "#e6e8ea", photo: "#b7bdc4" } as const;
export const hazeOf = (look: Look): string => HAZE[look.satellite ? "photo" : look.dark ? "dark" : "light"];
/**
 * The sky, and with `haze` the haze over the ground from 60 degrees on. The map draws neither on the last bit before the
 * horizon: the page behind it has the haze's color there.
 */
export function horizonSky(look: Look, haze: boolean): Record<string, unknown> {
  const color = hazeOf(look);
  return { "sky-color": color, "horizon-color": color, "fog-color": color, "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": haze ? 0.55 : 1, "atmosphere-blend": 0 };
}
