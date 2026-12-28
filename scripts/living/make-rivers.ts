/**
 * Makes src/lib/living/reaches.json: for every NWS river gauge with flood stages the stretch of its own river on our map,
 * so that the living map can let that water shine by how high it stands there. Run again when gauges or the map change:
 *
 * npx esbuild scripts/living/make-rivers.ts --bundle --platform=node --format=esm --outfile=/tmp/make-rivers.mjs && node /tmp/make-rivers.mjs
 *
 * Only water that bears the gauge's river's name counts (river-line.ts), and only what is nearer to this gauge than to any
 * other on that river: a level says nothing about water far away.
 */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { writeFile } from "node:fs/promises";
import { mercatorX, mercatorY } from "../../src/lib/living/area";
import { sameRiver } from "../../src/lib/river-line";
import { OwnTiles } from "../../src/lib/own-map/tiles";

const MAP = "https://map.stormcentralwx.com/map";
const GAUGES = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0/query";
/** The farthest zoom whose rivers all have their names. */
const ZOOM = 11;
/**
 * As far up and down the river as a gauge speaks for: 5 miles. Counted on December 28, 2026, on rivers with a high gauge:
 * of others on them within 5 miles 66% were high too and 94% within one step of it, 5 to 9 miles away 54% and 80%.
 */
const REACH_KM = 8;
/** A gauge stands at its river. */
const AT_RIVER_KM = 2;
/** Points closer to the line than this are left out. */
const EXACT_KM = 0.16;
const N = 2 ** ZOOM;

interface Gauge {
  id: string;
  river: string;
  lat: number;
  lon: number;
}
type Point = [lon: number, lat: number];

const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
const km = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180), (a[1] - b[1]) * 110.6);

async function get(url: string): Promise<Buffer | null> {
  for (let tried = 0; ; tried++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (tried === 4) throw err;
      await new Promise((r) => setTimeout(r, 500 * 2 ** tried));
    }
  }
}

async function gauges(): Promise<Gauge[]> {
  const out: Gauge[] = [];
  for (let from = 0; ; ) {
    const q = new URLSearchParams({ where: "status NOT IN ('not_defined')", outFields: "gaugelid,waterbody,latitude,longitude", orderByFields: "objectid", returnGeometry: "false", resultOffset: `${from}`, f: "json" });
    const page = JSON.parse((await get(`${GAUGES}?${q}`))!.toString()) as { features: { attributes: { gaugelid: string; waterbody: string; latitude: number; longitude: number } }[]; exceededTransferLimit?: boolean };
    for (const { attributes: a } of page.features) if (a.waterbody && a.latitude) out.push({ id: a.gaugelid, river: a.waterbody.replace(/\(.*?\)/g, "").trim(), lat: a.latitude, lon: a.longitude });
    from += page.features.length;
    if (!page.exceededTransferLimit || !page.features.length) return out;
  }
}

/** Leaves out the points that hardly change the line (Douglas and Peucker). */
function simple(line: Point[]): Point[] {
  if (line.length < 3) return line;
  const [a, b] = [line[0]!, line.at(-1)!];
  const kx = 111.32 * Math.cos((a[1] * Math.PI) / 180);
  const [dx, dy] = [(b[0] - a[0]) * kx, (b[1] - a[1]) * 110.6];
  const long = Math.hypot(dx, dy);
  let [far, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = [(line[i]![0] - a[0]) * kx, (line[i]![1] - a[1]) * 110.6];
    const d = long ? Math.abs(px * dy - py * dx) / long : Math.hypot(px, py);
    if (d > far) [far, at] = [d, i];
  }
  return far < EXACT_KM ? [a, b] : [...simple(line.slice(0, at + 1)).slice(0, -1), ...simple(line.slice(at))];
}

const list = await gauges();
const tiles = new OwnTiles({ base: MAP, carto: () => Promise.reject(new Error("Only ours")), fetch });
const names = new Map<string, Gauge[]>();
for (const g of list) names.set(g.river.toLowerCase(), [...(names.get(g.river.toLowerCase()) ?? []), g]);

