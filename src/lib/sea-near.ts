import type { LatLon } from "./geo";
import { SEA_GRID } from "./sea-grid-data";

const [SOUTH, WEST, PER_DEGREE] = [-15, 140, 16];

/**
 * Whether the sea or a Great Lake may be within five miles of a place in the US or Canada (some farther off are in too,
 * up to 13): where warnings for the water are looked for, and missed when nobody can say. By a grid (scripts/place-search/build-sea.ts).
 */
export function seaNear({ lat, lon }: LatLon): boolean {
  const row = SEA_GRID[Math.floor((lat - SOUTH) * PER_DEGREE)] ?? "";
  let left = Math.floor(((((lon - WEST) % 360) + 360) % 360) * PER_DEGREE);
  let [n, shift, near] = [0, 0, false];
  for (let i = 0; i < row.length; i++) {
    const c = row.charCodeAt(i) - 63;
    n |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    left -= n;
    if (left < 0) return near;
    [n, shift, near] = [0, 0, !near];
  }
  return false;
}
