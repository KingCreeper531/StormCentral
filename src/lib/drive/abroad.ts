/**
 * Where a drive leaves the country. The National Weather Service warns for the US only and our forecast ends there, so
 * nothing on such a stretch may read as calm. The roads we have reach some 3 km over the border: the drive server takes
 * none of those abroad, and what's left is the straight line to a place without a road of ours, like the Northwest Angle.
 */
import { BORDERS, insideOutline } from "../us-outline-exact";

/** The outline is right to about half a kilometre, and roads run right beside the border rivers. */
const SURE_KM = 1;
const AROUND = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)] as const);

/** The country a place is in when it's surely not the US; null for the US, and off its coasts. */
export function abroadAt(lat: number, lon: number): "Canada" | "Mexico" | null {
  if (!BORDERS.some(([s, w, n, e]) => lat >= s && lat <= n && lon >= w && lon <= e) || insideOutline(lat, lon)) return null;
  // Behind the mouth of the Rio Grande is the Laguna Madre, with the bridge to South Padre Island.
  if (lat > 25.98 && lat < 40 && lon > -97.4) return null;
  // And between Michigan's two halves the Mackinac Bridge, 60 km from Canada.
  if (lat < 45.95 && lat > 45.5 && lon < -84.3) return null;
  const y = SURE_KM / 111.2;
  const x = y / Math.cos((lat * Math.PI) / 180);
  if (AROUND.some(([a, b]) => insideOutline(lat + a * y, lon + b * x))) return null;
  return lat < 40 ? "Mexico" : "Canada";
}

type Line = readonly (readonly [lat: number, lon: number, ...rest: number[]])[];

/** A line in pieces of a kilometre at most: the country of each (null: the US), and its length in km. */
function* pieces(line: Line): Generator<[ReturnType<typeof abroadAt>, number]> {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const km = Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111.2;
    const n = Math.max(1, Math.ceil(km));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      yield [abroadAt(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f), km / n];
    }
  }
}

/** The countries a line goes through beside the US. */
export const abroadOn = (line: Line): ("Canada" | "Mexico")[] => [...new Set([...pieces(line)].flatMap(([c]) => c ?? []))];

/** Whether a road is one of the neighbour's. One of ours up to a border crossing may end a little beyond it. */
export function isAbroad(line: Line): boolean {
  let [all, there] = [0, 0];
  for (const [c, km] of pieces(line)) {
    all += km;
    if (c) there += km;
  }
  return there > all * 0.1;
}
