import { afterEach, describe, expect, it } from "vitest";
import { buildSurfaces, EDGES, gridTop as topNow, marchingCubes as shellNow, MS_TO_KT, resample as gridNow, surfaceBox, TABLE, type Grid, type GridOptions, type Mesh, type SurfaceRequest } from "@/lib/pro/isosurface";
import { azimuthIndex, slantRange, type Sweep } from "@/lib/pro/nexrad/sweep";
import { BEAM_DEG, beamPosition, focusFromRadar, MAX_FILL_KM } from "@/lib/pro/volume3d";
import { useEngine } from "../runtime";

// The surfaces as they were made in plain TypeScript, before Stormy.

const DEG = Math.PI / 180;

/** The volume (sweeps lowest tilt first, as decoded) on a grid around the spot. */
function resample(sweeps: readonly Sweep[], o: GridOptions): Grid {
  const nx = Math.round((2 * o.half) / o.step) + 1;
  const ny = nx;
  const z0 = (sweeps[0]?.heightM ?? 0) / 1000;
  const nz = Math.max(3, Math.floor((o.top - z0) / o.dz) + 1);
  const values = new Float32Array(nx * ny * nz).fill(o.missing);
  const grid: Grid = { nx, ny, nz, x0: -o.half, y0: -o.half, z0, step: o.step, dz: o.dz, values };
  if (!sweeps.length) return grid;
  const luts = sweeps.map(azimuthIndex);
  const from = sweeps.map((s) => focusFromRadar(s, o.focus));
  // Per column: each tilt's height there, its value and half its beam's depth.
  const n = sweeps.length;
  const h = new Float64Array(n);
  const v = new Float64Array(n);
  const hw = new Float64Array(n);
  for (let j = 0; j < ny; j++) {
    const y = -o.half + j * o.step;
    for (let i = 0; i < nx; i++) {
      const x = -o.half + i * o.step;
      let m = 0;
      for (let k = 0; k < n; k++) {
        const s = sweeps[k]!;
        const rx = x + from[k]!.x;
        const ry = y + from[k]!.y;
        const slant = slantRange(Math.hypot(rx, ry), s.elevation);
        if (!Number.isFinite(slant)) continue;
        let val = o.missing;
        const gate = Math.round((slant - s.firstGateKm) / s.gateKm);
        if (gate >= 0 && gate < s.nGates) {
          const az = ((Math.atan2(rx, ry) / DEG) + 360) % 360;
          const r = luts[k]![Math.floor(az * 10) % 3600]!;
          if (r >= 0) {
            const raw = s.table[s.data[r * s.nGates + gate]!]!;
            if (!Number.isNaN(raw)) val = o.clamp && raw < o.missing ? o.missing : raw;
          }
        }
        h[m] = beamPosition(slant, s.elevation).height + s.heightM / 1000;
        v[m] = val;
        hw[m] = Math.max((slant * BEAM_DEG * DEG) / 2, o.dz * 0.6);
        m++;
      }
      if (!m) continue;
      let k = 0;
      for (let kz = 0; kz < nz; kz++) {
        const z = z0 + kz * o.dz;
        while (k < m - 1 && h[k + 1]! <= z) k++;
        let val = o.missing;
        if (z < h[0]!) {
          if (z >= h[0]! - hw[0]!) val = v[0]!;
        } else if (k === m - 1) {
          if (z <= h[k]! + hw[k]!) val = v[k]!;
        } else {
          const gap = h[k + 1]! - h[k]!;
          if (gap <= MAX_FILL_KM) val = v[k]! + ((v[k + 1]! - v[k]!) * (z - h[k]!)) / gap;
          else if (z <= h[k]! + hw[k]!) val = v[k]!;
          else if (z >= h[k + 1]! - hw[k + 1]!) val = v[k + 1]!;
        }
        values[(kz * ny + j) * nx + i] = val;
      }
    }
  }
  if (o.smooth) smoothAcross(grid);
  // Empty outer nodes: the shells close at the box's walls, floor and top.
  for (let kz = 0; kz < nz; kz++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) if (kz === 0 || kz === nz - 1 || j === 0 || j === ny - 1 || i === 0 || i === nx - 1) values[(kz * ny + j) * nx + i] = o.missing;
  return grid;
}

/** 1-2-1 along x, then along y, on every level. */
function smoothAcross(g: Grid) {
  const { nx, ny, nz, values } = g;
  const row = new Float32Array(Math.max(nx, ny));
  for (let kz = 0; kz < nz; kz++) {
    const lv = kz * nx * ny;
    for (let j = 0; j < ny; j++) {
      const at = lv + j * nx;
      for (let i = 0; i < nx; i++) row[i] = values[at + i]!;
      for (let i = 1; i < nx - 1; i++) values[at + i] = (row[i - 1]! + 2 * row[i]! + row[i + 1]!) / 4;
    }
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) row[j] = values[lv + j * nx + i]!;
      for (let j = 1; j < ny - 1; j++) values[lv + j * nx + i] = (row[j - 1]! + 2 * row[j]! + row[j + 1]!) / 4;
    }
  }
}

