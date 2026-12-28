/**
 * The place where the drawing of alerts by zone (lib/zones/draw.ts) registers itself once its code is here: it comes with
 * the packs that name zones (feeds/hazard-packs-client.ts), and no page loads it before.
 */
import type { Feature } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import type { WeatherAlert } from "../api/types";
import type { LatLon } from "../geo";

export interface Painter {
  /** Area alerts as the map draws them, the most serious first; `plain` is one as it is without this. */
  paint(alerts: readonly WeatherAlert[], plain: (a: WeatherAlert) => Feature): Feature[];
  /** Gets the finer shapes of what's in view of a map, once it's near enough. */
  watch(map: MlMap, alerts: readonly WeatherAlert[]): () => void;
  /** Whether an alert's area has the place in it; null where only the country's shape is here and the place is too near its border to tell, undefined for an alert without zones. */
  holds(a: object, place: LatLon): boolean | null | undefined;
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
