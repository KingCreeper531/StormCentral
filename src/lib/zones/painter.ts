/**
 * The place where the drawing of alerts by zone (lib/zones/draw.ts) registers itself once its code is here: it comes with
 * the packs that name zones (feeds/hazard-packs-client.ts), and no page loads it before.
 */
import type { Feature } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import type { WeatherAlert } from "../api/types";

export interface Painter {
  /** Area alerts, the most serious first, as the map draws them; `plain` is one as it is without this. */
  paint(alerts: readonly WeatherAlert[], plain: (a: WeatherAlert) => Feature): Feature[];
  /** Gets the finer shapes of what's in view of a map, once it's near enough. */
  watch(map: MlMap, alerts: readonly WeatherAlert[]): () => void;
}
let painter: Painter | undefined;
let version = 0;
const listeners = new Set<() => void>();
export const thePainter = () => painter;
/** Changes when there's something new to draw with. */
export const paintVersion = () => version;
export function painted(p: Painter): void {
  painter = p;
  version++;
  for (const l of listeners) l();
}
export function onPaint(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
