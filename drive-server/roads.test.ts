import { describe, expect, it } from "vitest";
import { Roads } from "./roads";

interface Edge { u: number; v: number; line: [lat: number, lon: number][]; there: number; back: number; km: number; ref: string }

/** A file as scripts/drive-roads/pack.mjs writes it, of a few roads. `there` and `back`: seconds, 0 when it may not be driven that way. */
function fileOf(n: number, edges: Edge[]): Buffer {
  const refs = ["", ...new Set(edges.map((e) => e.ref))];
  const sorted = (from: (e: Edge, back: boolean) => number) => {
    const by = Array.from({ length: n }, () => [] as number[]);
    edges.forEach((e, i) => {
      if (e.there) by[from(e, false)]!.push(2 * i);
      if (e.back) by[from(e, true)]!.push(2 * i + 1);
    });
    let sum = 0;
    return { starts: Uint32Array.from([0, ...by.map((l) => (sum += l.length))]), arcs: Int32Array.from(by.flat()) };
  };
  const out = sorted((e, back) => (back ? e.v : e.u));
  const into = sorted((e, back) => (back ? e.u : e.v));
  const geo: number[] = [];
  const off = [0];
  const cells = new Map<number, Set<number>>();
  edges.forEach((e, i) => {
    let [x, y] = [0, 0];
    const put = (v: number) => {
      let z = v < 0 ? -2 * v - 1 : 2 * v;
      for (; z > 127; z = Math.floor(z / 128)) geo.push((z % 128) + 128);
      geo.push(z);
    };
    e.line.forEach(([lat, lon], k) => {
      const [X, Y] = [Math.round(lon * 2000), Math.round(lat * 2000)];
      put(X - x);
      put(Y - y);
      [x, y] = [X, Y];
      const [la, lo] = e.line[Math.max(0, k - 1)]!;
      for (let s = 0; s <= 50; s++) {
        const id = Math.floor((la + ((lat - la) * s) / 50 - 24) * 20) * 1200 + Math.floor((lo + ((lon - lo) * s) / 50 + 126) * 20);
        cells.set(id, (cells.get(id) ?? new Set()).add(i));
      }
    });
    off.push(geo.length);
  });
  const ck = [...cells.keys()].sort((a, b) => a - b);
  let sum = 0;
  const parts = {
    deg: out.starts, rdeg: into.starts, arc: out.arcs, rarc: into.arcs,
    u: Uint32Array.from(edges, (e) => e.u), v: Uint32Array.from(edges, (e) => e.v),
    tf: Uint16Array.from(edges, (e) => e.there * 5), tb: Uint16Array.from(edges, (e) => e.back * 5), L: Uint16Array.from(edges, (e) => e.km * 100), ref: Uint16Array.from(edges, (e) => refs.indexOf(e.ref)),
    off: Uint32Array.from(off), geo: Uint8Array.from(geo), ck: Uint32Array.from(ck), cs: Uint32Array.from([0, ...ck.map((k) => (sum += cells.get(k)!.size))]), ce: Uint32Array.from(ck.flatMap((k) => [...cells.get(k)!])),
  };
  const head = Buffer.from(JSON.stringify({ N: n, refs, built: "test", parts: Object.entries(parts).map(([k, v]) => [k, v.constructor.name, v.length]) }));
  const padded = (b: Buffer) => Buffer.concat([b, Buffer.alloc((8 - (b.length % 8)) % 8)]);
  return Buffer.concat([Buffer.from(Uint32Array.of(head.length, 0).buffer), padded(head), ...Object.values(parts).map((v) => padded(Buffer.from(v.buffer, v.byteOffset, v.byteLength)))]);
}

/**
 *  0 ──A── 1 ──B── 2 ──C── 3   along 40° N, a degree (85 km) each, an hour
 *          └───D───┘           a faster way around the north, one way to the east
 */
