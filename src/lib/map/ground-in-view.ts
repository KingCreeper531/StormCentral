/**
 * Which part of the ground a map tilted down to the horizon shows. MapLibre's own getBounds takes the middle of the
 * canvas for the middle of the view. Where a panel or a key covers a part of the map the view's middle lies lower (its
 * padding), and from about 67 degrees on it asked for a place in the sky and got the ground behind the camera: warnings,
 * radar and lists of the wrong area. Pure but for what it asks the map.
 */
import type { LngLatBounds, Map as MlMap } from "maplibre-gl";

/** MapLibre ends the ground a little under the true horizon. */
const HORIZON = 0.85;
const RAD = Math.PI / 180;

/** Pixels from the top of the canvas to where the ground begins: 0 without a horizon in the picture. */
export function groundTop(map: Pick<MlMap, "getContainer" | "getPadding" | "getPitch" | "getVerticalFieldOfView">): number {
  const { clientHeight } = map.getContainer();
  const { top = 0, bottom = 0 } = map.getPadding();
  const away = clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * RAD) / 2);
  return Math.max(0, clientHeight / 2 + (top - bottom) / 2 - away * Math.tan((90 - map.getPitch()) * RAD) * HORIZON);
}

/** All of the ground in the picture, as a tap's box. */
export function groundBox(map: MlMap): [[number, number], [number, number]] {
  const { clientWidth, clientHeight } = map.getContainer();
  // One pixel under the edge: right on it is as far as the map goes.
  return [[0, Math.ceil(groundTop(map))], [clientWidth, clientHeight]];
}

/** Has the map say what's really in view, for all who ask it. Returns the way back. */
export function trueBounds(map: MlMap): () => void {
  const its = map.getBounds;
  map.getBounds = function (): LngLatBounds {
    const bounds = its.call(map);
    const [[left, top], [right, bottom]] = groundBox(map);
    // Without a horizon MapLibre is right.
    if (!top) return bounds;
    const corners = [[left, top], [right, top], [right, bottom], [left, bottom]].map((p) => map.unproject(p as [number, number]));
    const [lng, lat] = [corners.map((c) => c.lng), corners.map((c) => c.lat)];
    bounds.setSouthWest([Math.min(...lng), Math.min(...lat)]);
    bounds.setNorthEast([Math.max(...lng), Math.max(...lat)]);
    return bounds;
  };
  return () => void (map.getBounds = its);
}