/** The highest point (km above sea level) where the grid reaches `min`, between nodes, or null. */
function gridTop(g: Grid, min: number): number | null {
  const { nx, ny, nz, values } = g;
  let top = -Infinity;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      for (let k = nz - 2; k >= 0; k--) {
        const a = values[(k * ny + j) * nx + i]!;
        if (a < min) continue;
        const b = values[((k + 1) * ny + j) * nx + i]!;
        const z = g.z0 + (k + (b < min ? (a - min) / (a - b) : 1)) * g.dz;
        if (z > top) top = z;
        break;
      }
  return Number.isFinite(top) ? top : null;
}

/** Grows typed arrays by doubling. */
class Buf<T extends Float32Array | Uint32Array> {
  n = 0;
  a: T;
  private make: (n: number) => T;
  constructor(a: T, make: (n: number) => T) {
    this.a = a;
    this.make = make;
  }
  push3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) {
      const b = this.make(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
  }
  done = () => this.a.slice(0, this.n) as T;
}

/**
 * The shell where the grid crosses `iso`, enclosing values at or above it
 * (with `sign` −1, at or below −iso: inbound velocity, say).
 */
function marchingCubes(g: Grid, iso: number, sign: 1 | -1 = 1): Mesh {
  const { nx, ny, nz, step, dz } = g;
  const values = sign === 1 ? g.values : g.values.map((v) => -v);
  const sy = nx;
  const sz = nx * ny;
  const offset = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => (c & 1) + ((c >> 1) & 1) * sy + ((c >> 2) & 1) * sz);
  const along = [1, sy, sz];
  const spacing = [step, step, dz];
  // The vertex on each crossed grid edge, so neighbouring cells share it: node × 3 + axis.
  const vertexAt = new Int32Array(nx * ny * nz * 3).fill(-1);
  const pos = new Buf(new Float32Array(3 * 4096), (n) => new Float32Array(n));
  const nor = new Buf(new Float32Array(3 * 4096), (n) => new Float32Array(n));
  const idx = new Buf(new Uint32Array(3 * 8192), (n) => new Uint32Array(n));
  let count = 0;
  let top = -Infinity;
  const gradient = (node: number, out: number[], w: number) => {
    const i = node % nx;
    const j = Math.floor(node / nx) % ny;
    const k = Math.floor(node / sz);
    const d = (at: number, n: number, s: number, h: number) => {
      const lo = at > 0 ? node - s : node;
      const hi = at < n - 1 ? node + s : node;
      return ((values[hi]! - values[lo]!) / ((at > 0 ? 1 : 0) + (at < n - 1 ? 1 : 0) || 1)) / h;
    };
    out[0]! += w * d(i, nx, 1, step);
    out[1]! += w * d(j, ny, sy, step);
    out[2]! += w * d(k, nz, sz, dz);
  };
  const vertex = (base: number, e: number): number => {
    const [c, axis] = EDGES[e]!;
    const node = base + offset[c]!;
    const key = node * 3 + axis;
    const have = vertexAt[key]!;
    if (have >= 0) return have;
    const other = node + along[axis]!;
    const a = values[node]!;
    const b = values[other]!;
    const t = b === a ? 0.5 : Math.min(1, Math.max(0, (iso - a) / (b - a)));
    const p = [g.x0 + (node % nx) * step, g.y0 + (Math.floor(node / nx) % ny) * step, g.z0 + Math.floor(node / sz) * dz];
    p[axis]! += t * spacing[axis]!;
    pos.push3(p[0]!, p[1]!, p[2]!);
    if (p[2]! > top) top = p[2]!;
    // Out of the shell is down the gradient.
    const n = [0, 0, 0];
    gradient(node, n, 1 - t);
    gradient(other, n, t);
    const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    nor.push3(-n[0]! / l, -n[1]! / l, -n[2]! / l);
    vertexAt[key] = count;
    return count++;
  };
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++) {
      let base = (k * ny + j) * nx;
      for (let i = 0; i < nx - 1; i++, base++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) if (values[base + offset[c]!]! >= iso) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        for (let t = TABLE.start[mask]!; t < TABLE.start[mask + 1]!; t += 3) idx.push3(vertex(base, TABLE.edges[t]!), vertex(base, TABLE.edges[t + 1]!), vertex(base, TABLE.edges[t + 2]!));
      }
    }
  return { positions: pos.done(), normals: nor.done(), indices: idx.done(), top: count ? top : null };
}

