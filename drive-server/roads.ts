/**
 * The main roads of the 48 states as one file, and the quickest way over them. scripts/drive-roads makes the file: from
 * motorways down to secondary roads, joined between junctions. It's read into one buffer and looked at where it lies,
 * so a hundred and fifty megabytes are all it takes, search included.
 */
import { readFile } from "node:fs/promises";
import { haversineKm } from "../src/lib/geo";

/** Two decimals of a kilometre and whole seconds would do; the times come out of an estimate. */
export type WayPoint = [lat: number, lon: number, seconds: number, km: number];

export interface Way {
  seconds: number;
  km: number;
  line: WayPoint[];
  /** The roads in their order, by number ("I 90"; empty for one without), and how far on each. */
  roads: [ref: string, km: number][];
  /** How far the start and the end are from the road, in a straight line (km). */
  off: [from: number, to: number];
}

interface Parts {
  deg: Uint32Array;
  rdeg: Uint32Array;
  arc: Int32Array;
  rarc: Int32Array;
  u: Uint32Array;
  v: Uint32Array;
  tf: Uint16Array;
  tb: Uint16Array;
  L: Uint16Array;
  ref: Uint16Array;
  off: Uint32Array;
  geo: Uint8Array;
  ck: Uint32Array;
  cs: Uint32Array;
  ce: Uint32Array;
}
const KINDS = { Uint32Array, Int32Array, Uint16Array, Uint8Array };

/** Time is kept in fifths of a second, length in tens of metres, lines in 1/2000 of a degree. */
const TICKS = 5;
const PER_KM = 100;
const STEPS = 2000;
/** Squares of a twentieth of a degree, from this corner on. */
const CELLS = 20;
const SOUTH = 24;
const WEST = -126;
const ROW = 1200;
/** From a town's middle to the road: bends, and a town's own streets. */
const DETOUR = 1.3;
const TOWN_KMH = 40;
/** Roads up to this much further away than the nearest are tried as well. */
const ALSO_KM = 1.5;
/** A place further from any road than this has none. */
const FAR_KM = 60;

class Queue {
  private keys = new Float32Array(1 << 16);
  private values = new Int32Array(1 << 16);
  size = 0;
  get first() {
    return this.keys[0]!;
  }
  push(key: number, value: number) {
    if (this.size === this.keys.length) {
      const [k, v] = [new Float32Array(this.size * 2), new Int32Array(this.size * 2)];
      k.set(this.keys);
      v.set(this.values);
      [this.keys, this.values] = [k, v];
    }
    const { keys, values } = this;
    let i = this.size++;
    while (i) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      keys[i] = keys[p]!;
      values[i] = values[p]!;
      i = p;
    }
    keys[i] = key;
    values[i] = value;
  }
  pop(): number {
    const { keys, values } = this;
    const top = values[0]!;
    const n = --this.size;
    const key = keys[n]!;
    const value = values[n]!;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
      if (keys[c]! >= key) break;
      keys[i] = keys[c]!;
      values[i] = values[c]!;
      i = c;
    }
    keys[i] = key;
    values[i] = value;
    return top;
  }
}

/** One of the two searches, from the start on or back from the end: what it has reached, and over which arc. */
class Reach {
  readonly time: Float32Array;
  readonly over: Int32Array;
  readonly round: Uint16Array;
  readonly queue = new Queue();
  constructor(n: number) {
    this.time = new Float32Array(n);
    this.over = new Int32Array(n);
    this.round = new Uint16Array(n);
  }
}

export class Roads {
  private readonly from: Reach;
  private readonly back: Reach;
  private round = 0;

  private constructor(
    readonly built: string,
    private readonly p: Parts,
    private readonly refs: string[],
    n: number,
  ) {
    this.from = new Reach(n);
    this.back = new Reach(n);
  }

  static async open(file: string): Promise<Roads> {
    return Roads.read(await readFile(file));
  }

