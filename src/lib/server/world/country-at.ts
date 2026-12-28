import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { pointsAround } from "../../abroad";
import type { LatLon } from "../../geo";

/** Each polygon's rings as steps in thousandths of a degree (scripts/world-countries.mjs). */
type Row = { code: string; box: [number, number, number, number]; rings: Int32Array[] };
const FILE = path.join(process.cwd(), "src/lib/server/data/world-countries.json.gz");
let rows: Row[] | undefined;

function load(): Row[] {
  const all = JSON.parse(gunzipSync(readFileSync(FILE)).toString()) as Record<string, number[][][]>;
  return Object.entries(all).flatMap(([code, polygons]) =>
    polygons.map((steps) => {
      const box: Row["box"] = [Infinity, Infinity, -Infinity, -Infinity];
      const rings = steps.map((ring) => {
        const out = new Int32Array(ring.length);
        let [x, y] = [0, 0];
        for (let i = 0; i < ring.length; i += 2) {
          out[i] = x += ring[i]!;
          out[i + 1] = y += ring[i + 1]!;
          [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
        }
        return out;
      });
      return { code, box, rings };
    }),
  );
}

/** The country a point is in (ISO 3166-1, two letters), null at sea and where nobody's code stands for it. */
export function countryAt({ lat, lon }: LatLon): string | null {
  rows ??= load();
  const y = lat * 1000;
  for (const { code, box, rings } of rows) {
    // An outline over the date line goes on past 180, or before -180.
    const x = lon * 1000 + (lon * 1000 < box[0] ? 360_000 : lon * 1000 > box[2] ? -360_000 : 0);
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
    let inside = false;
    for (const r of rings)
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const [ay, by] = [r[i + 1]!, r[j + 1]!];
        if (ay > y !== by > y && x < ((r[j]! - r[i]!) * (y - ay)) / (by - ay) + r[i]!) inside = !inside;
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

const within = (p: LatLon, km: number): string[] => {
  const out = new Set<string>();
  for (const q of pointsAround(p, km)) {
    const code = countryAt(q);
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
