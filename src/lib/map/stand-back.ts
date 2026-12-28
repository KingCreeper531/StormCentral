/** Where a tilted map has to look from so that all of something tall fits into it. Pure; components/radar/storm-3d.tsx moves the map there. */

/** MapLibre's own angle from the top to the bottom of the picture. */
const FOV = 0.6435011087932844;

export interface Room {
  width: number;
  height: number;
  /** What's covered or has to stay free along each edge, px. */
  padding: { top: number; right: number; bottom: number; left: number };
}
/** Meters to the right, away from the eye, and up from the ground, all from the thing's middle. */
export type Spot = readonly [right: number, away: number, up: number];

/**
 * How many pixels a meter may be at most, and how far from the thing's middle the map's middle lies then (meters away
 * from the eye; less than 0: on this side), with every spot in the free part of the picture. `pitch`: degrees from straight down.
 */
export function standBack(spots: readonly Spot[], { width, height, padding: p }: Room, pitch: number): { perM: number; away: number } {
  const far = height / 2 / Math.tan(FOV / 2);
  const [sin, cos] = [Math.sin((pitch * Math.PI) / 180), Math.cos((pitch * Math.PI) / 180)];
  const middle = { x: (p.left + width - p.right) / 2, y: (p.top + height - p.bottom) / 2 };
  const fits = (perM: number, away: number) =>
    spots.every(([r, a, u]) => {
      const [x, y, z] = [r * perM, (a - away) * perM, u * perM];
      const deep = far + y * sin - z * cos;
      if (deep < far * 0.05) return false;
      const [sx, sy] = [middle.x + (x * far) / deep, middle.y - ((y * cos + z * sin) * far) / deep];
      return sx >= p.left && sx <= width - p.right && sy >= p.top && sy <= height - p.bottom;
    });
  const reach = Math.max(1, ...spots.map((s) => Math.max(Math.abs(s[0]), Math.abs(s[1]), s[2])));
  const free = Math.max(1, width - p.left - p.right);
  let best = { perM: (free / reach) * 0.05, away: 0 };
  let largest = 0;
  // Not the closest zoom but the largest thing: a map whose middle lies far on this side is zoomed in further and shows less of it.
  for (let k = -20; k <= 20; k++)
    for (let perM = (free / reach) * 1.5, away = (k / 20) * reach; perM > best.perM * 0.2; perM *= 0.97) {
      const size = (perM * far) / (far - away * perM * sin);
      if (size > largest && size > 0 && fits(perM, away)) {
        largest = size;
        best = { perM, away };
      }
    }
  return best;
}