  static read(b: Buffer): Roads {
    const length = b.readUInt32LE(0);
    const head = JSON.parse(b.toString("utf8", 8, 8 + length)) as { N: number; refs: string[]; built?: string; parts: [keyof Parts, keyof typeof KINDS, number][] };
    // Typed arrays have to begin at a multiple of their size, which a buffer from a pool may not.
    const whole = (b.byteOffset % 8 ? new Uint8Array(b).buffer : b.buffer) as ArrayBuffer;
    let at = (b.byteOffset % 8 ? 0 : b.byteOffset) + 8 + length + ((8 - (length % 8)) % 8);
    const parts: Record<string, unknown> = {};
    for (const [name, kind, count] of head.parts) {
      const size = count * KINDS[kind].BYTES_PER_ELEMENT;
      parts[name] = new KINDS[kind](whole, at, count);
      at += size + ((8 - (size % 8)) % 8);
    }
    return new Roads(head.built ?? "", parts as unknown as Parts, head.refs, head.N);
  }

  /** An edge's line, from its `u` to its `v`. */
  private lineOf(e: number): [lat: number, lon: number][] {
    const { geo, off } = this.p;
    const out: [number, number][] = [];
    let at = off[e]!;
    let [x, y] = [0, 0];
    const next = () => {
      let z = 0;
      let m = 1;
      for (;;) {
        const c = geo[at++]!;
        z += (c & 127) * m;
        if (c < 128) return z & 1 ? -(z + 1) / 2 : z / 2;
        m *= 128;
      }
    };
    while (at < off[e + 1]!) {
      x += next();
      y += next();
      out.push([y / STEPS, x / STEPS]);
    }
    return out;
  }

  private cell(id: number): number {
    const { ck } = this.p;
    let [a, z] = [0, ck.length - 1];
    while (a <= z) {
      const m = (a + z) >> 1;
      if (ck[m] === id) return m;
      if (ck[m]! < id) a = m + 1;
      else z = m - 1;
    }
    return -1;
  }

