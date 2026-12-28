/**
 * Which part of the ground a map tilted down to the horizon shows. MapLibre's own getBounds takes the middle of the
 * canvas for the middle of the view. Where a panel or a key covers a part of the map the view's middle lies lower (its
 * padding), and from about 67 degrees on it asked for a place in the sky and got the ground behind the camera: warnings,
 * radar and lists of the wrong area. Pure but for what it asks the map.
 */
import type { LngLatBounds, Map as MlMap } from "maplibre-gl";
import { HORIZON_PITCH } from "./style";

const RAD = Math.PI / 180;
/** So much of the way up to the true horizon MapLibre goes by for what's in view, and no nearer to it than this angle. */
const HORIZON = 0.85;
const LAST = 89.25;
const between = (v: number) => Math.min(Math.PI - 0.01, Math.max(0.01, v));

/**
 * Pixels from the top of the canvas to where the ground begins: 0 without a horizon in the picture. MapLibre draws the
 * ground out to a distance of its own (farZ in its mercator_camera_math.ts, worked out here in the same way for ground at
 * sea level), and with the view's middle moved down that lies well above what it goes by itself: rain is seen there.
 */
export function groundTop(map: Pick<MlMap, "getContainer" | "getPadding" | "getPitch" | "getVerticalFieldOfView">): number {
  const { clientHeight } = map.getContainer();
  const { top = 0, bottom = 0 } = map.getPadding();
  const [fov, pitch, down] = [map.getVerticalFieldOfView() * RAD, map.getPitch(), (top - bottom) / 2];
  const middle = clientHeight / 2 + down;
  const away = clientHeight / 2 / Math.tan(fov / 2);
  const near = away * Math.min(Math.tan((90 - pitch) * RAD) * HORIZON, Math.tan((LAST - pitch) * RAD));
  // Lower than to the horizon only a storm in 3D is looked at: there air lies over the last of the ground.
  if (middle <= near || pitch > HORIZON_PITCH + 0.1) return Math.max(0, middle - near);
  /** Along the ground from the view's middle to what is so far above it in the picture. */
  const along = (up: number) => (Math.sin(up) * away) / Math.sin(between(Math.PI / 2 - pitch * RAD - up));
  const far = (Math.sin(pitch * RAD) * Math.min(along(fov * (0.5 + down / clientHeight)), along(2 * Math.atan(near / away) * (0.5 + down / (2 * near)))) + away) * 1.01;
  return Math.max(0, middle - Math.max(near, (away * Math.cos(pitch * RAD) * (1 - away / far)) / Math.sin(pitch * RAD)));
}

/** All of the ground in the picture, as a tap's box. */
export function groundBox(map: MlMap): [[number, number], [number, number]] {
  const { clientWidth, clientHeight } = map.getContainer();
  const top = groundTop(map);
  // A pixel or two under the edge: right on it is as far as the map goes.
  return [[0, top && Math.ceil(top) + 1], [clientWidth, clientHeight]];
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
