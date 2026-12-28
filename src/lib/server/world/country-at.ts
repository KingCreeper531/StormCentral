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

/** This near to a border the neighbour's warnings count too, as between the US and Canada (`nearCanada`), and a harbor or an island's shore finds its land. */
const REACH_KM = 10;
/** The countries within reach of a place, its own first. */
export function countriesNear(p: LatLon): string[] {
  const out = new Set<string>();
  for (const q of pointsAround(p, REACH_KM)) {
    const code = countryAt(q);
    if (code) out.add(code);
  }
  return [...out];
}