const wanted = new Map<string, Gauge[]>();
for (const g of list) {
  const dLat = REACH_KM / 110.6;
  const dLon = dLat / Math.cos((g.lat * Math.PI) / 180);
  const [x0, x1] = [mercatorX(g.lon - dLon) * N, mercatorX(g.lon + dLon) * N].map(Math.floor) as [number, number];
  const [y0, y1] = [mercatorY(g.lat + dLat) * N, mercatorY(g.lat - dLat) * N].map(Math.floor) as [number, number];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      // Only squares the circle around the gauge touches, not the corners of the box around it.
      const near: Point = [(Math.min(x + 1, Math.max(x, mercatorX(g.lon) * N)) / N) * 360 - 180, latOf(Math.min(y + 1, Math.max(y, mercatorY(g.lat) * N)))];
      if (km(near, [g.lon, g.lat]) <= REACH_KM) wanted.set(`${x}/${y}`, [...(wanted.get(`${x}/${y}`) ?? []), g]);
    }
}
console.log(`${list.length} gauges, ${wanted.size} tiles`);

let missing = 0;
async function tile(x: number, y: number): Promise<ArrayBuffer> {
  for (let tried = 0; ; tried++) {
    try {
      return (await tiles.get("map", ZOOM, x, y)).data;
    } catch {
      // Past the border our map has none.
      if (tried === 2) {
        missing++;
        return new ArrayBuffer(0);
      }
      await new Promise((r) => setTimeout(r, 300 * 2 ** tried));
    }
  }
}
const cell = (at: string) => at.split("/").map((n) => `${Number(n) >> 1}`.padStart(5, "0")).join("-");
const found = new Map<string, Point[][]>();
// Neighbours one after the other: they share a file, and its list is kept.
const todo = [...wanted].sort(([a], [b]) => (cell(a) < cell(b) ? -1 : 1));
let done = 0;
await Promise.all(
  Array.from({ length: 32 }, async () => {
    for (let next = todo.pop(); next; next = todo.pop()) {
      const [at, near] = next;
      if (++done % 5000 === 0) console.log(done);
      const [x, y] = at.split("/").map(Number) as [number, number];
      const data = await tile(x, y);
      if (!data.byteLength) continue;
      const water = new VectorTile(new PbfReader(data)).layers.water;
      if (!water) continue;
      for (let i = 0; i < water.length; i++) {
        const f = water.feature(i);
        if (f.type !== 2) continue;
        const called = [f.properties.name, f.properties["name:en"]];
        let lines: Point[][] | null = null;
        for (const g of near) {
          if (!sameRiver(g.river)(called)) continue;
          // Tiles overlap a little: what lies past the edge is in the next one.
          lines ??= f.loadGeometry().map((l) => l.map((p): Point => [((x + p.x / f.extent) / N) * 360 - 180, latOf(y + p.y / f.extent)]));
          const others = names.get(g.river.toLowerCase())!.filter((o) => o !== g && km([o.lon, o.lat], [g.lon, g.lat]) < 2 * REACH_KM);
          for (const line of lines) {
            let piece: Point[] = [];
            const end = () => {
              if (piece.length > 1) found.set(g.id, [...(found.get(g.id) ?? []), piece]);
              piece = [];
            };
            for (const p of line) {
              const d = km(p, [g.lon, g.lat]);
              if (d > REACH_KM || others.some((o) => km(p, [o.lon, o.lat]) < d)) end();
              else piece.push(p);
            }
            end();
          }
        }
      }
    }
  }),
);

const out: Record<string, number[][]> = {};
for (const g of list) {
  const lines = found.get(g.id);
  if (!lines || Math.min(...lines.flat().map((p) => km(p, [g.lon, g.lat]))) > AT_RIVER_KM) continue;
  // Whole numbers, ten thousandths of a degree: the first point, then the steps to each next one.
  out[g.id] = lines.map((l) => {
    const p = simple(l).map(([lon, lat]) => [Math.round(lon * 1e4), Math.round(lat * 1e4)] as const);
    return p.flatMap(([a, b], i) => (i ? [a - p[i - 1]![0], b - p[i - 1]![1]] : [a, b]));
  });
}
const text = `{\n${Object.keys(out).sort().map((id) => `${JSON.stringify(id)}:${JSON.stringify(out[id])}`).join(",\n")}\n}\n`;
await writeFile("src/lib/living/reaches.json", text);
console.log(`${missing} tiles missing`);
console.log(`${Object.keys(out).length} of ${list.length} gauges have a river on the map, ${Math.round(text.length / 1024)} KB`);