const at = (k: number): [number, number] => [40, -100 + k];
const edge = (u: number, v: number, ref: string, extra: Partial<Edge> = {}): Edge => ({ u, v, line: [at(u), at(v)], there: 3600, back: 3600, km: 85, ref, ...extra });
const roads = Roads.read(fileOf(4, [edge(0, 1, "US 1"), edge(1, 2, "US 2"), edge(2, 3, "US 3"), edge(1, 2, "I 4", { line: [at(1), [40.3, -98.5], at(2)], there: 3000, back: 0, km: 110 })]));
const place = (lon: number, lat = 40) => ({ lat, lon });
const refs = (w: ReturnType<Roads["way"]>) => w!.roads.map(([r]) => r);

describe("the way over the roads", () => {
  it("is the quickest, and keeps to one-way roads", () => {
    const east = roads.way(place(-100), place(-97))!;
    expect(refs(east)).toEqual(["US 1", "I 4", "US 3"]);
    expect(east.seconds).toBeCloseTo(10_200, 0);
    expect(east.km).toBeCloseTo(280, 0);
    expect(refs(roads.way(place(-97), place(-100)))).toEqual(["US 3", "US 2", "US 1"]);
  });

  it("begins and ends in the middle of a road, also far from any junction", () => {
    const w = roads.way(place(-99.75), place(-97.5))!;
    expect(w.seconds).toBeCloseTo(3600 * 0.75 + 3000 + 1800, 0);
    expect(w.line[0]!.slice(0, 2).map((v) => +v.toFixed(2))).toEqual([40, -99.75]);
    expect(w.line.at(-1)!.slice(0, 2).map((v) => +v.toFixed(2))).toEqual([40, -97.5]);
    // Both on one stretch.
    const short = roads.way(place(-99.75), place(-99.25))!;
    expect(short.seconds).toBeCloseTo(1800, 0);
    expect(short.line.map((q) => +q[1].toFixed(2))).toEqual([-99.75, -99.25]);
    expect(roads.way(place(-99.25), place(-99.75))!.seconds).toBeCloseTo(1800, 0);
  });

  it("has a line whose times and kilometres only go up, to the whole of it", () => {
    const w = roads.way(place(-99.9), place(-97.2))!;
    for (let i = 1; i < w.line.length; i++) for (const k of [2, 3] as const) expect(w.line[i]![k]).toBeGreaterThanOrEqual(w.line[i - 1]![k]);
    expect(w.line.at(-1)![2]).toBeCloseTo(w.seconds, 0);
    expect(w.line.at(-1)![3]).toBeCloseTo(w.km, 1);
  });

  it("goes around what is closed, and says when there's no other way", () => {
    const [fast] = roads.edgesNear(40.3, -98.5, 2.5, ["I 4"]);
    expect(refs(roads.way(place(-100), place(-97), new Set([fast!])))).toEqual(["US 1", "US 2", "US 3"]);
    expect(roads.way(place(-100), place(-97), new Set(roads.edgesNear(40, -98.5, 2.5, []).concat(fast!)))).toBeNull();
    expect(roads.edgesNear(40.3, -98.5, 2.5, ["US 2"])).toEqual([]);
  });

  it("counts the way from a place to the road, and gives up far from any", () => {
    const w = roads.way(place(-99.5, 40.1), place(-97))!;
    expect(w.off[0]).toBeCloseTo(11.1, 0);
    expect(w.line[0]![2]).toBeGreaterThan(1000);
    expect(roads.way(place(-99.5, 41), place(-97))).toBeNull();
  });

  it("finds the roads of an area by their lines", () => {
    const north = (line: [number, number][]) => line.some(([lat]) => lat > 40.2);
    const found = roads.edgesWhere([[39, -101, 41, -96]], north);
    expect(refs(roads.way(place(-100), place(-97), found))).toEqual(["US 1", "US 2", "US 3"]);
    expect(roads.edgesWhere([[30, -101, 31, -96]], () => true).size).toBe(0);
  });
});
