/**
 * The grid for src/lib/us-outline.ts, from the outline (us-outline-exact.ts): which cells lie in the 48 states as a whole,
 * and which outside. Every other cell is left to the outline, also when it's only close. Run by hand after
 * make-us-outline.mjs:
 *
 *   npx esbuild scripts/make-us-grid.ts --bundle --platform=node | node
 */
import { writeFileSync } from "node:fs";
import { LONGEST, PER_DEGREE, SOUTH, WEST } from "../src/lib/us-outline";
import { ALSO, BORDERS, NOT, COAST_KM, insideOutline, unpack } from "../src/lib/us-outline-exact";
import { US_OUTLINE } from "../src/lib/us-outline-data";

const [ROWS, COLS] = [26 * PER_DEGREE, 60 * PER_DEGREE];
const SIZE = 1 / PER_DEGREE;
const KM = 111.2;
/** Added to every distance here, so that rounding never makes a cell sure. */
const HAIR_KM = 0.05;

type Segment = readonly [number, number, number, number];
const segments: Segment[] = US_OUTLINE.map(unpack).flatMap(({ x, y }) => x.map((_, i): Segment => {
  const j = (i + x.length - 1) % x.length;
  return [x[j]!, y[j]!, x[i]!, y[i]!];
}));

/** Whether a piece of the outline touches a cell. */
function touches([ax, ay, bx, by]: Segment, west: number, south: number): boolean {
  const e = 1e-6;
  let [from, to] = [0, 1];
  for (const [p, q] of [[ax - bx, ax - west + e], [bx - ax, west + SIZE + e - ax], [ay - by, ay - south + e], [by - ay, south + SIZE + e - ay]] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
    if (from > to) return false;
  }
  return true;
}
function distanceKm([ax, ay, bx, by]: Segment, lon: number, lat: number): number {
  const kx = KM * Math.cos((lat * Math.PI) / 180);
  const [px, py, dx, dy] = [(ax - lon) * kx, (ay - lat) * KM, (bx - ax) * kx, (by - ay) * KM];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(px * dx + py * dy) / length)) : 0;
  return Math.hypot(px + t * dx, py + t * dy);
}
const onLand = (lon: number, lat: number) => segments.reduce((inside, [ax, ay, bx, by]) => (by > lat !== ay > lat && lon < ((ax - bx) * (lat - by)) / (ay - by) + bx ? !inside : inside), false);

function sure(west: number, south: number): 0 | 1 | 2 {
  const [lat, lon] = [south + SIZE / 2, west + SIZE / 2];
  // What's within reach of the cell: from its middle, its half diagonal and the coast's four kilometres.
  const half = (SIZE / 2) * KM * Math.SQRT2;
  const near = segments.filter((s) => distanceKm(s, lon, lat) <= half + COAST_KM + 1);
  if ([...ALSO, ...NOT].some(([y, x, km]) => Math.hypot((x - lon) * KM * Math.cos((lat * Math.PI) / 180), (y - lat) * KM) <= half + km + 1)) return 2;
  if (!near.length) return insideOutline(lat, lon) ? 1 : 0;
  const cut = near.some((s) => touches(s, west, south));
  const land = onLand(lon, lat);
  if (!cut && land) return 1;
  const [apart, whole] = [
    BORDERS.every(([s, w, n, e]) => south > n || south + SIZE < s || west > e || west + SIZE < w),
    BORDERS.some(([s, w, n, e]) => south >= s && south + SIZE <= n && west >= w && west + SIZE <= e),
  ];
  // At a border the water doesn't count.
  if (whole) return cut ? 2 : 0;
  if (!apart) return 2;
  // At a coast: from a net of points, none of the cell farther than `step` from one of them. Distances grow no faster than the way.
  const N = 12;
  const step = (SIZE / N / 2) * KM * Math.SQRT2 + HAIR_KM;
  let [all, none] = [true, !cut];
  for (let i = 0; i < N * N && (all || none); i++) {
    const [y, x] = [south + ((Math.floor(i / N) + 0.5) * SIZE) / N, west + (((i % N) + 0.5) * SIZE) / N];
    const km = Math.min(...near.map((s) => distanceKm(s, x, y)));
    // Inside: the shore is near enough all around the point, or the point stands on land with the shore farther than that.
    if (km > COAST_KM - step && !(km > step && onLand(x, y))) all = false;
    if (km < COAST_KM + step) none = false;
  }
  return all ? 1 : none ? 0 : 2;
}

const rows = Array.from({ length: ROWS }, (_, r) => {
  const cells = Array.from({ length: COLS }, (_, c) => sure(WEST + c * SIZE, SOUTH + r * SIZE));
  while (cells.at(-1) === 0) cells.pop();
  let line = "";
  for (let c = 0; c < cells.length; ) {
    let n = 1;
    while (n < LONGEST && cells[c + n] === cells[c]) n++;
    line += String.fromCharCode(35 + cells[c]! * LONGEST + n - 1);
    c += n;
  }
  return line;
});
writeFileSync("src/lib/us-grid-data.ts", `// Made by scripts/make-us-grid.ts from us-outline-data.ts.\nexport const US_GRID: readonly string[] = ${JSON.stringify(rows.join(" "))}.split(" ");\n`);
console.log(`${rows.length} rows, ${rows.join("").length} characters`);