function build(ref: readonly Sweep[], vel: readonly Sweep[] | null, req: SurfaceRequest) {
  const box = surfaceBox(req.radiusKm);
  const grid = resample(ref, { ...box, focus: req.focus, missing: 0, clamp: true, smooth: true });
  const wind = vel && req.velocityMs != null ? resample(vel, { ...box, focus: req.focus, missing: 0, smooth: true }) : null;
  const kt = (req.velocityMs ?? 0) * MS_TO_KT;
  return {
    box,
    levels: [...req.levels],
    ref: req.levels.map((dbz) => marchingCubes(grid, dbz)),
    vel: wind && { inbound: marchingCubes(wind, kt, -1), outbound: marchingCubes(wind, kt) },
    top50: gridTop(grid, 50),
  };
}

// ── Made-up volumes ─────────────────────────────────────────────────────────

/** Numbers that look random and are the same every time. */
function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, between: (a: number, b: number) => a + next() * (b - a), chance: (p: number) => next() < p, pick: <T,>(from: readonly T[]) => from[Math.floor(next() * from.length)]! };
}

const RADAR = { lat: 40.2, lon: -100.8 };

interface Odd {
  /** Velocity: values on both sides of 0. */
  wind?: boolean;
  /** 16-bit levels. */
  wide?: boolean;
  elevations?: number[];
  /** What the levels are divided by (0 in some damaged files: no value is a number people can use). */
  scale?: number;
  gateKm?: number;
  /** Radials missing: all of them past this one. */
  radials?: number;
}

/** Lumps of echo around the radar on every tilt, with noise, holes and folded gates. */
function volume(seed: number, o: Odd = {}): Sweep[] {
  const d = dice(seed);
  const lumps = Array.from({ length: 6 }, () => ({ az: d.between(0, 360), km: d.between(1, 25), size: d.between(1, 7), strong: d.between(20, 75), sign: d.chance(0.5) ? 1 : -1 }));
  return (o.elevations ?? [0.5, 1.3, 2.4, 4, 6, 9.9, 14.6, 19.5]).map((elevation, tilt) => {
    const nRadials = d.pick([90, 120, 180]);
    const width = 360 / nRadials;
    const kept = Math.min(nRadials, o.radials ?? nRadials);
    const nGates = d.pick([60, 100]);
    const gateKm = o.gateKm ?? 0.5;
    const [scale, offset] = [o.scale ?? 2, o.wind ? 129 : 66];
    const data = o.wide ? new Uint16Array(kept * nGates) : new Uint8Array(kept * nGates);
    for (let r = 0; r < kept; r++)
      for (let g = 0; g < nGates; g++) {
        let v = d.between(-6, 6);
        for (const l of lumps) {
          const away = Math.hypot(g * 0.5 - l.km, (Math.abs((((r + 0.5) * width - l.az + 540) % 360) - 180) * DEG * g) / 2, tilt * 0.8 - 1);
          v += (o.wind ? l.sign : 1) * l.strong * Math.exp(-((away / l.size) ** 2));
        }
        data[r * nGates + g] = d.chance(0.04) ? 1 : d.chance(0.04) ? 0 : Math.max(0, Math.min(255, Math.round(v * 2 + offset)));
      }
    const table = new Float32Array(o.wide ? 65536 : 256).fill(NaN);
    for (let i = 2; i < table.length; i++) table[i] = (i - offset) / scale;
    const start = d.between(0, 360);
    return {
      ...RADAR,
      heightM: 1100,
      time: 0,
      elevation,
      nRadials: kept,
      nGates,
      firstGateKm: 0.25,
      gateKm,
      azStart: Float32Array.from({ length: kept }, (_, i) => (start + i * width) % 360),
      azWidth: new Float32Array(kept).fill(width),
      data,
      table,
      special: [],
    };
  });
}

/** So many km east and north of the radar. */
const spot = (east: number, north: number) => ({ lat: RADAR.lat + north / 111.2, lon: RADAR.lon + east / (111.2 * Math.cos(RADAR.lat * DEG)) });

/** Every bit of both, -0 included (NaN is NaN). Not `toEqual`, which would print all the numbers. */
function same(now: unknown, before: unknown, where = "it"): void {
  if (ArrayBuffer.isView(now) && ArrayBuffer.isView(before)) {
    const [a, b] = [now, before] as unknown as [Float32Array, Float32Array];
    expect(`${where}: ${now.constructor.name} of ${a.length}`).toBe(`${where}: ${before.constructor.name} of ${b.length}`);
    const at = a.findIndex((v, i) => !Object.is(v, b[i]));
    if (at >= 0) throw new Error(`${where}[${at}] is ${a[at]}, not ${b[at]}`);
  } else if (now && before && typeof now === "object") {
    for (const k of Object.keys(before)) same((now as Record<string, unknown>)[k], (before as Record<string, unknown>)[k], `${where}.${k}`);
  } else if (!Object.is(now, before)) throw new Error(`${where} is ${String(now)}, not ${String(before)}`);
}

