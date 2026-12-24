/** From marked squares to areas: which belong together, and their outline on the map. */
import { BLOCK, COLS, fromPoint, ROWS } from "./grid";

/** Smaller groups aren't drawn: 10,000 km², as in the test. */
export const MIN_SQUARES = Math.ceil(10_000 / 18 ** 2);

/** The groups of marked squares that touch, corners too, the largest first. */
export function groups(marked: (square: number) => boolean): number[][] {
  const seen = new Uint8Array(COLS * ROWS);
  const out: number[][] = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !marked(s)) continue;
    seen[s] = 1;
    const group = [s];
    for (let n = 0; n < group.length; n++) {
      const c = group[n]! % COLS;
      const r = Math.floor(group[n]! / COLS);
      for (let y = Math.max(0, r - 1); y <= Math.min(ROWS - 1, r + 1); y++) {
        for (let x = Math.max(0, c - 1); x <= Math.min(COLS - 1, c + 1); x++) {
          const next = y * COLS + x;
          if (seen[next] || !marked(next)) continue;
          seen[next] = 1;
          group.push(next);
        }
      }
    }
    if (group.length >= MIN_SQUARES) out.push(group);
  }
  return out.sort((a, b) => b.length - a.length);
}

type Point = [number, number];

/** Rounds a closed ring's corners, twice. */
function rounded(ring: Point[]): Point[] {
  for (let k = 0; k < 2; k++) {
    ring = ring.flatMap(([x, y], i): Point[] => {
      const [a, b] = ring[(i + 1) % ring.length]!;
      return [
        [0.75 * x + 0.25 * a, 0.75 * y + 0.25 * b],
        [0.25 * x + 0.75 * a, 0.25 * y + 0.75 * b],
      ];
    });
  }
  return ring;
}

/** A group's outer edge as one ring of longitude and latitude, corners rounded. Holes are filled: they'd be noise. */
export function outline(group: readonly number[]): Point[] {
  const inside = new Set(group);
  const has = (c: number, r: number) => c >= 0 && c < COLS && r >= 0 && r < ROWS && inside.has(r * COLS + c);
  // Walk along the edges with the group on the left, from the lowest square's lower left corner.
  const first = Math.min(...group);
  const start: Point = [first % COLS, Math.floor(first / COLS)];
  const ring: Point[] = [];
  let [x, y] = start;
  let [dx, dy] = [1, 0];
  do {
    ring.push([x, y]);
    x += dx;
    y += dy;
    // The squares ahead on the left and on the right of the way.
    const left = has(x + (dx - dy - 1) / 2, y + (dy + dx - 1) / 2);
    const right = has(x + (dx + dy - 1) / 2, y + (dy - dx - 1) / 2);
    // Squares that only touch at a corner belong together: turn right there.
    if (right) [dx, dy] = [dy, -dx];
    else if (!left) [dx, dy] = [-dy, dx];
  } while (x !== start[0] || y !== start[1] || dx !== 1);
  const corners = ring.filter((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length]!;
    const b = ring[(i + 1) % ring.length]!;
    return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]);
  });
  // Half steps along long edges, so rounding a corner stays local.
  const even = corners.flatMap((p, i): Point[] => {
    const q = corners[(i + 1) % corners.length]!;
    const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
    return Array.from({ length: n }, (_, k): Point => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
  });
  const middles = even.map((p, i): Point => {
    const q = even[(i + 1) % even.length]!;
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
  const out = rounded(middles).map(([c, r]): Point => {
    const [lat, lon] = fromPoint(c * BLOCK - 0.5, r * BLOCK - 0.5);
    return [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100];
  });
  const ringOut = out.filter((p, i) => i === 0 || p[0] !== out[i - 1]![0] || p[1] !== out[i - 1]![1]);
  return [...ringOut, ringOut[0]!];
}
