/** People and places from the small per-degree files: what is mapped inside an area, and the places to draw. */
import type { Geometry, MultiPolygon, Polygon, Position } from "geojson";

export type Kind = "h" | "s" | "n" | "m" | "a" | "p" | "c";
export interface Mapped { kind: Kind; name: string; lon: number; lat: number }
interface Area { places: Mapped[]; lon: Float32Array; lat: Float32Array; people: Uint32Array }

const files = new Map<string, Promise<Area | null>>();

async function read(la: number, lo: number): Promise<Area | null> {
  const r = await fetch(`/detail/places/${la}_${lo}.bin.gz`);
  if (!r.ok) return null;
  const raw = await r.arrayBuffer();
  const magic = new Uint8Array(raw, 0, 2);
  const buf = magic[0] === 0x1f && magic[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : raw;
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  const jl = v.getUint32(0, true);
  const listed = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + jl))) as Record<Kind, [number, number, string, string][]>;
  const places: Mapped[] = [];
  for (const k in listed) for (const [x, y, name] of listed[k as Kind]) places.push({ kind: k as Kind, name, lon: lo + x / 1e4, lat: la + y / 1e4 });
  let i = 4 + jl;
  const n = v.getUint32(i, true);
  i += 4;
  const vi = () => {
    let r = 0, k = 1, c: number;
    do {
      c = b[i++]!;
      r += (c & 127) * k;
      k *= 128;
    } while (c & 128);
    return r;
  };
  const cell = new Uint32Array(n);
  for (let k = 0, q = 0; k < n; k++) cell[k] = q += vi();
  const at = i;
  i += n;
  const lon = new Float32Array(n), lat = new Float32Array(n), people = new Uint32Array(n);
  for (let k = 0; k < n; k++) {
    const o = b[at + k]!;
    lon[k] = lo + ((cell[k]! % 200) + ((o >> 4) + 0.5) / 16) * 0.005;
    lat[k] = la + (Math.floor(cell[k]! / 200) + ((o & 15) + 0.5) / 16) * 0.005;
    people[k] = vi();
  }
  return { places: dedupe(places), lon, lat, people };
}

/** The lists name some places twice: one of the same kind and name within about 250 m is enough. */
function dedupe(list: Mapped[]): Mapped[] {
  const out: Mapped[] = [];
  const by = new Map<string, Mapped[]>();
  for (const p of list) {
    const key = `${p.kind}|${p.name}`;
    const same = by.get(key) ?? [];
    if (p.name && same.some((q) => Math.abs(q.lat - p.lat) < 0.00225 && Math.abs(q.lon - p.lon) < 0.0028)) continue;
    same.push(p);
    by.set(key, same);
    out.push(p);
  }
  return out;
}

export function area(la: number, lo: number): Promise<Area | null> {
  const key = `${la}_${lo}`;
  let f = files.get(key);
  if (!f) files.set(key, (f = read(la, lo).catch(() => (files.delete(key), null))));
  return f;
}

function inRing(x: number, y: number, r: Position[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i] as [number, number], [d, e] = r[j] as [number, number];
    if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c;
  }
  return c;
}
const inside = (x: number, y: number, polys: Position[][][]) => polys.some((p) => inRing(x, y, p[0]!) && !p.slice(1).some((h) => inRing(x, y, h)));

export interface Inside { people: number; places: Mapped[]; ms: number }

/** Null when a file is missing: half an answer would be a wrong one. */
export async function insideOf(g: Geometry): Promise<Inside | null> {
  if (g.type !== "Polygon" && g.type !== "MultiPolygon") return null;
  const polys = g.type === "Polygon" ? [(g as Polygon).coordinates] : (g as MultiPolygon).coordinates;
  const pts = polys.flat(2);
  const W = Math.min(...pts.map((p) => p[0]!)), E = Math.max(...pts.map((p) => p[0]!)), S = Math.min(...pts.map((p) => p[1]!)), N = Math.max(...pts.map((p) => p[1]!));
  const need: Promise<Area | null>[] = [];
  for (let y = Math.floor(S); y <= Math.floor(N); y++) for (let x = Math.floor(W); x <= Math.floor(E); x++) need.push(area(y, x));
  const areas = await Promise.all(need);
  if (areas.some((a) => !a)) return null;
  const t0 = performance.now();
  let people = 0;
  const places: Mapped[] = [];
  for (const a of areas as Area[]) {
    for (let k = 0; k < a.people.length; k++) {
      const x = a.lon[k]!, y = a.lat[k]!;
      if (x >= W && x <= E && y >= S && y <= N && inside(x, y, polys)) people += a.people[k]!;
    }
    for (const p of a.places) if (inside(p.lon, p.lat, polys)) places.push(p);
  }
  return { people, places, ms: performance.now() - t0 };
}

/** Two leading digits: more would claim more than a 2020 count can. */
export function about(n: number): number {
  const k = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(1, n))) - 1);
  return Math.round(n / k) * k;
}