describe.each(["wasm", "js"] as const)("the 3D surfaces as %s", (engine) => {
  afterEach(() => useEngine());

  it("are the ones plain TypeScript made, bit for bit", () => {
    useEngine(engine);
    let corners = 0;
    for (const [seed, radiusKm, at] of [[1, 8, spot(9, 4)], [2, 12, spot(-6, 11)], [3, 6, spot(0, 0)], [4, 35, spot(3, -20)]] as const) {
      const [ref, vel] = [volume(seed), volume(seed + 50, { wind: true })];
      for (const velocityMs of [null, 12]) {
        const req = { focus: at, radiusKm, levels: [50, 20, 35, 60], velocityMs };
        const now = buildSurfaces(ref, vel, req);
        same(now, build(ref, vel, req));
        corners += now.ref[1]!.indices.length + (now.vel?.inbound.indices.length ?? 0);
      }
    }
    expect(corners).toBeGreaterThan(40_000);
  });

  it("are the same for odd and damaged volumes", () => {
    useEngine(engine);
    const odd: Record<string, Sweep[]> = {
      "nothing at all": [],
      "one tilt": volume(5, { elevations: [0.5] }),
      "16-bit levels": volume(6, { wide: true }),
      "a scale of 0": volume(7, { scale: 0 }),
      "a scale that isn't a number": volume(8, { scale: NaN }),
      "tilts in a jumble": volume(9, { elevations: [4, 0.5, 0.5, 9, 2.4, 19.5] }),
      "a beam past straight up": volume(10, { elevations: [0.5, 60, 89.9, 90.2, 359.9] }),
      "an angle that isn't a number": volume(11, { elevations: [0.5, NaN, 2.4] }),
      "gates of no length": volume(12, { gateKm: 0 }),
      "most radials gone": volume(13, { radials: 25 }),
      "no radials": volume(14, { radials: 0 }),
      "a radar that goes up": volume(15).map((s, i) => ({ ...s, heightM: 1100 + 400 * (i % 3) })),
      "a radar high up": volume(16).map((s) => ({ ...s, heightM: 25_000 })),
      "a height that isn't a number": volume(17).map((s, i) => ({ ...s, heightM: i ? NaN : 1100 })),
    };
    for (const [name, v] of Object.entries(odd))
      for (const at of [spot(2, 1), spot(15, 9)])
        for (const radiusKm of [5, 9]) {
          const req = { focus: at, radiusKm, levels: [25, 25, 0], velocityMs: 3 };
          same(buildSurfaces(v, v, req), build(v, v, req), name);
        }
  });

  it("are the same on boxes and grids of any size", () => {
    useEngine(engine);
    const d = dice(99);
    for (let n = 0; n < 40; n++) {
      const v = volume(100 + (n % 5), { wind: n % 2 > 0, elevations: [0.5, 3, 6, 12].slice(0, 1 + (n % 4)) });
      const o: GridOptions = { focus: spot(d.between(-9, 9), d.between(-9, 9)), half: d.pick([0.5, 1, 2.3, 4]), step: d.pick([0.4, 0.5, 1]), dz: d.pick([0.3, 0.5, 2]), top: d.pick([1, 4, 9]), missing: d.pick([0, -5, 12]), clamp: d.chance(0.5), smooth: d.chance(0.5) };
      const grid = resample(v, o);
      same(gridNow(v, o), grid);
      for (const iso of [-3, 0, 10.1, 33]) {
        same(topNow(grid, iso), gridTop(grid, iso));
        for (const sign of [1, -1] as const) same(shellNow(grid, iso, sign), marchingCubes(grid, iso, sign));
      }
    }
    // Any values at all, on grids as small as they come.
    for (let n = 0; n < 60; n++) {
      const [nx, ny, nz] = [d.pick([2, 3, 5, 9]), d.pick([2, 3, 6]), d.pick([2, 3, 7])];
      const values = Float32Array.from({ length: nx * ny * nz }, () => (d.chance(n % 3 ? 0 : 0.1) ? d.pick([Infinity, -Infinity, NaN, -0]) : Math.round(d.between(-3, 3) * 4) / 4));
      const grid: Grid = { nx, ny, nz, x0: -1, y0: 2, z0: 0.3, step: 0.7, dz: 0.4, values };
      for (const iso of [0, 0.5, 1.1]) for (const sign of [1, -1] as const) same(shellNow(grid, iso, sign), marchingCubes(grid, iso, sign));
      same(topNow(grid, 1), gridTop(grid, 1));
    }
  });
});
