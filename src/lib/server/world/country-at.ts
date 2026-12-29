import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { pointsAround } from "../../abroad";
import type { LatLon } from "../../geo";

/**
 * Every outline there is, in one block of whole numbers (scripts/world-countries.mjs): it stays for as long as the server
 * runs, and as lists of their own each corner took several times the room. `points`: x and y of each corner in thousandths
 * of a degree, each ring closed. `edges`: by row and tenth of a degree of latitude, the corner an edge begins at (the next
 * one is its end). `starts`: where each of those bands begins in it.
 */
interface Outlines {
  rows: Row[];
  points: Int32Array;
  edges: Int32Array;
  starts: Int32Array;
}
/** One polygon. `first`: its lowest band, `at`: that one's place in `starts`. */
type Row = { code: string; box: [number, number, number, number]; first: number; at: number };
const BAND = 100;
const FILE = path.join(process.cwd(), "src/lib/server/data/world-countries.json.gz");
let outlines: Outlines | undefined;
const loaded = () => (outlines ??= load());

function load(): Outlines {
  // Each ring as steps from corner to corner.
  const all = Object.entries(JSON.parse(gunzipSync(readFileSync(FILE)).toString()) as Record<string, number[][][]>).flatMap(([code, polygons]) => polygons.map((rings) => ({ code, rings })));
  const points = new Int32Array(all.reduce((n, { rings }) => rings.reduce((m, r) => m + r.length + 2, n), 0));
  const rows: Row[] = [];
  let [end, bands] = [0, 0];
  for (const { code, rings } of all) {
    const box: Row["box"] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings) {
      const begin = end;
      let [x, y] = [0, 0];
      for (let i = 0; i < ring.length; i += 2) {
        points[end++] = x += ring[i]!;
        points[end++] = y += ring[i + 1]!;
        [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
      }
      points[end++] = points[begin]!;
      points[end++] = points[begin + 1]!;
    }
    const first = Math.floor(box[1] / BAND);
    rows.push({ code, box, first, at: bands });
    bands += Math.floor(box[3] / BAND) - first + 1;
  }
  /** Each edge in each band it crosses. */
  const crossing = (tell: (band: number, corner: number) => void) => {
    let corner = 0;
    all.forEach(({ rings }, n) => {
      const { first, at } = rows[n]!;
      for (const ring of rings) {
        for (const last = corner + ring.length / 2; corner < last; corner++) {
          const [a, b] = [points[2 * corner + 1]!, points[2 * corner + 3]!];
          // A level one is never crossed.
          if (a !== b) for (let band = Math.floor(Math.min(a, b) / BAND); band <= Math.floor(Math.max(a, b) / BAND); band++) tell(at + band - first, corner);
        }
        corner++;
      }
    });
  };
  const starts = new Int32Array(bands + 1);
  crossing((band) => void starts[band + 1]!++);
  for (let i = 0; i < bands; i++) starts[i + 1]! += starts[i]!;
  const edges = new Int32Array(starts[bands]!);
  const next = starts.slice();
  crossing((band, corner) => void (edges[next[band]!++] = corner));
  return { rows, points, edges, starts };
}

/** The country a point is in (ISO 3166-1, two letters), null at sea and where nobody's code stands for it. */
export function countryAt({ lat, lon }: LatLon, among: readonly Row[] = loaded().rows): string | null {
  const { points, edges, starts } = loaded();
  const y = lat * 1000;
  for (const row of among) {
    const { code, box } = row;
    // An outline over the date line goes on past 180, or before -180.
    const x = lon * 1000 + (lon * 1000 < box[0] ? 360_000 : lon * 1000 > box[2] ? -360_000 : 0);
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
    let inside = false;
    const band = row.at + Math.floor(y / BAND) - row.first;
    for (let i = starts[band]!; i < starts[band + 1]!; i++) {
      const at = 2 * edges[i]!;
      const [ax, ay, bx, by] = [points[at]!, points[at + 1]!, points[at + 2]!, points[at + 3]!];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    if (inside) return code;
  }
  return null;
}

/** Within this the outlines can be wrong about a place, and a town lies on both sides of the line. */
const UNSURE_KM = 3;
/** This near to a border the neighbour's warnings count too, as between the US and Canada (`nearCanada`). */
const REACH_KM = 10;
/** Where no land is near: a small island the outlines don't have (Værøy, Utsira), or the open sea, for which countries warn as well. */
const FARTHER_KM = [25, 50, 100, 200];

/** The outlines that can hold any point within `km`: a few of the world's thousands. */
function around({ lat, lon }: LatLon, km: number): Row[] {
  const dy = (km / 110) * 1000;
  const dx = dy / Math.max(0.02, Math.cos((Math.min(89, Math.abs(lat) + dy / 1000) * Math.PI) / 180));
  const [x, y] = [lon * 1000, lat * 1000];
  return loaded().rows.filter(({ box: [w, s, e, n] }) => y >= s - dy && y <= n + dy && [0, 360_000, -360_000].some((turn) => x + turn >= w - dx && x + turn <= e + dx));
}

const within = (p: LatLon, km: number): string[] => {
  const among = around(p, km);
  const out = new Set<string>();
  for (const q of pointsAround(p, km)) {
    const code = countryAt(q, among);
    if (code) out.add(code);
  }
  return [...out];
};

/**
 * Whose place it is: `home`, the country it's in, or all that it can be in as far as the outlines tell; and `near`, those
 * within reach as well. Off every coast it's the nearest land's, however far within 200 km.
 */
export function countriesOf(p: LatLon): { home: string[]; near: string[] } {
  const close = within(p, UNSURE_KM);
  const near = within(p, REACH_KM);
  if (close.length) return { home: close, near };
  for (const km of [REACH_KM, ...FARTHER_KM]) {
    const home = within(p, km);
    if (home.length) return { home, near: home };
  }
  return { home: [], near: [] };
}