  private edgesAround(lat: number, lon: number, r: number): Set<number> {
    const { cs, ce } = this.p;
    const out = new Set<number>();
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const c = this.cell((Math.floor((lat - SOUTH) * CELLS) + y) * ROW + Math.floor((lon - WEST) * CELLS) + x);
        if (c >= 0) for (let i = cs[c]!; i < cs[c + 1]!; i++) out.add(ce[i]!);
      }
    return out;
  }

  /** How far an edge is from a place (km), and which part of its length lies before the nearest point. */
  private nearest(e: number, lat: number, lon: number): [km: number, part: number] {
    const line = this.lineOf(e);
    const k = Math.cos((lat * Math.PI) / 180);
    let [best, at, sum] = [Infinity, 0, 0];
    for (let i = 1; i < line.length; i++) {
      const [ay, ax] = line[i - 1]!;
      const [by, bx] = line[i]!;
      const [dx, dy] = [(bx - ax) * k, by - ay];
      const q = dx * dx + dy * dy;
      const f = q ? Math.max(0, Math.min(1, ((lon - ax) * k * dx + (lat - ay) * dy) / q)) : 0;
      const d = haversineKm({ lat, lon }, { lat: ay + f * dy, lon: ax + f * (bx - ax) });
      const length = haversineKm({ lat: ay, lon: ax }, { lat: by, lon: bx });
      if (d < best) [best, at] = [d, sum + f * length];
      sum += length;
    }
    return [best, sum ? at / sum : 0];
  }

  /** Every edge within `km` of a place that has one of these numbers, or any number when none is given. */
  edgesNear(lat: number, lon: number, km: number, refs: readonly string[]): number[] {
    return [...this.edgesAround(lat, lon, 1)].filter((e) => (!refs.length || refs.includes(this.refs[this.p.ref[e]!]!)) && this.nearest(e, lat, lon)[0] <= km);
  }

  /** Every edge in the squares that touch one of these boxes whose line passes a test. */
  edgesWhere(boxes: readonly (readonly [south: number, west: number, north: number, east: number])[], test: (line: [lat: number, lon: number][]) => boolean): Set<number> {
    const { ck, cs, ce } = this.p;
    const looked = new Set<number>();
    const out = new Set<number>();
    ck.forEach((id, c) => {
      const lat = SOUTH + Math.floor(id / ROW) / CELLS;
      const lon = WEST + (id % ROW) / CELLS;
      if (!boxes.some(([s, w, n, e]) => lat <= n && lat + 1 / CELLS >= s && lon <= e && lon + 1 / CELLS >= w)) return;
      for (let i = cs[c]!; i < cs[c + 1]!; i++) {
        const e = ce[i]!;
        if (looked.has(e)) continue;
        looked.add(e);
        if (test(this.lineOf(e))) out.add(e);
      }
    });
    return out;
  }

  /** The edges a place is joined to the roads by. */
  private joined(lat: number, lon: number, shut: ReadonlySet<number>) {
    for (const r of [1, 2, 4, 8, 14]) {
      const near = [...this.edgesAround(lat, lon, r)].filter((e) => !shut.has(e)).map((e) => ({ e, at: this.nearest(e, lat, lon) }));
      near.sort((a, b) => a.at[0] - b.at[0]);
      const first = near[0]?.at[0];
      // Nothing outside the squares looked at can be nearer than this.
      if (first !== undefined && (first < r * 3.5 || r === 14)) return first > FAR_KM ? [] : near.filter((n) => n.at[0] <= first + ALSO_KM).slice(0, 24);
    }
    return [];
  }

  /** The quickest way, or null when there's none. `shut`: edges that may not be used. */
  way(a: { lat: number; lon: number }, b: { lat: number; lon: number }, shut: ReadonlySet<number> = new Set()): Way | null {
    const { deg, rdeg, arc, rarc, u, v, tf, tb, L } = this.p;
    if (++this.round > 65_535) {
      this.from.round.fill(0);
      this.back.round.fill(0);
      this.round = 1;
    }
    const { from, back, round } = this;
    from.queue.size = back.queue.size = 0;
    const starts = this.joined(a.lat, a.lon, shut);
    const ends = this.joined(b.lat, b.lon, shut);
    if (!starts.length || !ends.length) return null;
    const tail = (km: number) => ((km * DETOUR) / TOWN_KMH) * 3600;
    const reach = (r: Reach, n: number, time: number, over: number) => {
      const t = Math.fround(time);
      if (r.round[n] === round && r.time[n]! <= t) return false;
      r.round[n] = round;
      r.time[n] = t;
      r.over[n] = over;
      r.queue.push(t, n);
      return true;
    };
    // The first and last stretch: arc and the part of it that's driven.
    const first = new Map<number, [arc: number, part: number, off: number]>();
    const last = new Map<number, [arc: number, part: number, off: number]>();
    for (const { e, at: [km, f] } of starts) {
      if (tf[e] && reach(from, v[e]!, tail(km) + ((1 - f) * tf[e]!) / TICKS, -1)) first.set(v[e]!, [2 * e, f, km]);
      if (tb[e] && reach(from, u[e]!, tail(km) + (f * tb[e]!) / TICKS, -1)) first.set(u[e]!, [2 * e + 1, 1 - f, km]);
    }
    for (const { e, at: [km, f] } of ends) {
      if (tf[e] && reach(back, u[e]!, tail(km) + (f * tf[e]!) / TICKS, -1)) last.set(u[e]!, [2 * e, f, km]);
      if (tb[e] && reach(back, v[e]!, tail(km) + ((1 - f) * tb[e]!) / TICKS, -1)) last.set(v[e]!, [2 * e + 1, 1 - f, km]);
    }
    let best = Infinity;
    let middle = -1;
    // Both on one road with nothing between them: along it, if it may be driven that way.
    let direct: [arc: number, from: number, to: number, off: [number, number]] | null = null;
    for (const s of starts)
      for (const t of ends) {
        if (s.e !== t.e) continue;
        const [f, g] = [s.at[1], t.at[1]];
        const time = f <= g ? tf[s.e]! : tb[s.e]!;
        const all = tail(s.at[0]) + tail(t.at[0]) + (Math.abs(g - f) * time) / TICKS;
        if (time && all < best) {
          best = all;
          direct = f <= g ? [2 * s.e, f, g, [s.at[0], t.at[0]]] : [2 * s.e + 1, 1 - f, 1 - g, [s.at[0], t.at[0]]];
        }
      }
    while (from.queue.size && back.queue.size && from.queue.first + back.queue.first < best) {
      const ahead = from.queue.first <= back.queue.first;
      const [here, there, starting, arcs] = ahead ? [from, back, deg, arc] : [back, from, rdeg, rarc];
      const time = here.queue.first;
      const x = here.queue.pop();
      if (time > here.time[x]!) continue;
      if (there.round[x] === round && time + there.time[x]! < best) {
        best = time + there.time[x]!;
        middle = x;
      }
      for (let i = starting[x]!; i < starting[x + 1]!; i++) {
        const c = arcs[i]!;
        const e = c >> 1;
        if (shut.size && shut.has(e)) continue;
        const y = (c & 1) === (ahead ? 1 : 0) ? u[e]! : v[e]!;
        const t = time + (c & 1 ? tb[e]! : tf[e]!) / TICKS;
        if (reach(here, y, t, c) && there.round[y] === round && here.time[y]! + there.time[y]! < best) {
          best = here.time[y]! + there.time[y]!;
          middle = y;
        }
      }
    }
    if (middle < 0 && !direct) return null;

    const legs: [arc: number, from: number, to: number][] = [];
    let off: [number, number];
    if (middle < 0) {
      legs.push(direct!.slice(0, 3) as [number, number, number]);
      off = direct![3];
    } else {
      let x = middle;
      while (from.over[x]! >= 0) {
        const c = from.over[x]!;
        legs.push([c, 0, 1]);
        x = c & 1 ? v[c >> 1]! : u[c >> 1]!;
      }
      const [c0, f0, k0] = first.get(x)!;
      legs.push([c0, f0, 1]);
      legs.reverse();
      x = middle;
      while (back.over[x]! >= 0) {
        const c = back.over[x]!;
        legs.push([c, 0, 1]);
        x = c & 1 ? u[c >> 1]! : v[c >> 1]!;
      }
      const [c1, f1, k1] = last.get(x)!;
      legs.push([c1, 0, f1]);
      off = [k0, k1];
    }

    const line: WayPoint[] = [];
    const roads: Way["roads"] = [];
    let seconds = tail(off[0]);
    let km = off[0] * DETOUR;
    for (const [c, f, g] of legs) {
      const e = c >> 1;
      const points = this.lineOf(e);
      if (c & 1) points.reverse();
      const time = (c & 1 ? tb[e]! : tf[e]!) / TICKS;
      const length = L[e]! / PER_KM;
      const steps = points.map((q, i) => (i ? haversineKm({ lat: points[i - 1]![0], lon: points[i - 1]![1] }, { lat: q[0], lon: q[1] }) : 0));
      const sum = steps.reduce((n, d) => n + d, 0) || 1;
      let done = 0;
      const put = (lat: number, lon: number, part: number) => line.push([lat, lon, seconds + (part - f) * time, km + (part - f) * length]);
      points.forEach(([lat, lon], i) => {
        const before = done / sum;
        done += steps[i]!;
        const now = done / sum;
        if (i && now > before) {
          // Where it begins and where it ends, in the middle of a stretch.
          const [la, lo] = points[i - 1]!;
          for (const edge of [f, g]) if (edge > before && edge < now) put(la + ((lat - la) * (edge - before)) / (now - before), lo + ((lon - lo) * (edge - before)) / (now - before), edge);
        }
        if (now >= f && now <= g) put(lat, lon, now);
      });
      seconds += (g - f) * time;
      km += (g - f) * length;
      const ref = this.refs[this.p.ref[e]!]!;
      const same = roads.at(-1);
      if (same && same[0] === ref) same[1] += (g - f) * length;
      else roads.push([ref, (g - f) * length]);
    }
    if (!line.length) return null;
    return { seconds: best, km: km + off[1] * DETOUR, line, roads, off };
  }
}
